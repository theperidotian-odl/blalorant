// Builds everything the website reads from the Command Center, into a site folder (the deploy copies site/ there first):
//   branding.json        teams: code, name, emoji, colours (Teams tab)
//   site.json            the site title and the manager web app address (Settings tab)
//   calendar.json        the sim calendar (Calendar tab)
//   players.json         each player's public card (level, XP, nationality, item); full reports only while 'Scouting for
//                        everyone' is On (testing)
//   rosters.json         each team's players: name, nationality, level, best three agents, and the comp the
//                        team would play on each map today (the engine's best comp and player-to-agent fit) with
//                        each player's Current Stat on that agent (commissioner 2026-12-14; Valley/Peak stay private)
//   data/live.dat        official matches from 3 hours ago to 24 hours ahead, plus the exhibitions (scrambled)
//   data/results.json    every finished official match
//   data/schedule.json   every match on the Schedule tab, plus the Saturnalia bracket matches whose teams are known
//   data/archive.json    past events with their starting rosters (src/archive.ts)
//   data/saturnalia.json the Saturnalia Showdown seeding tables and bracket (src/saturnalia.ts)
//   data/olympics.json   the Olympics group tables and knockout bracket (src/olympics.ts)
// Run: npm run build -- <site folder>   (needs GOOGLE_SERVICE_ACCOUNT_JSON and COMMAND_CENTER_SHEET_ID)
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { readArchive } from "./archive.js";
import { trophies } from "./trophies.js";
import { parseCalendar, parseWhen, easternToMs } from "./calendar.js";
import { clockFrom, loadLeague, loadSettings } from "./engine/data.js";
import { AGENTS, type League } from "./engine/types.js";
import { planFor, rosterOf } from "./engine/match.js";
import { exhibitionField, exhibitions, officialMatches, readFrozen, scheduleFromSheet } from "./league.js";
import { hideStats, scramble, type LiveMatch } from "./live.js";
import { higherSeed } from "./elo.js";
import { metaOf, ratingsFile, readExh, seasonOf } from "./ratings.js";
import { readNames, renameMap } from "./names.js";
import { HISTORY_FROM, historyFile, keptExhibitions, publishKept } from "./history.js";
import { exhibitionWinShare, hidesExhibition, publicShowdown, showdown, withBracket } from "./saturnalia.js";
import { olympics, withOlympics } from "./olympics.js";
import { GoogleSheetsApi, parseServiceAccountKey, sheetIdFrom, type SheetsApi } from "./sheet/api.js";
import { teamsFromSheet, type BrandTeam } from "./teams.js";
import { itemOf, teamTraits } from "./items.js";
import { contractsOn, readContracts, type PublicContract } from "./contracts.js";
import { withNations } from "./nationals.js";

const HOUR = 3600_000;
export const LIVE_BACK = 3, LIVE_AHEAD = 24;

/** The meta: every agent seen in the Comps tab, most-used first, with how many comps it is in (ties keep AGENTS order). */
export function metaAgents(league: League): [string, number][] {
  const n = new Map<string, number>();
  for (const c of league.comps) for (const a of c.agents) n.set(a, (n.get(a) ?? 0) + 1);
  return AGENTS.filter((a) => n.has(a)).map((a) => [a, n.get(a)!] as [string, number]).sort((a, b) => b[1] - a[1]);
}

/** showProf false (the default once "Scouting for everyone" is off): no proficiency at all, since it is shown only to
 *  someone who has scouted the player (🪪). */
