/**
 * read_range — read values from a range of a spreadsheet.
 */

import { z } from "zod";
import { getSheetsClient } from "../sheetsClient.js";
import { textResult, toError, type ToolDefinition } from "./shared.js";

const inputSchema = {
  spreadsheetId: z
    .string()
    .describe(
      "The ID of the spreadsheet (the long string in the sheet URL: " +
        "https://docs.google.com/spreadsheets/d/<ID>/edit).",
    ),
  range: z
    .string()
    .describe(
      "A1 notation of the range to read, e.g. 'Sheet1!A1:D10' or 'Sheet1' for the whole sheet.",
    ),
  majorDimension: z
    .enum(["ROWS", "COLUMNS"])
    .optional()
    .describe("Whether the returned values are grouped by ROWS (default) or COLUMNS."),
  valueRenderOption: z
    .enum(["FORMATTED_VALUE", "UNFORMATTED_VALUE", "FORMULA"])
    .optional()
    .describe(
      "How values are rendered. FORMATTED_VALUE (default) returns strings as shown " +
        "in the UI; UNFORMATTED_VALUE returns raw numbers/booleans; FORMULA returns formulas.",
    ),
};

export const readRangeTool: ToolDefinition<typeof inputSchema> = {
  name: "read_range",
  config: {
    title: "Read range",
    description:
      "Read values from a range of a Google Sheet (A1 notation). Returns the cell " +
      "values as a 2D array plus the resolved range.",
    inputSchema,
  },
  handler: async ({ spreadsheetId, range, majorDimension, valueRenderOption }) => {
    try {
      const sheets = await getSheetsClient();
      const res = await sheets.spreadsheets.values.get({
        spreadsheetId,
        range,
        majorDimension,
        valueRenderOption,
      });
      const values = res.data.values ?? [];
      return textResult(
        JSON.stringify(
          {
            range: res.data.range,
            majorDimension: res.data.majorDimension,
            rowCount: values.length,
            values,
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
