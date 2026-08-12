# gsheets-mcp — Home Assistant add-on (personal remote MCP)

Run gsheets-mcp as an always-on **remote MCP server** on your Home Assistant OS box,
so you can use it from the **Claude mobile app** (e.g. record training attendance by
talking to Claude from the field) — not just from a desktop.

This is a **single-user, personal** setup: the add-on uses *your* Google account via a
refresh token you generate once. Anyone who can reach the endpoint with the bearer
token can read/write your sheets, so keep it behind Cloudflare Access (below).

---

## Prerequisites

- Home Assistant **OS** (with the Add-on store).
- A working **Cloudflare Tunnel** to your HA box (add-on or `cloudflared`).
- The gsheets-mcp OAuth client already created and a successful `npm run login` on your
  computer (see the main project README, Part 1–3).

---

## Step 1 — Publish the OAuth app to "Production" (important)

Apps left in **Testing** mode have refresh tokens that **expire after 7 days** — no good
for a headless server. Fix it once:

1. Google Cloud Console → **APIs & Services → OAuth consent screen**.
2. Click **Publish app** → confirm (status becomes *In production*).
3. You do **not** need Google's full verification for personal single-user use; the
   "unverified app" notice only appears on the consent screen, which you already passed.

## Step 2 — Collect your three secrets

On the computer where you ran `npm run login`:

- **google_client_id** and **google_client_secret** → from your
  `~/.config/gsheets-mcp/credentials.json` (fields under `"installed"`).
- **google_refresh_token** → re-run `npm run login` (now that the app is in Production),
  then read the `refresh_token` value from `~/.config/gsheets-mcp/token.json`.

Also generate a strong **bearer token** for the endpoint:

```bash
openssl rand -hex 32
```

Keep this — you'll paste it both into the add-on and into the Claude connector.

## Step 3 — Install the add-on

**Option A — as a local add-on:**
1. Copy the folder `ha-addon/gsheets-mcp/` into your HA `/addons/` share (e.g. via the
   Samba or SSH add-on) so it becomes `/addons/gsheets-mcp/`.
2. Settings → Add-ons → **Add-on Store** → ⋮ → **Check for updates**. "gsheets-mcp"
   appears under *Local add-ons*. Open it → **Install**.

**Option B — as a custom repository:** publish this folder in a GitHub repo with a
`repository.yaml`, then add its URL in the Add-on Store (⋮ → Repositories).

## Step 4 — Configure the add-on

On the add-on **Configuration** tab, fill:

| Option | Value |
|---|---|
| `google_client_id` | from credentials.json |
| `google_client_secret` | from credentials.json |
| `google_refresh_token` | from token.json (after re-login in Production) |
| `mcp_auth_token` | the `openssl rand -hex 32` value |

Save, then **Start** the add-on. Check the **Log** tab: you should see
`gsheets-mcp HTTP server listening on http://0.0.0.0:8000/mcp`.

## Step 5 — Route your Cloudflare Tunnel to it

Point a hostname at the add-on's port `8000`. In the Cloudflare Zero Trust dashboard
(or your tunnel config), add a public hostname:

- **Subdomain/host:** e.g. `mcp.trombella.org`
- **Service:** `http://<HA-IP>:8000` (or `http://homeassistant.local:8000`)

Then **protect it** — the endpoint can write your data:

- Add a **Cloudflare Access** application on `mcp.trombella.org` (allow only your email),
  **or** at minimum rely on the bearer token. Access is strongly recommended.

Verify from your phone's browser: `https://mcp.trombella.org/health` should return
`{"status":"ok"}` (after passing Access).

## Step 6 — Add it as a custom connector in Claude (Android)

1. Claude app → **Settings → Connectors → Add custom connector** (availability depends on
   your plan; this is typically a paid-plan feature).
2. **URL:** `https://mcp.trombella.org/mcp`
3. **Authentication:** add an HTTP header `Authorization: Bearer <mcp_auth_token>` if the
   app lets you set headers. (If it doesn't, keep Cloudflare Access as the gate.)
4. Save and enable it.

## Step 7 — Use it from the field

Ask Claude, for example:

> "In the 'DiPo 2012 - Presenze Allenamenti' sheet, mark Marco and Luca present and
> Giovanni absent for today's session."

Claude will use `list_spreadsheets` / `get_sheet_info` / `update_range` / `append_rows`
to update the sheet live.

---

## Troubleshooting

- **Log: `MCP_AUTH_TOKEN is required`** — the `mcp_auth_token` option is empty.
- **`invalid_grant`** — the refresh token is stale or the app is still in *Testing* (7-day
  expiry). Re-do Step 1 + regenerate the refresh token (Step 2).
- **`Unauthorized` from the connector** — the bearer token in Claude doesn't match
  `mcp_auth_token`.
- **`insufficient authentication scopes`** — regenerate the refresh token after the scope
  change (`npm run login`).
- **Health OK but connector fails** — make sure the connector URL ends in `/mcp`, not `/`.