export function rosters(teams: BrandTeam[], league: League, showProf = true) {
  return teams.map((t) => {
    const nation = league.nations?.find((n) => t.national && n.team.id === t.id), pool = nation?.pool;
    const roster = nation && !nation.shown ? [] : rosterOf(t.name, league);
    return {
    id: t.id,
    // Team traits from the players' item tags (public, Peridot 12/24); left out while items are switched off.
    ...(league.book ? { traits: teamTraits(roster, league.book) } : {}),
    // Comp per map: [map, comp name, [player, agent] x5]. Empty when the team has fewer than five players.
    comps: roster.length >= 5 ? league.maps.map((map) => {
      const plan = planFor(roster, map, league);
      return { map, comp: plan.comp, picks: plan.picks.map((x) => [x.player, x.agent, showProf ? x.stat : null] as [string, string, number | null]) };
    }) : [],
    // A national team: `players` are the five who play (empty while they would be an automatic five), `pool` is everyone of the nationality.
    ...(pool ? { pool } : {}),
    players: roster.map((p) => ({
      n: p.name, nat: p.nation, lvl: p.level,
      ...(showProf ? { best: AGENTS.filter((a) => (p.stats[a] ?? 0) > 0).sort((a, b) => (p.stats[b] ?? 0) - (p.stats[a] ?? 0)).slice(0, 3),
      // Proficiency (Current Stat) on the meta agents only, in metaAgents order. Off-meta agents stay private (manager view).
      prof: metaAgents(league).map(([a]) => p.stats[a] ?? 0) } : {}),
    })),
    };
  }).filter((t, i) => t.players.length || teams[i]!.manager || teams[i]!.national); // managed teams show even before they have players
}


/** Player Details tab: Player | XP | Equipped item | GR <agent> ... */
export function parseDetails(rows: string[][]): Map<string, { xp: number; item: string; growth: Record<string, number> }> {
  const out = new Map<string, { xp: number; item: string; growth: Record<string, number> }>();
  const head = (rows[0] ?? []).map((h) => h.trim().toLowerCase());
  const col = (n: string) => head.indexOf(n), cP = col("player"), cX = col("xp"), cI = head.findIndex((h) => h.startsWith("equipped"));
  const gr: [string, number][] = [];
  (rows[0] ?? []).forEach((h, i) => { const m = /^gr\s+(.+)$/i.exec(h.trim()); if (m) { const a = AGENTS.find((x) => x.toLowerCase() === m[1]!.trim().toLowerCase()); if (a) gr.push([a, i]); } });
  if (cP < 0) return out;
  for (const r of rows.slice(1)) {
    const n = (r[cP] ?? "").trim(); if (!n) continue;
    const growth: Record<string, number> = {};
    for (const [a, i] of gr) { const v = Number(r[i]); if (r[i] !== undefined && r[i] !== "" && Number.isFinite(v)) growth[a] = v; }
    out.set(n, { xp: cX >= 0 ? Number(r[cX]) || 0 : 0, item: cI >= 0 ? (r[cI] ?? "").trim() : "", growth });
  }
  return out;
}

/** Original (pack-roll) names, Peridot 12/19: a pulled player keeps the random ID they were rolled with (e.g. RIZEO-05)
 *  even after a manager renames them. From the Pack Log's Discord text: the n-th "**NAME** · ... Nation" line of a pack is
 *  the n-th row of that pack on Pack Players (checked by nationality). An "Original name" column on Pack Players wins. */
/** Matches saved before Peridot renamed a pack player keep the old pack-roll name (e.g. LDYOT-04) in their line-ups.
 *  Show them under the player's current name everywhere (ratings, recaps, stats), without touching the saved files. */
export function renamed(ms: LiveMatch[], packs: string[][], log: string[][]): LiveMatch[] {
  const now = new Set(packs.slice(1).map((r) => (r[0] ?? "").trim()).filter(Boolean)), map = new Map<string, string>();
  for (const [cur, orig] of originalNames(packs, log)) if (orig !== cur && !now.has(orig)) map.set(orig, cur);
  for (const [o, cur] of renameMap(readNames(), packs)) map.set(o, cur);
  if (!map.size) return ms;
  const walk = (x: unknown): unknown => typeof x === "string" ? map.get(x) ?? x : Array.isArray(x) ? x.map(walk)
    : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, walk(v)])) : x;
  return ms.map((m) => walk(m) as LiveMatch);
}

