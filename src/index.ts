#!/usr/bin/env node
/**
 * gsheets-mcp — entrypoint.
 *
 * Modes:
 *   • `gsheets-mcp login`       → one-time interactive OAuth consent flow.
 *   • `gsheets-mcp` / `serve`   → MCP server over stdio (Claude Desktop / Code).
 *   • `gsheets-mcp serve-http`  → MCP server over HTTP (remote connector, e.g. the
 *                                  Claude mobile app). Requires MCP_AUTH_TOKEN.
 *
 * IMPORTANT: on the stdio transport, stdout is reserved for the MCP protocol.
 * All human-readable logging must go to stderr (console.error), never stdout.
 */

import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { login } from "./auth.js";
import { buildServer } from "./server.js";
import { runHttpServer } from "./httpServer.js";

async function runStdioServer(): Promise<void> {
  const server = buildServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("gsheets-mcp server running on stdio.");
}

async function main(): Promise<void> {
  const command = process.argv[2];

  switch (command) {
    case "login":
      await login();
      return;
    case "serve-http":
      await runHttpServer();
      return;
    case undefined:
    case "serve":
      await runStdioServer();
      return;
    default:
      console.error(`Unknown command: ${command}`);
      console.error("Usage: gsheets-mcp [login|serve|serve-http]");
      process.exit(1);
  }
}

main().catch((err) => {
  console.error("Fatal error:", err instanceof Error ? err.message : err);
  process.exit(1);
});
