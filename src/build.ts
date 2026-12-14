// Builds everything the website reads from the Command Center, into a site folder (the deploy copies site/ there first):
//   branding.json        teams: code, name, emoji, colours (Teams tab)
//   site.json            the site title and the manager web app address (Settings tab)
//   calendar.json        the sim calendar (Calendar tab)
//   rosters.json         each team's players: name, nationality, level, best three agents, and the comp the
//                        team would play on each map today (the engine's best comp and player-to-agent fit) with
//                        each player's Current Stat on that agent (commissioner 2026-12-14; Valley/Peak stay private)
//   data/live.dat        official matches from 3 hours ago to 24 hours ahead, plus the exhibitions (scrambled)
//   data/results.json    every finished official match
//   data/schedule.json   every match on the Schedule tab
// Run: npm run build -- <site folder>   (needs GOOGLE_SERVICE_ACCOUNT_JSON and COMMAND_CENTER_SHEET_ID)
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { parseCalendar, parseWhen, easternToMs } from "./calendar.js";
import { clockFrom, loadLeague, loadSettings } from "./engine/data.js";
import { AGENTS, type League } from "./engine/types.js";
import { planFor } from "./engine/match.js";
import { exhibitionField, exhibitions, officialMatches, readFrozen, scheduleFromSheet } from "./league.js";
import { scramble, type LiveMatch } from "./live.js";
import { GoogleSheetsApi, parseServiceAccountKey, sheetIdFrom, type SheetsApi } from "./sheet/api.js";
import { teamsFromSheet, type BrandTeam } from "./teams.js";

const HOUR = 3600_000;
export const LIVE_BACK = 3, LIVE_AHEAD = 24;

/** The meta: every agent seen in the Comps tab, most-used first, with how many comps it is in (ties keep AGENTS order). */
export function metaAgents(league: League): [string, number][] {
  const n = new Map<string, number>();
  for (const c of league.comps) for (const a of c.agents) n.set(a, (n.get(a) ?? 0) + 1);
  return AGENTS.filter((a) => n.has(a)).map((a) => [a, n.get(a)!] as [string, number]).sort((a, b) => b[1] - a[1]);
}

export function rosters(teams: BrandTeam[], league: League) {
  return teams.map((t) => {
    const roster = league.players.filter((p) => p.team === t.name);
    return {
    id: t.id,
    // Comp per map: [map, comp name, [player, agent] x5]. Empty when the team has fewer than five players.
    comps: roster.length >= 5 ? league.maps.map((map) => {
      const plan = planFor(roster, map, league);
      return { map, comp: plan.comp, picks: plan.picks.map((x) => [x.player, x.agent, x.stat] as [string, string, number]) };
    }) : [],
    players: league.players.filter((p) => p.team === t.name).map((p) => ({
      n: p.name, nat: p.nation, lvl: p.level,
      best: AGENTS.filter((a) => (p.stats[a] ?? 0) > 0).sort((a, b) => (p.stats[b] ?? 0) - (p.stats[a] ?? 0)).slice(0, 3),
      // Proficiency (Current Stat) on the meta agents only, in metaAgents order. Off-meta agents stay private (manager view).
      prof: metaAgents(league).map(([a]) => p.stats[a] ?? 0),
    })),
    };
  }).filter((t) => t.players.length);
}


export function exhibitionsEnd(settings: Record<string, string>): number | null {
  const w = parseWhen(settings["exhibitions end"] ?? "");
  return w ? easternToMs(...w) : null;
}

export async function build(sheet: SheetsApi, secret: string, out: string, now = Date.now()): Promise<string[]> {
  const warnings: string[] = [], warn = (s: string) => warnings.push(s);
  const [{ teams, warnings: tw }, league, settings, cal] = await Promise.all([
    teamsFromSheet(sheet), loadLeague(sheet), loadSettings(sheet), sheet.getValues("Calendar!A1:Z3000").catch(() => [] as string[][]),
  ]);
  tw.forEach(warn);
  const clock = clockFrom(settings);
  const { matches: sched, warnings: sw } = await scheduleFromSheet(sheet, teams);
  sw.forEach(warn);
  let c: ReturnType<typeof parseCalendar> = { rows: [], warnings: [] };
  try { c = cal.length ? parseCalendar(cal) : c; } catch (e) { warn(`Calendar tab: ${e instanceof Error ? e.message : String(e)}`); }
  c.warnings.forEach(warn);

  const official = officialMatches(sched, league, secret, clock, readFrozen(), now + LIVE_AHEAD * HOUR, warn);
  const firstOfficial = sched.length ? sched[0]!.start : null;
  const on = !/^off$/i.test(settings["exhibitions"] ?? "On");
  const ends = [exhibitionsEnd(settings), firstOfficial].filter((x): x is number => x !== null);
  const exh = on ? exhibitions(league, secret, now, exhibitionField(teams, league), Number(settings["exhibitions per hour"] || 2), clock, ends.length ? Math.min(...ends) : null, LIVE_BACK, LIVE_AHEAD) : [];
  const live = [...official.filter((m) => m.e >= now - LIVE_BACK * HOUR), ...exh].sort((a, b) => a.s - b.s);
  const finished = official.filter((m) => m.e <= now);

  mkdirSync(join(out, "data"), { recursive: true });
  const put = (f: string, data: unknown) => writeFileSync(join(out, f), JSON.stringify(data) + "\n");
  if (teams.length) put("branding.json", { teams });
  put("site.json", { title: settings["site title"] || "Blalorant", managerUrl: /^https:\/\/script\.google\.com\//.test(settings["manager app url"] ?? "") ? settings["manager app url"] : "" });
  put("calendar.json", { rows: c.rows });
  put("rosters.json", { meta: metaAgents(league), comps: league.comps.length, teams: rosters(teams, league) });
  writeFileSync(join(out, "data/live.dat"), scramble({ v: 1, built: now, matches: live }) + "\n");
  put("data/results.json", { built: now, matches: finished });
  put("data/schedule.json", { built: now, matches: sched.map((o) => ({ k: o.id, s: o.start, comp: o.comp, stage: o.stage, t1: o.t1.id, t2: o.t2.id, bo: o.bo })) });
  console.log(`Built: ${teams.length} teams, ${league.players.length} players, ${sched.length} scheduled, ${finished.length} finished, ${live.length} on the live page (${exh.length} exhibitions)`);
  return warnings;
}

export function secretFrom(privateKey: string): string {
  return createHash("sha256").update(privateKey).digest("hex");
}

async function main(): Promise<void> {
  const out = process.argv[2];
  if (!out) throw new Error("Give the site folder, e.g. npm run build -- _site");
  const key = parseServiceAccountKey(process.env.GOOGLE_SERVICE_ACCOUNT_JSON ?? "");
  const sheet = new GoogleSheetsApi(sheetIdFrom(process.env.COMMAND_CENTER_SHEET_ID ?? ""), key);
  for (const w of await build(sheet, secretFrom(key.private_key), out)) console.log(`::warning::${w}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((e: unknown) => { console.error(`::error::${e instanceof Error ? e.message : String(e)}`); process.exit(1); });
}
