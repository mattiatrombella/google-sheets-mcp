/**
 * Shared types and helpers for MCP tool definitions.
 */

import type { ZodRawShape, ZodTypeAny, infer as ZodInfer } from "zod";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

/** Object type inferred from a Zod raw shape (the parsed tool arguments). */
type InferShape<Shape extends ZodRawShape> = {
  [K in keyof Shape]: Shape[K] extends ZodTypeAny ? ZodInfer<Shape[K]> : never;
};

/**
 * A self-contained MCP tool: its name, registration config (title/description/
 * input schema) and an async handler that receives the parsed arguments.
 */
export interface ToolDefinition<Shape extends ZodRawShape = ZodRawShape> {
  name: string;
  config: {
    title?: string;
    description?: string;
    inputSchema: Shape;
  };
  handler: (args: InferShape<Shape>) => Promise<CallToolResult>;
}

/** Wrap a plain string as a successful MCP text result. */
export function textResult(text: string): CallToolResult {
  return { content: [{ type: "text", text }] };
}

/** Convert a thrown value into a user-facing MCP error result. */
export function toError(err: unknown): CallToolResult {
  const message = extractMessage(err);
  return {
    content: [{ type: "text", text: `Error: ${message}` }],
    isError: true,
  };
}

/**
 * Pull the most useful message out of an error. Google API errors put the
 * meaningful text under `response.data.error.message`; fall back gracefully.
 */
function extractMessage(err: unknown): string {
  if (err && typeof err === "object") {
    const anyErr = err as {
      response?: { data?: { error?: { message?: string } | string } };
      message?: string;
    };
    const apiError = anyErr.response?.data?.error;
    if (typeof apiError === "object" && apiError?.message) return apiError.message;
    if (typeof apiError === "string") return apiError;
    if (anyErr.message) return anyErr.message;
  }
  return String(err);
}
