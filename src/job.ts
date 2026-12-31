// The match job (run by the Daily sim workflow every 5 minutes): locks each match a few minutes before it starts
// (data/locked, encrypted; see locks.ts), and freezes every official match that has
// finished into data/results/<id>.json, so its result never changes again, and queues it for Discord. Reports to GitHub
// Actions whether anything changed (changed=true: commit and republish) and whether there is anything on the live page.
// Run: npm run job   (needs GOOGLE_SERVICE_ACCOUNT_JSON and COMMAND_CENTER_SHEET_ID)
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { exhibitionMatches, exhStats, LIVE_AHEAD, LIVE_BACK, renamed, secretFrom } from "./build.js";
import { addExhibitions, readExh, writeExh } from "./ratings.js";
import { queueResult } from "./discord.js";
import { clockFrom, loadLeague, loadSettings } from "./engine/data.js";
import { keepExhibitions, keptExhibitions } from "./history.js";
import { freeze, officialMatches, playOfficial, readFrozen, scheduleFromSheet } from "./league.js";
import { LOCK_AHEAD, lockHour, lockOfficial, locksFor, pruneLocks } from "./locks.js";
import { exhibitionWinShare, withBracket } from "./saturnalia.js";
import { withOlympics } from "./olympics.js";
import { queueStandings } from "./standings.js";
import { GoogleSheetsApi, parseServiceAccountKey, sheetIdFrom, type SheetsApi } from "./sheet/api.js";
import { teamsFromSheet } from "./teams.js";
import { readNames, renameMap, trackNames, writeNames } from "./names.js";
import { recordRolls } from "./rolls.js";
import { recordLedger } from "./ledger.js";
import { checkEquipment } from "./items.js";
import { runLevelUps } from "./levels.js";
import { runShuffles } from "./shuffle.js";
import { checkNations, withNations } from "./nationals.js";
import { loadPings, NO_PINGS, queueReminders } from "./pings.js";

const HOUR = 3600_000;

