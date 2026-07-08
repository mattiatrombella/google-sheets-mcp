/**
 * update_range — write/overwrite values into a range of a spreadsheet.
 */

import { z } from "zod";
import { getSheetsClient } from "../sheetsClient.js";
import { textResult, toError, type ToolDefinition } from "./shared.js";

const inputSchema = {
  spreadsheetId: z
    .string()
    .describe("The ID of the spreadsheet (the long string in the sheet URL)."),
  range: z
    .string()
    .describe(
      "A1 notation of the range to write, e.g. 'Sheet1!A1'. The top-left cell " +
        "anchors the write; the values array determines how far it extends.",
    ),
  values: z
    .array(z.array(z.union([z.string(), z.number(), z.boolean(), z.null()])))
    .describe(
      "A 2D array of rows and cells to write, e.g. [[\"a\", 1], [\"b\", 2]]. " +
        "Each inner array is a row.",
    ),
  valueInputOption: z
    .enum(["USER_ENTERED", "RAW"])
    .optional()
    .describe(
      "How input is interpreted. USER_ENTERED (default) parses like typing in the UI " +
        "(so '=SUM(A1:A2)' becomes a formula, '10%' becomes 0.1). RAW stores values verbatim.",
    ),
};

export const updateRangeTool: ToolDefinition<typeof inputSchema> = {
  name: "update_range",
  config: {
    title: "Update range",
    description:
      "Write values into a range of a Google Sheet, overwriting existing cells. " +
      "Values are given as a 2D array anchored at the range's top-left cell.",
    inputSchema,
  },
  handler: async ({ spreadsheetId, range, values, valueInputOption }) => {
    try {
      const sheets = await getSheetsClient();
      const res = await sheets.spreadsheets.values.update({
        spreadsheetId,
        range,
        valueInputOption: valueInputOption ?? "USER_ENTERED",
        requestBody: { values },
      });
      return textResult(
        JSON.stringify(
          {
            updatedRange: res.data.updatedRange,
            updatedRows: res.data.updatedRows,
            updatedColumns: res.data.updatedColumns,
            updatedCells: res.data.updatedCells,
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
