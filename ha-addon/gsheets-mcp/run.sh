#!/bin/sh
# Entry point: read the add-on options and start the MCP server in HTTP mode.
set -e

OPTIONS=/data/options.json

export GOOGLE_CLIENT_ID="$(jq -r '.google_client_id // empty' "$OPTIONS")"
export GOOGLE_CLIENT_SECRET="$(jq -r '.google_client_secret // empty' "$OPTIONS")"
export GOOGLE_REFRESH_TOKEN="$(jq -r '.google_refresh_token // empty' "$OPTIONS")"
export MCP_AUTH_TOKEN="$(jq -r '.mcp_auth_token // empty' "$OPTIONS")"
export PORT=8000
export MCP_HTTP_HOST=0.0.0.0

if [ -z "$MCP_AUTH_TOKEN" ]; then
  echo "ERROR: 'mcp_auth_token' option is empty. Set a long random string in the add-on configuration." >&2
  exit 1
fi
if [ -z "$GOOGLE_REFRESH_TOKEN" ] || [ -z "$GOOGLE_CLIENT_ID" ] || [ -z "$GOOGLE_CLIENT_SECRET" ]; then
  echo "ERROR: Google credentials are incomplete. Fill google_client_id, google_client_secret and google_refresh_token." >&2
  exit 1
fi

echo "Starting gsheets-mcp (HTTP mode) on port ${PORT}…"
exec node /app/dist/index.js serve-http
