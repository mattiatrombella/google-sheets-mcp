/**
 * append_rows — append rows after the last row of data in a table/sheet.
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
      "A1 notation identifying the table to append to, e.g. 'Sheet1' or 'Sheet1!A1'. " +
        "Google finds the existing table that overlaps this range and appends after its last row.",
    ),
  values: z
    .array(z.array(z.union([z.string(), z.number(), z.boolean(), z.null()])))
    .describe(
      "A 2D array of rows to append, e.g. [[\"a\", 1], [\"b\", 2]]. Each inner array is a row.",
    ),
  valueInputOption: z
    .enum(["USER_ENTERED", "RAW"])
    .optional()
    .describe(
      "How input is interpreted. USER_ENTERED (default) parses like typing in the UI; " +
        "RAW stores values verbatim.",
    ),
};

export const appendRowsTool: ToolDefinition<typeof inputSchema> = {
  name: "append_rows",
  config: {
    title: "Append rows",
    description:
      "Append rows to the end of a table in a Google Sheet. New rows are inserted " +
      "after the last row containing data in the referenced table.",
    inputSchema,
  },
  handler: async ({ spreadsheetId, range, values, valueInputOption }) => {
    try {
      const sheets = await getSheetsClient();
      const res = await sheets.spreadsheets.values.append({
        spreadsheetId,
        range,
        valueInputOption: valueInputOption ?? "USER_ENTERED",
        insertDataOption: "INSERT_ROWS",
        requestBody: { values },
      });
      const updates = res.data.updates;
      return textResult(
        JSON.stringify(
          {
            tableRange: res.data.tableRange,
            updatedRange: updates?.updatedRange,
            updatedRows: updates?.updatedRows,
            updatedCells: updates?.updatedCells,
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
