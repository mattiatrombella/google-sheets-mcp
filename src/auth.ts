/**
 * OAuth2 authentication for gsheets-mcp.
 *
 * Uses the Google "installed app" (Desktop) flow:
 *   1. Read the OAuth client credentials downloaded from Google Cloud Console.
 *   2. On first login, spin up a throwaway HTTP server on a loopback port,
 *      open the browser on Google's consent screen, and capture the
 *      authorization code from the redirect back to localhost.
 *   3. Exchange the code for access + refresh tokens and persist them.
 *   4. On subsequent runs, load the saved token. google-auth-library refreshes
 *      the access token automatically using the refresh token; we listen for
 *      the `tokens` event to persist the refreshed values.
 *
 * Secrets are stored under ~/.config/gsheets-mcp/ (overridable via env vars).
 */

import { promises as fs } from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import * as http from "node:http";
import { URL } from "node:url";
import { exec } from "node:child_process";
import { OAuth2Client, Credentials } from "google-auth-library";

/**
 * OAuth scopes requested by the app:
 *   • spreadsheets   — full read/write access to the user's Google Sheets,
 *                      addressed by spreadsheet ID (read/update/append/get info).
 *   • drive.readonly — read-only metadata of the user's Drive, needed only to
 *                      *list* existing spreadsheets (`list_spreadsheets`). It does
 *                      NOT allow modifying, moving or deleting files.
 *
 * Both are "sensitive" scopes, so in Google Cloud the consent screen can stay in
 * "Testing" mode for personal use. Adding a scope invalidates a previously granted
 * consent: after changing this list, users must run `gsheets-mcp login` again.
 */
export const SCOPES = [
  "https://www.googleapis.com/auth/spreadsheets",
  "https://www.googleapis.com/auth/drive.readonly",
];

function configDir(): string {
  return (
    process.env.GSHEETS_MCP_CONFIG_DIR ||
    path.join(os.homedir(), ".config", "gsheets-mcp")
  );
}

function credentialsPath(): string {
  return (
    process.env.GSHEETS_MCP_CREDENTIALS ||
    path.join(configDir(), "credentials.json")
  );
}

function tokenPath(): string {
  return process.env.GSHEETS_MCP_TOKEN || path.join(configDir(), "token.json");
}

/**
 * Shape of the credentials.json file downloaded from Google Cloud Console for a
 * "Desktop app" OAuth client. Google wraps the fields under either `installed`
 * or `web`; for a Desktop client it is always `installed`.
 */
interface OAuthClientFile {
  installed?: OAuthClientKeys;
  web?: OAuthClientKeys;
}

interface OAuthClientKeys {
  client_id: string;
  client_secret: string;
  redirect_uris?: string[];
}

async function readClientKeys(): Promise<OAuthClientKeys> {
  // Headless/hosted mode (e.g. the Home Assistant add-on): read the OAuth client
  // from environment variables instead of a credentials.json file.
  if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
    return {
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
    };
  }

  const p = credentialsPath();
  let raw: string;
  try {
    raw = await fs.readFile(p, "utf-8");
  } catch {
    throw new Error(
      `OAuth client credentials not found at ${p}.\n` +
        `Download the "Desktop app" OAuth client JSON from Google Cloud Console ` +
        `and save it there (or set GSHEETS_MCP_CREDENTIALS), or provide GOOGLE_CLIENT_ID / ` +
        `GOOGLE_CLIENT_SECRET env vars. See the README for details.`,
    );
  }
  const parsed = JSON.parse(raw) as OAuthClientFile;
  const keys = parsed.installed || parsed.web;
  if (!keys?.client_id || !keys?.client_secret) {
    throw new Error(
      `Malformed credentials file at ${p}: expected an "installed" OAuth client ` +
        `with client_id and client_secret. Make sure you created a "Desktop app" client.`,
    );
  }
  return keys;
}

async function loadSavedToken(): Promise<Credentials | null> {
  // Headless/hosted mode: build the token from a refresh token supplied via env.
  // google-auth-library exchanges it for access tokens automatically. Requires the
  // OAuth app to be in "Production" so the refresh token doesn't expire after 7 days.
  if (process.env.GOOGLE_REFRESH_TOKEN) {
    return { refresh_token: process.env.GOOGLE_REFRESH_TOKEN };
  }
  try {
    const raw = await fs.readFile(tokenPath(), "utf-8");
    return JSON.parse(raw) as Credentials;
  } catch {
    return null;
  }
}

async function saveToken(tokens: Credentials): Promise<void> {
  const dir = configDir();
  await fs.mkdir(dir, { recursive: true });
  // Restrict permissions: the token grants access to the user's spreadsheets.
  await fs.writeFile(tokenPath(), JSON.stringify(tokens, null, 2), {
    mode: 0o600,
  });
  try {
    await fs.chmod(tokenPath(), 0o600);
  } catch {
    // Best-effort on platforms without POSIX permissions (e.g. Windows).
  }
}

function openBrowser(url: string): void {
  const platform = process.platform;
  const command =
    platform === "darwin"
      ? `open "${url}"`
      : platform === "win32"
        ? `start "" "${url}"`
        : `xdg-open "${url}"`;
  exec(command, (err) => {
    if (err) {
      // Non-fatal: the URL is also printed so the user can open it manually.
    }
  });
}

