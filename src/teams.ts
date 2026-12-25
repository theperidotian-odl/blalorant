// The site's team list comes from the Command Center's Teams tab: code, name, emoji, colours, competition, region and
// (column H, optional) the manager's public display name.
// teamsFromSheet turns the tab into branding.json's shape; the CLI part writes it where the site is being built.
// Run: npm run teams -- <output path>   (needs GOOGLE_SERVICE_ACCOUNT_JSON and COMMAND_CENTER_SHEET_ID)
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { GoogleSheetsApi, parseServiceAccountKey, sheetIdFrom, type SheetsApi } from "./sheet/api.js";

export interface BrandTeam { id: string; name: string; emoji: string; primary: string; secondary: string; competition: string; region: string; manager?: string; /** A national team (src/nationals.ts), not a club. */ national?: boolean }

export const HEX = /^#[0-9a-fA-F]{6}$/;

/** Reads Teams!A2:H. Rows without a code or name are skipped. Problems come back as plain-English warnings. */
export async function teamsFromSheet(sheet: SheetsApi): Promise<{ teams: BrandTeam[]; warnings: string[] }> {
  const rows = await sheet.getValues("Teams!A2:H1000");
  const teams: BrandTeam[] = [], warnings: string[] = [], seen = new Set<string>();
  rows.forEach((r, i) => {
    const [code = "", name = "", emoji = "", primary = "", secondary = "", competition = "", region = "", manager = ""] = r.map((c) => c.trim());
    if (!code && !name) return;
    const row = i + 2;
    if (!code || !name) { warnings.push(`Teams row ${row} needs both a code and a name; it was left out.`); return; }
    if (seen.has(code)) { warnings.push(`Teams row ${row}: the code ${code} is used twice; the second one was left out.`); return; }
    seen.add(code);
    const colour = (c: string, what: string) => { if (c && !HEX.test(c)) { warnings.push(`Teams row ${row} (${code}): ${what} color "${c}" is not #rrggbb; it was ignored.`); return ""; } return c.toUpperCase(); };
    teams.push({ id: code, name, emoji, primary: colour(primary, "primary"), secondary: colour(secondary, "secondary"), competition, region, ...(manager ? { manager } : {}) });
  });
  return { teams, warnings };
}

async function main(): Promise<void> {
  const out = process.argv[2];
  if (!out) throw new Error("Give the path to write, e.g. npm run teams -- _site/branding.json");
  const sheet = new GoogleSheetsApi(sheetIdFrom(process.env.COMMAND_CENTER_SHEET_ID ?? ""), parseServiceAccountKey(process.env.GOOGLE_SERVICE_ACCOUNT_JSON ?? ""));
  const { teams, warnings } = await teamsFromSheet(sheet);
  for (const w of warnings) console.log(`::warning::${w}`);
  if (!teams.length) throw new Error("The Teams tab has no teams; the site keeps its previous team list.");
  writeFileSync(out, JSON.stringify({ teams }, null, 1) + "\n");
  console.log(`Wrote ${teams.length} teams to ${out}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((e: unknown) => { console.error(`::error::${e instanceof Error ? e.message : String(e)}`); process.exit(1); });
}
