/**
 * Thin wrapper around the googleapis Drive v3 client.
 *
 * Used only for read-only Drive operations (listing/finding spreadsheets). Shares
 * the same authenticated OAuth2 client as the Sheets wrapper, cached for the
 * lifetime of the process.
 */

import { google, drive_v3 } from "googleapis";
import { getAuthenticatedClient } from "./auth.js";

let cached: drive_v3.Drive | null = null;

export async function getDriveClient(): Promise<drive_v3.Drive> {
  if (cached) return cached;
  const auth = await getAuthenticatedClient();
  cached = google.drive({ version: "v3", auth });
  return cached;
}
