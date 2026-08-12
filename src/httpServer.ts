/**
 * HTTP transport for gsheets-mcp (Streamable HTTP).
 *
 * Exposes the MCP server over HTTP so it can be reached as a *remote* connector
 * (e.g. from the Claude mobile app) instead of only as a local stdio process.
 * Designed for single-user, self-hosted use (e.g. a Home Assistant add-on behind
 * a Cloudflare Tunnel).
 *
 * Security: every request must carry a bearer token matching MCP_AUTH_TOKEN. This
 * is defense-in-depth — you should ALSO put the endpoint behind a network-level
 * gate (Cloudflare Access, VPN, etc.), because this endpoint can write to your
 * spreadsheets. The server refuses to start without MCP_AUTH_TOKEN set.
 *
 * Endpoints (all on the same path, default /mcp):
 *   POST   → client→server messages (initialize creates a session)
 *   GET    → server→client SSE stream for an existing session
 *   DELETE → terminate a session
 */

import * as http from "node:http";
import { randomUUID } from "node:crypto";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";
import { buildServer } from "./server.js";

const MCP_PATH = process.env.MCP_HTTP_PATH || "/mcp";
const SESSION_HEADER = "mcp-session-id";

/** Active transports keyed by session id. */
const transports = new Map<string, StreamableHTTPServerTransport>();

function unauthorized(res: http.ServerResponse): void {
  res.writeHead(401, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ jsonrpc: "2.0", error: { code: -32001, message: "Unauthorized" }, id: null }));
}

function badRequest(res: http.ServerResponse, message: string): void {
  res.writeHead(400, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ jsonrpc: "2.0", error: { code: -32000, message }, id: null }));
}

/** Constant-time-ish bearer check against the configured secret. */
function isAuthorized(req: http.IncomingMessage, secret: string): boolean {
  const header = req.headers["authorization"];
  if (!header || Array.isArray(header)) return false;
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) return false;
  const provided = match[1].trim();
  // Length check first avoids leaking length via timing on the compare below.
  if (provided.length !== secret.length) return false;
  let diff = 0;
  for (let i = 0; i < provided.length; i++) diff |= provided.charCodeAt(i) ^ secret.charCodeAt(i);
  return diff === 0;
}

function readBody(req: http.IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c as Buffer));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf-8");
      if (!raw) return resolve(undefined);
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

export async function runHttpServer(): Promise<void> {
  const secret = process.env.MCP_AUTH_TOKEN;
  if (!secret) {
    throw new Error(
      "MCP_AUTH_TOKEN is required for HTTP mode (it guards write access to your " +
        "spreadsheets). Set it to a long random string and send it as `Authorization: " +
        "Bearer <token>` from the client.",
    );
  }
  const port = Number(process.env.PORT || process.env.MCP_HTTP_PORT || 8000);
  const host = process.env.MCP_HTTP_HOST || "0.0.0.0";

  const httpServer = http.createServer((req, res) => {
    void handleRequest(req, res, secret).catch((err) => {
      console.error("Request handler error:", err);
      if (!res.headersSent) badRequest(res, err instanceof Error ? err.message : "Internal error");
    });
  });

  httpServer.listen(port, host, () => {
    console.error(`gsheets-mcp HTTP server listening on http://${host}:${port}${MCP_PATH}`);
  });
}

async function handleRequest(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  secret: string,
): Promise<void> {
  const url = new URL(req.url || "/", "http://localhost");

  // Lightweight, unauthenticated health check for the host/tunnel.
  if (url.pathname === "/health" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ status: "ok" }));
    return;
  }

  if (url.pathname !== MCP_PATH) {
    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Not found" }));
    return;
  }

  if (!isAuthorized(req, secret)) {
    unauthorized(res);
    return;
  }

  const sessionId = req.headers[SESSION_HEADER];
  const existing = typeof sessionId === "string" ? transports.get(sessionId) : undefined;

  if (req.method === "POST") {
    const body = await readBody(req);
    let transport = existing;

    if (!transport) {
      // A session only starts on an `initialize` request.
      if (!isInitializeRequest(body)) {
        badRequest(res, "No valid session. Send an initialize request first.");
        return;
      }
      transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID(),
        onsessioninitialized: (id) => {
          transports.set(id, transport!);
        },
      });
      transport.onclose = () => {
        if (transport!.sessionId) transports.delete(transport!.sessionId);
      };
      const server = buildServer();
      await server.connect(transport);
    }

    await transport.handleRequest(req, res, body);
    return;
  }

  if (req.method === "GET" || req.method === "DELETE") {
    if (!existing) {
      badRequest(res, "Unknown or missing session id.");
      return;
    }
    await existing.handleRequest(req, res);
    return;
  }

  res.writeHead(405, { "Content-Type": "application/json", Allow: "GET, POST, DELETE" });
  res.end(JSON.stringify({ error: "Method not allowed" }));
}