/**
 * Build an OAuth2 client from the stored credentials file, wired up to persist
 * tokens whenever the library refreshes them.
 */
async function createOAuthClient(redirectUri?: string): Promise<OAuth2Client> {
  const keys = await readClientKeys();
  const client = new OAuth2Client({
    clientId: keys.client_id,
    clientSecret: keys.client_secret,
    redirectUri,
  });

  client.on("tokens", (tokens) => {
    // In headless env mode the refresh token comes from GOOGLE_REFRESH_TOKEN;
    // there's no token file to update, so don't write secrets to disk.
    if (process.env.GOOGLE_REFRESH_TOKEN) return;
    // The refresh flow only returns changed fields (usually just access_token
    // and expiry_date); merge with what we already have so we never lose the
    // long-lived refresh_token.
    void (async () => {
      const existing = (await loadSavedToken()) || {};
      await saveToken({ ...existing, ...tokens });
    })();
  });

  return client;
}

/**
 * Run the interactive "installed app" consent flow once and persist the token.
 * Safe to call from a one-off setup command (`gsheets-mcp login`).
 */
export async function login(): Promise<void> {
  const { server, port } = await startLoopbackServer();
  const redirectUri = `http://localhost:${port}`;
  const client = await createOAuthClient(redirectUri);

  const authUrl = client.generateAuthUrl({
    access_type: "offline", // request a refresh_token
    prompt: "consent", // force refresh_token even on re-consent
    scope: SCOPES,
  });

  console.error("\nOpening your browser to authorize gsheets-mcp…");
  console.error("If it doesn't open automatically, visit this URL:\n");
  console.error(authUrl + "\n");
  openBrowser(authUrl);

  try {
    const code = await waitForAuthCode(server, port);
    const { tokens } = await client.getToken({ code, redirect_uri: redirectUri });
    if (!tokens.refresh_token) {
      console.error(
        "\nWarning: Google did not return a refresh_token. If you re-authorize " +
          "later you may be prompted to log in again. (This can happen if the " +
          "account previously granted access; revoke it at " +
          "https://myaccount.google.com/permissions and try again.)",
      );
    }
    await saveToken(tokens);
    console.error(`\n✅ Authorization complete. Token saved to ${tokenPath()}`);
  } finally {
    server.close();
  }
}

/**
 * Return an authenticated OAuth2 client ready for API calls, using the saved
 * token. Throws a clear error (rather than blocking on stdio) if no token
 * exists yet — the MCP server can't open a browser mid-request, so the user is
 * told to run `gsheets-mcp login` first.
 */
export async function getAuthenticatedClient(): Promise<OAuth2Client> {
  const token = await loadSavedToken();
  if (!token) {
    throw new Error(
      `Not authenticated. Run the one-time login first:\n` +
        `  npx gsheets-mcp login   (or: npm run login)\n` +
        `This opens your browser to authorize access to your Google Sheets.`,
    );
  }
  const client = await createOAuthClient();
  client.setCredentials(token);
  return client;
}

/** Start an HTTP server on an ephemeral loopback port. */
function startLoopbackServer(): Promise<{ server: http.Server; port: number }> {
  return new Promise((resolve, reject) => {
    const server = http.createServer();
    server.on("error", reject);
    // Port 0 => OS assigns a free port. Google's Desktop OAuth clients accept
    // any loopback (localhost / 127.0.0.1) redirect URI on any port.
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (address && typeof address === "object") {
        resolve({ server, port: address.port });
      } else {
        reject(new Error("Failed to determine loopback server port"));
      }
    });
  });
}

/** Resolve with the `code` query param from the first OAuth redirect request. */
function waitForAuthCode(server: http.Server, port: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(new Error("Timed out waiting for Google authorization (5 min).")),
      5 * 60 * 1000,
    );

    server.on("request", (req, res) => {
      try {
        const reqUrl = new URL(req.url || "/", `http://localhost:${port}`);
        const error = reqUrl.searchParams.get("error");
        const code = reqUrl.searchParams.get("code");

        if (error) {
          respondHtml(res, `Authorization failed: ${error}. You can close this tab.`);
          clearTimeout(timeout);
          reject(new Error(`Authorization denied: ${error}`));
          return;
        }
        if (code) {
          respondHtml(
            res,
            "✅ Authorization complete. You can close this tab and return to the terminal.",
          );
          clearTimeout(timeout);
          resolve(code);
          return;
        }
        // Ignore favicon and other stray requests.
        respondHtml(res, "Waiting for authorization…");
      } catch (e) {
        clearTimeout(timeout);
        reject(e as Error);
      }
    });
  });
}

function respondHtml(res: http.ServerResponse, message: string): void {
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  res.end(
    `<!doctype html><html><head><meta charset="utf-8"><title>gsheets-mcp</title>` +
      `<style>body{font-family:system-ui,sans-serif;padding:3rem;max-width:32rem;margin:auto}</style>` +
      `</head><body><h1>gsheets-mcp</h1><p>${message}</p></body></html>`,
  );
}