export async function runJob(sheet: SheetsApi, secret: string, now = Date.now()): Promise<{ changed: boolean; live: boolean; frozen: string[]; warnings: string[] }> {
  const warnings: string[] = [];
  const [{ teams }, league, settings] = await Promise.all([teamsFromSheet(sheet), loadLeague(sheet), loadSettings(sheet)]);
  const everyone = withNations(teams, league, (s) => warnings.push(s)); // clubs and national teams
  const { matches: onSheet, warnings: sw } = await scheduleFromSheet(sheet, everyone);
  warnings.push(...sw);
  const frozen = readFrozen(), sched = withOlympics(withBracket(onSheet, frozen, teams, secret, exhibitionWinShare(keptExhibitions())), frozen, everyone, secret), done: string[] = [], locks = locksFor(secret), clock = clockFrom(settings);
  // Lock every official match and exhibition hour that starts within the next few minutes (or has started), so the
  // builds show the copy played at the start, whatever is edited on the sheet afterwards.
  let locked = 0;
  for (const o of sched) {
    if (o.start > now + LOCK_AHEAD || frozen.has(o.id) || locks.official.has(o.id)) continue;
    try { const m = playOfficial(o, league, secret, clock); lockOfficial(secret, m); locks.official.set(m.k, m); locked++; } catch (e) { warnings.push(`${o.id}: ${e instanceof Error ? e.message : String(e)}`); }
  }
  const firstOfficial = sched.length ? sched[0]!.start : null, byHour = new Map<string, import("./live.js").LiveMatch[]>();
  for (const m of exhibitionMatches(league, secret, now, teams, settings, firstOfficial, LIVE_BACK, LOCK_AHEAD / HOUR)) {
    const h = new Date(m.s).toISOString().slice(0, 13);
    if (!locks.hours.has(h)) byHour.set(h, [...(byHour.get(h) ?? []), m]);
  }
  for (const [h, ms] of byHour) { lockHour(secret, h, ms); locks.hours.set(h, ms); locked++; }
  // Player renames: remember every name each pack player has had, so saved matches show their current name. Done before
  // results are queued, so a match locked under an old name is posted to Discord under the current one.
  const names = readNames(), packRows = await sheet.getValues("'Pack Players'!A1:CZ3000").catch(() => [] as string[][]);
  const newNames = packRows.length > 1 && trackNames(names, packRows);
  if (newNames) writeNames(names);
  // Discord pings (src/pings.ts). A problem reading them never holds up a result.
  let pings = NO_PINGS;
  try { pings = await loadPings(sheet, everyone, (s) => warnings.push(s)); } catch (e) { warnings.push(`Match pings: ${e instanceof Error ? e.message : String(e)}`); }
  const played = officialMatches(sched, league, secret, clock, frozen, now, (s) => warnings.push(s));
  for (const m of played) {
    if (frozen.has(m.k) || m.e > now) continue;
    freeze(m);
    const o = sched.find((x) => x.id === m.k)!;
    const after = [...new Set([o.t1, o.t2].map(pings.after).filter((r): r is string => !!r))];
    queueResult(renamed([m], packRows, [])[0]!, o, everyone, undefined, after);
    done.push(m.k);
  }
  let notices = false;
  // The reminder 15 minutes before each official start time.
  try { if (queueReminders(now, sched.filter((o) => !frozen.has(o.id)), pings)) notices = true; } catch (e) { warnings.push(`Match reminders: ${e instanceof Error ? e.message : String(e)}`); }
  // The Olympics standings post, 4:20 PM Eastern on match days (src/standings.ts).
  try { if (queueStandings(now, onSheet, readFrozen(), everyone, secret)) notices = true; } catch (e) { warnings.push(`Olympics standings post: ${e instanceof Error ? e.message : String(e)}`); }
  // Commissioner only: each player's roll and nudge on every map of every finished match, on a hidden Command Center tab.
  const fin = sched.map((o) => [o, frozen.get(o.id) ?? played.find((m) => m.k === o.id && done.includes(m.k))] as const)
    .filter((x): x is readonly [typeof x[0], NonNullable<typeof x[1]>] => !!x[1]).map(([o, m]) => [o, m] as [typeof o, typeof m]);
  try { await recordRolls(sheet, fin, league, secret); } catch (e) { warnings.push(`Rolls tab: ${e instanceof Error ? e.message : String(e)}`); }
  // Commissioner only: every player's R in each official match from the Olympics on (current names).
  try { await recordLedger(sheet, fin.map(([o, m]) => [o, renamed([m], packRows, [])[0]!])); } catch (e) { warnings.push(`Ledger tab: ${e instanceof Error ? e.message : String(e)}`); }
  // Level-ups come after the locks and results above, so a match in progress keeps the numbers it started with.
  try { if (await runLevelUps(sheet, teams, settings, secret, now, warnings)) notices = true; } catch (e) { warnings.push(`Level Ups tab: ${e instanceof Error ? e.message : String(e)}`); }
  // Meta shuffles (Meta Shuffles tab) come after the locks too: a match that has locked keeps the comps it started with.
  try { if (await runShuffles(sheet, now, warnings)) notices = true; } catch (e) { warnings.push(`Meta Shuffles tab: ${e instanceof Error ? e.message : String(e)}`); }
  try { await checkEquipment(sheet); } catch (e) { warnings.push(`Equipment tab: ${e instanceof Error ? e.message : String(e)}`); }
  try { await checkNations(sheet, league, teams, renameMap(names, packRows)); } catch (e) { warnings.push(`National Teams tab: ${e instanceof Error ? e.message : String(e)}`); }
  // Exhibition ratings: count every exhibition that finished since the last run. The job runs at least every 6 hours,
  // so look back 8 hours.
  // Exhibitions count toward stats only while Settings "Exhibition stats" is On (Peridot 12/17: off, no stats kept).
  const exhR = readExh(), added = exhStats(settings) ? addExhibitions(exhR, exhibitionMatches(league, secret, now, teams, settings, firstOfficial, 8, 0), now) : 0;
  if (added) writeExh(exhR);
  // Match history: keep every finished exhibition forever (only locked hours: those are the ones actually shown).
  const kept = keepExhibitions([...locks.hours.values()].flat(), now);
  const pruned = pruneLocks(locks, new Set([...frozen.keys(), ...done]), now);
  const live = !/^off$/i.test(settings["exhibitions"] ?? "On") || sched.some((o) => o.start <= now + LIVE_AHEAD * HOUR && o.start >= now - LIVE_BACK * HOUR - 4 * HOUR);
  return { changed: newNames || notices || done.length > 0 || added > 0 || kept > 0 || locked > 0 || pruned > 0, live, frozen: done, warnings };
}

async function main(): Promise<void> {
  const key = parseServiceAccountKey(process.env.GOOGLE_SERVICE_ACCOUNT_JSON ?? "");
  const sheet = new GoogleSheetsApi(sheetIdFrom(process.env.COMMAND_CENTER_SHEET_ID ?? ""), key);
  const r = await runJob(sheet, secretFrom(key.private_key));
  for (const w of r.warnings) console.log(`::warning::${w}`);
  console.log(r.frozen.length ? `Finished: ${r.frozen.join(", ")}` : "No official match finished since the last run");
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `changed=${r.changed}\nlive=${r.live}\n`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((e: unknown) => { console.error(`::error::${e instanceof Error ? e.message : String(e)}`); process.exit(1); });
}
