/**
 * list_spreadsheets — list the user's Google Sheets files on Drive.
 *
 * Read-only: uses the Drive API to enumerate files of the Google Sheets MIME type.
 * Requires the `drive.readonly` scope.
 */

import { z } from "zod";
import { getDriveClient } from "../driveClient.js";
import { textResult, toError, type ToolDefinition } from "./shared.js";

const inputSchema = {
  query: z
    .string()
    .optional()
    .describe(
      "Optional case-insensitive substring to match against the spreadsheet name, " +
        "e.g. 'budget'. Omit to list all spreadsheets.",
    ),
  pageSize: z
    .number()
    .int()
    .min(1)
    .max(1000)
    .optional()
    .describe("Maximum number of spreadsheets to return (default 50, max 1000)."),
  includeTrashed: z
    .boolean()
    .optional()
    .describe("Include spreadsheets in the trash (default false)."),
};

/** Escape a value for safe inclusion inside a Drive query string literal. */
function escapeDriveQuery(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

export const listSpreadsheetsTool: ToolDefinition<typeof inputSchema> = {
  name: "list_spreadsheets",
  config: {
    title: "List spreadsheets",
    description:
      "List the user's Google Sheets files on Drive (most recently modified first). " +
      "Optionally filter by a substring of the name. Returns id, name, modified time and link.",
    inputSchema,
  },
  handler: async ({ query, pageSize, includeTrashed }) => {
    try {
      const drive = await getDriveClient();
      const clauses = ["mimeType='application/vnd.google-apps.spreadsheet'"];
      if (!includeTrashed) clauses.push("trashed=false");
      if (query && query.trim()) {
        clauses.push(`name contains '${escapeDriveQuery(query.trim())}'`);
      }

      const res = await drive.files.list({
        q: clauses.join(" and "),
        pageSize: pageSize ?? 50,
        orderBy: "modifiedTime desc",
        fields: "files(id,name,modifiedTime,webViewLink),nextPageToken",
        spaces: "drive",
      });

      const files = (res.data.files ?? []).map((f) => ({
        id: f.id,
        name: f.name,
        modifiedTime: f.modifiedTime,
        url: f.webViewLink,
      }));

      return textResult(
        JSON.stringify(
          {
            count: files.length,
            hasMore: Boolean(res.data.nextPageToken),
            spreadsheets: files,
          },
          null,
          2,
        ),
      );
    } catch (err) {
      return toError(err);
    }
  },
};