export function originalNames(packs: string[][], log: string[][]): Map<string, string> {
  const out = new Map<string, string>(), head = (packs[0] ?? []).map((h) => h.trim().toLowerCase());
  const cP = head.indexOf("player"), cK = head.indexOf("pack"), cN = head.indexOf("nationality"), cO = head.indexOf("original name");
  if (cP < 0) return out;
  const lh = (log[0] ?? []).map((h) => h.trim().toLowerCase()), lK = lh.indexOf("pack"), lT = lh.findIndex((h) => h.startsWith("discord"));
  const rolled = new Map<string, [string, string][]>();
  if (lK >= 0 && lT >= 0) for (const r of log.slice(1)) {
    const lines = (r[lT] ?? "").split("\n").map((l) => /^\*\*(.+?)\*\*\s*·\s*(.+?)\s*·/.exec(l.trim())).filter((m): m is RegExpExecArray => !!m);
    rolled.set((r[lK] ?? "").trim(), lines.map((m) => [m[1]!.trim(), m[2]!.replace(/^[\u{1F1E6}-\u{1F1FF}]{2}\s*/u, "").trim()]));
  }
  const seen = new Map<string, number>();
  for (const r of packs.slice(1)) {
    const n = (r[cP] ?? "").trim(); if (!n) continue;
    const own = cO >= 0 ? (r[cO] ?? "").trim() : "";
    const k = cK >= 0 ? (r[cK] ?? "").trim() : "", i = seen.get(k) ?? 0; seen.set(k, i + 1);
    const x = rolled.get(k)?.[i];
    const orig = own || (x && (cN < 0 || x[1].toLowerCase() === (r[cN] ?? "").trim().toLowerCase()) ? x[0] : "");
    if (orig) out.set(n, orig);
  }
  return out;
}

/** players.json: every player's public card (team, nationality, level, XP, equipped item), plus, when scouting is on for
 *  everyone (testing), the full report: Current Stat and growth rate on every agent. Never Valley or Peak. Later the
 *  full report goes only to managers with scouting information, through the manager web app. */
export function playerReports(teams: BrandTeam[], league: League, details: string[][], scoutAll: boolean, packs: string[][] = [], log: string[][] = [], contracts: Map<string, PublicContract> | null = null) {
  const orig = originalNames(packs, log);
  const byName = new Map(teams.map((t) => [t.name, t.id] as [string, string])), d = parseDetails(details);
  // nt: the player's national team; nf: they are in its five.
  const nation = new Map<string, Record<string, unknown>>();
  for (const x of league.nations ?? []) for (const p of x.pool) nation.set(p, { nt: x.team.id, ...(x.shown && x.five.includes(p) ? { nf: 1 } : {}) });
  for (const [n, x] of parseDetails(packs)) if (!d.has(n)) d.set(n, x);
  return {
    scouting: scoutAll ? "all" : "none",
    ...(contracts ? { contracts: 1 } : {}), // contracts have started: the site shows them
    meta: metaAgents(league).map(([a]) => a),
    players: league.players.map((p) => {
      const x = d.get(p.name);
      const card: Record<string, unknown> = { n: p.name, t: byName.get(p.team) ?? "", ...(isFreeAgent(p.team) ? { fa: 1 } : {}), nat: p.nation, ...nation.get(p.name), lvl: p.level, xp: x?.xp ?? p.level * 100, item: x?.item ?? "", ...(itemOf(x?.item, league.book) ? { tags: itemOf(x?.item, league.book)!.tags } : {}), ...(orig.has(p.name) ? { orig: orig.get(p.name) } : {}), ...(contracts?.has(p.name) ? { ct: contracts.get(p.name) } : {}) };
      if (scoutAll) { card["prof"] = AGENTS.map((a) => p.stats[a] ?? 0); card["gr"] = AGENTS.map((a) => growthWith(x?.growth[a], itemOf(x?.item, league.book)?.growth[a])); }
      return card;
    }),
    agents: scoutAll ? [...AGENTS] : [],
  };
}

const growthWith = (g: number | undefined, extra = 0) => (g === undefined ? null : Math.max(0, g + extra));

export const isFreeAgent = (team: string) => /^free\s*agents?$/i.test(team.trim());

/** Free agents (pulled from packs, on no team yet): public card only. */
export function freeAgents(league: League) {
  return league.players.filter((p) => isFreeAgent(p.team)).map((p) => ({ n: p.name, nat: p.nation, lvl: p.level }));
}

