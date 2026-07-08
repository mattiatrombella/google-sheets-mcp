#!/usr/bin/env node
/**
 * gsheets-mcp — entrypoint.
 *
 * Two modes:
 *   • `gsheets-mcp login`  → run the one-time interactive OAuth consent flow.
 *   • `gsheets-mcp`        → start the MCP server over stdio (for Claude Desktop
 *                             / Claude Code / any MCP client).
 *
 * IMPORTANT: on the stdio transport, stdout is reserved for the MCP protocol.
 * All human-readable logging must go to stderr (console.error), never stdout.
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { login } from "./auth.js";
import type { ToolDefinition } from "./tools/shared.js";
import { readRangeTool } from "./tools/readRange.js";
import { updateRangeTool } from "./tools/updateRange.js";
import { appendRowsTool } from "./tools/appendRows.js";
import { listSpreadsheetsTool } from "./tools/listSpreadsheets.js";
import { getSheetInfoTool } from "./tools/getSheetInfo.js";

const TOOLS: ToolDefinition<any>[] = [
  listSpreadsheetsTool,
  getSheetInfoTool,
  readRangeTool,
  updateRangeTool,
  appendRowsTool,
];

async function runServer(): Promise<void> {
  const server = new McpServer({
    name: "gsheets-mcp",
    version: "0.1.0",
  });

  for (const tool of TOOLS) {
    server.registerTool(tool.name, tool.config, tool.handler);
  }

  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("gsheets-mcp server running on stdio.");
}

async function main(): Promise<void> {
  const command = process.argv[2];

  if (command === "login") {
    await login();
    return;
  }

  if (command && command !== "serve") {
    console.error(`Unknown command: ${command}`);
    console.error("Usage: gsheets-mcp [login|serve]");
    process.exit(1);
  }

  await runServer();
}

main().catch((err) => {
  console.error("Fatal error:", err instanceof Error ? err.message : err);
  process.exit(1);
});
