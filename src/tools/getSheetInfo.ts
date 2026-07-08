/**
 * get_sheet_info — metadata about a spreadsheet: its title and the tabs (sheets)
 * it contains, with their IDs and dimensions.
 *
 * Uses only the `spreadsheets` scope (no Drive access needed). Handy for
 * discovering the real, locale-dependent tab names (e.g. "Foglio1" vs "Sheet1")
 * before calling read_range / update_range / append_rows.
 */

import { z } from "zod";
import { getSheetsClient } from "../sheetsClient.js";
import { textResult, toError, type ToolDefinition } from "./shared.js";

const inputSchema = {
  spreadsheetId: z
    .string()
    .describe("The ID of the spreadsheet (the long string in the sheet URL)."),
};

export const getSheetInfoTool: ToolDefinition<typeof inputSchema> = {
  name: "get_sheet_info",
  config: {
    title: "Get sheet info",
    description:
      "Get metadata about a spreadsheet: its title, locale/time zone, and the list of " +
      "tabs (sheets) it contains — each with its tab name, sheetId, index and grid size " +
      "(rows × columns). Use this to find the exact tab name to reference in ranges.",
    inputSchema,
  },
  handler: async ({ spreadsheetId }) => {
    try {
      const sheets = await getSheetsClient();
      const res = await sheets.spreadsheets.get({
        spreadsheetId,
        fields:
          "spreadsheetId,spreadsheetUrl,properties(title,locale,timeZone),sheets(properties(sheetId,title,index,sheetType,gridProperties(rowCount,columnCount)))",
      });

      const tabs = (res.data.sheets ?? []).map((s) => {
        const p = s.properties ?? {};
        return {
          title: p.title,
          sheetId: p.sheetId,
          index: p.index,
          sheetType: p.sheetType,
          rowCount: p.gridProperties?.rowCount,
          columnCount: p.gridProperties?.columnCount,
        };
      });

      return textResult(
        JSON.stringify(
          {
            spreadsheetId: res.data.spreadsheetId,
            title: res.data.properties?.title,
            locale: res.data.properties?.locale,
            timeZone: res.data.properties?.timeZone,
            url: res.data.spreadsheetUrl,
            tabCount: tabs.length,
            tabs,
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