/** The exhibitions on the live page (or, with a longer `back`, the ones the match job counts for ratings). */
export function exhibitionMatches(league: League, secret: string, now: number, teams: BrandTeam[], settings: Record<string, string>, firstOfficial: number | null, back = LIVE_BACK, ahead = LIVE_AHEAD): LiveMatch[] {
  if (/^off$/i.test(settings["exhibitions"] ?? "On")) return [];
  const ends = [exhibitionsEnd(settings), firstOfficial].filter((x): x is number => x !== null);
  return exhibitions(league, secret, now, exhibitionField(teams, league), Number(settings["exhibitions per hour"] || 2), clockFrom(settings), ends.length ? Math.min(...ends) : null, back, ahead,
    (settings["every-hour teams"] ?? "").split(/[,\s]+/).map((x) => x.trim().toUpperCase()).filter(Boolean));
}

/** Settings "Exhibition stats": On counts exhibitions in the Stats page's ratings; anything else (the default) keeps none. */
export function exhStats(settings: Record<string, string>): boolean { return /^on$/i.test((settings["exhibition stats"] ?? "").trim()); }
export function exhibitionsEnd(settings: Record<string, string>): number | null {
  const w = parseWhen(settings["exhibitions end"] ?? "");
  return w ? easternToMs(...w) : null;
}

