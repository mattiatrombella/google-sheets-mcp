/**
 * Thin wrapper around the googleapis Sheets v4 client.
 *
 * Keeps a single authenticated client cached for the lifetime of the process so
 * every tool call reuses the same OAuth2 credentials (and its automatic token
 * refresh) instead of re-reading the token file each time.
 */

import { google, sheets_v4 } from "googleapis";
import { getAuthenticatedClient } from "./auth.js";

let cached: sheets_v4.Sheets | null = null;

export async function getSheetsClient(): Promise<sheets_v4.Sheets> {
  if (cached) return cached;
  const auth = await getAuthenticatedClient();
  cached = google.sheets({ version: "v4", auth });
  return cached;
}
