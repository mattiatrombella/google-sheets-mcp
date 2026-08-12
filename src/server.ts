/**
 * Server factory: builds an McpServer with all tools registered.
 *
 * Shared by both transports — stdio (one server for the process) and HTTP (one
 * server per session). Keeping tool registration here avoids duplicating it.
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { ToolDefinition } from "./tools/shared.js";
import { readRangeTool } from "./tools/readRange.js";
import { updateRangeTool } from "./tools/updateRange.js";
import { appendRowsTool } from "./tools/appendRows.js";
import { listSpreadsheetsTool } from "./tools/listSpreadsheets.js";
import { getSheetInfoTool } from "./tools/getSheetInfo.js";

export const SERVER_NAME = "gsheets-mcp";
export const SERVER_VERSION = "0.2.0";

const TOOLS: ToolDefinition<any>[] = [
  listSpreadsheetsTool,
  getSheetInfoTool,
  readRangeTool,
  updateRangeTool,
  appendRowsTool,
];

export function buildServer(): McpServer {
  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION });
  for (const tool of TOOLS) {
    server.registerTool(tool.name, tool.config, tool.handler);
  }
  return server;
}