export async function build(sheet: SheetsApi, secret: string, out: string, now = Date.now()): Promise<string[]> {
  const warnings: string[] = [], warn = (s: string) => warnings.push(s);
  const [{ teams, warnings: tw }, league, settings, cal] = await Promise.all([
    teamsFromSheet(sheet), loadLeague(sheet), loadSettings(sheet), sheet.getValues("Calendar!A1:Z3000").catch(() => [] as string[][]),
  ]);
  const [details, packs, packLog] = await Promise.all([
    sheet.getValues("'Player Details'!A1:AK2000").catch(() => [] as string[][]), sheet.getValues("'Pack Players'!A1:CZ3000").catch(() => [] as string[][]),
    sheet.getValues("'Pack Log'!A1:F3000").catch(() => [] as string[][]),
  ]);
  tw.forEach(warn);
  const clock = clockFrom(settings);
  const everyone = withNations(teams, league, warn); // clubs and national teams
  const { matches: onSheet, warnings: sw } = await scheduleFromSheet(sheet, everyone);
  sw.forEach(warn);
  const frozen = readFrozen(), exhWins = exhibitionWinShare(keptExhibitions()), sched = withOlympics(withBracket(onSheet, frozen, teams, secret, exhWins), frozen, everyone, secret);
  let c: ReturnType<typeof parseCalendar> = { rows: [], warnings: [] };
  try { c = cal.length ? parseCalendar(cal) : c; } catch (e) { warn(`Calendar tab: ${e instanceof Error ? e.message : String(e)}`); }
  c.warnings.forEach(warn);

  const official = renamed(officialMatches(sched, league, secret, clock, frozen, now + LIVE_AHEAD * HOUR, warn), packs, packLog);
  const firstOfficial = sched.length ? sched[0]!.start : null;
  const exh = exhibitionMatches(league, secret, now, teams, settings, firstOfficial);
  const live = [...official.filter((m) => m.e >= now - LIVE_BACK * HOUR), ...exh].sort((a, b) => a.s - b.s);
  const finished = official.filter((m) => m.e <= now);
  const sd = showdown(onSheet, frozen, secret, exhWins), hidden = hidesExhibition(sd, now);
  // hi: the side that counts as the higher seed (bracket seed, else Elo); its colour tints the card (src/elo.ts).
  const hiOf = higherSeed(finished, sd);
  const scoutAll = /^on$/i.test(settings["scouting for everyone"] ?? ""), pub = (m: LiveMatch): LiveMatch => ({ ...(scoutAll ? m : hideStats(m)), hi: hiOf(m) });

  mkdirSync(join(out, "data"), { recursive: true });
  const put = (f: string, data: unknown) => writeFileSync(join(out, f), JSON.stringify(data) + "\n");
  if (teams.length) put("branding.json", { teams: everyone });
  // Settings "List exhibitions until" (a date/time, ET): until then the Schedule page lists exhibitions too, upcoming
  // (from the live data) and finished in the last 24 hours (data/recent-exh.dat, finished ones only, so nothing early).
  const lw = parseWhen(settings["list exhibitions until"] ?? ""), listExh = lw ? easternToMs(...lw) : null;
  put("site.json", { title: settings["site title"] || "Blalorant", managerUrl: /^https:\/\/script\.google\.com\//.test(settings["manager app url"] ?? "") ? settings["manager app url"] : "", ...(listExh && now < listExh ? { listExh } : {}) });
  if (listExh && now < listExh) {
    const past = exhibitionMatches(league, secret, now, teams, settings, firstOfficial, 24, 0).filter((m) => m.e <= now);
    writeFileSync(join(out, "data/recent-exh.dat"), scramble({ v: 1, built: now, matches: past.map(pub) }) + "\n");
  }
  put("calendar.json", { rows: c.rows });
  put("players.json", playerReports(teams, league, details, scoutAll, packs, packLog, contractsOn(settings) ? readContracts(packs, settings) : null));
  // Meta page: every comp on every map (public, as on the Comps tab).
  put("meta.json", { maps: league.maps, comps: league.comps.map((c) => ({ map: c.map, name: c.name, agents: c.agents })), agents: metaAgents(league).map(([a]) => a) });
  put("rosters.json", { meta: metaAgents(league), comps: league.comps.length, teams: rosters(teams, league, scoutAll), ...(league.nations ? { nations: rosters(everyone.filter((t) => t.national && league.nations!.some((n) => n.listed && n.team.id === t.id)), league, scoutAll) } : {}), freeAgents: freeAgents(league) });
  writeFileSync(join(out, "data/live.dat"), scramble({ v: 1, built: now, matches: live.map(pub) }) + "\n");
  put("data/results.json", { built: now, matches: finished.map((m) => ({ ...pub(m), season: seasonOf(m), meta: metaOf(m) })) });
  // Match history: every finished official match and every kept exhibition (plus any finished since the job last ran).
  const allKept = keptExhibitions(), keptK = new Set(allKept.map((m) => m.k)), kept = allKept.filter((m) => !hidden(m));
  const recent = exh.filter((m) => m.e <= now && !keptK.has(m.k) && m.s >= HISTORY_FROM && !hidden(m)).map(hideStats);
  put("data/history.json", { built: now, ...historyFile(finished, [...kept, ...recent]) });
  publishKept(out, kept);
  if (recent.length) put("data/exh/recent.json", { matches: recent });
  const teamOf = new Map(league.players.map((p) => [p.name, teams.find((t) => t.name === p.team)?.id ?? ""] as [string, string]));
  const nationOf = new Map((league.nations ?? []).flatMap((n) => n.pool.map((p) => [p, n.team.id] as [string, string])));
  put("data/ratings.json", { built: now, ...ratingsFile(finished, exhStats(settings) ? readExh() : { upTo: 0, p: {} }, (n) => teamOf.get(n) ?? "", (n) => nationOf.get(n) ?? "") });
  put("data/schedule.json", { built: now, matches: sched.map((o) => ({ k: o.id, s: o.start, comp: o.comp, stage: o.stage, t1: o.t1.id, t2: o.t2.id, bo: o.bo })) });
  // OFF//SEASON page: the seeding tables and the bracket, from finished matches only.
  put("data/saturnalia.json", { built: now, ...publicShowdown(sd) });
  // The Olympics group tables and knockout bracket (src/olympics.ts), from finished matches only.
  put("data/olympics.json", { built: now, ...(olympics(onSheet, frozen, secret) ?? {}) });
  // Archive page: past events, frozen in data/archive.
  const archive = readArchive(renameMap(readNames(), packs));
  put("data/archive.json", { events: archive });
  // Trophies on Rosters, My Team and the player report: event wins, from the Archive.
  put("data/trophies.json", trophies(archive));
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
