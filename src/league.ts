// Official matches (the Schedule tab) and the hourly exhibitions, played by the engine and laid out on the clock.
//
// Every result comes from a seed made from the service account's private key and the match's ID, so it is the same on every
// rebuild but cannot be worked out from the repository. Once an official match has finished, the job freezes it in
// data/results/<id>.json, so later changes to the Players tab (level-ups, new players) never rewrite history.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { easternToMs, parseWhen } from "./calendar.js";
import { playMatch, rosterOf } from "./engine/match.js";
import type { Clock, League } from "./engine/types.js";
import { hideStats, liveMatch, type LiveMatch } from "./live.js";
import { makeRng } from "./rng.js";
import type { SheetsApi } from "./sheet/api.js";
import type { BrandTeam } from "./teams.js";
import { locksFor } from "./locks.js";

export const RESULTS_DIR = "data/results";
const HOUR = 3600_000;

export interface Official { id: string; start: number; comp: string; stage: string; t1: BrandTeam; t2: BrandTeam; bo: number }

/** Schedule tab: Date, Time (ET), Competition, Stage, Team 1, Team 2, Best of, Match ID. Teams by name or code. */
export function parseSchedule(rows: string[][], teams: BrandTeam[]): { matches: Official[]; warnings: string[] } {
  const find = (x: string) => teams.find((t) => t.name.toLowerCase() === x.toLowerCase() || t.id.toLowerCase() === x.toLowerCase());
  const matches: Official[] = [], warnings: string[] = [], seen = new Set<string>();
  rows.slice(1).forEach((r, i) => {
    const [date = "", time = "", comp = "", stage = "", a = "", b = "", bo = "", given = ""] = r.map((x) => (x ?? "").trim());
    if (!date && !a && !b) return;
    const row = i + 2;
    const when = parseWhen(`${date} ${time}`.trim());
    if (!when) { warnings.push(`Schedule row ${row}: "${date} ${time}" is not a date and time; the match was left out.`); return; }
    const t1 = find(a), t2 = find(b);
    if (!t1 || !t2) { warnings.push(`Schedule row ${row}: team "${t1 ? b : a}" is not on the Teams tab; the match was left out.`); return; }
    const n = Number(bo || 3);
    if (![1, 3, 5].includes(n)) { warnings.push(`Schedule row ${row}: Best of must be 1, 3 or 5 (is "${bo}"); the match was left out.`); return; }
    const start = easternToMs(...when);
    const id = (given || `${date.replace(/\D/g, "")}-${t1.id}-${t2.id}`).replace(/[^A-Za-z0-9_-]/g, "");
    if (seen.has(id)) { warnings.push(`Schedule row ${row}: the match ID ${id} is used twice; the second was left out.`); return; }
    seen.add(id);
    matches.push({ id, start, comp, stage, t1, t2, bo: n });
  });
  matches.sort((x, y) => x.start - y.start);
  return { matches, warnings };
}

export async function scheduleFromSheet(sheet: SheetsApi, teams: BrandTeam[]) {
  return parseSchedule(await sheet.getValues("Schedule!A1:H1000").catch(() => [] as string[][]), teams);
}

export function playOfficial(o: Official, league: League, secret: string, clock: Clock): LiveMatch {
  const m = playMatch(o.t1.name, o.t2.name, league, makeRng(`${secret}|match|${o.id}`), o.bo);
  return liveMatch(o.id, m, [o.t1.id, o.t2.id], o.start, clock, { comp: o.comp, stage: o.stage, ...(o.t1.national || o.t2.national ? { nat: 1 as const } : {}) });
}

export function readFrozen(dir = RESULTS_DIR): Map<string, LiveMatch> {
  const out = new Map<string, LiveMatch>();
  if (!existsSync(dir)) return out;
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".json"))) {
    const m = JSON.parse(readFileSync(join(dir, f), "utf8")) as LiveMatch;
    out.set(m.k, m);
  }
  return out;
}

export function freeze(m: LiveMatch, dir = RESULTS_DIR): void {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${m.k}.json`), JSON.stringify(hideStats(m)) + "\n");
}

/** Every official match that has started by `until`: the frozen copy if there is one, otherwise played now. A match whose
 * teams can't field five is skipped with a warning. */
export function officialMatches(sched: Official[], league: League, secret: string, clock: Clock, frozen: Map<string, LiveMatch>, until: number, warn: (s: string) => void): LiveMatch[] {
  const out: LiveMatch[] = [];
  for (const o of sched) {
    if (o.start > until) continue;
    // Frozen (finished) first, then the copy locked when it started (so sheet edits can't change a match in progress).
    const f = frozen.get(o.id) ?? locksFor(secret).official.get(o.id);
    if (f) { out.push(f); continue; }
    try { out.push(playOfficial(o, league, secret, clock)); } catch (e) { warn(`${o.id}: ${e instanceof Error ? e.message : String(e)}`); }
  }
  return out;
}

/** Teams that can play an exhibition: five players on the Players tab. */
export function exhibitionField(teams: BrandTeam[], league: League): BrandTeam[] {
  return teams.filter((t) => rosterOf(t.name, league).length >= 5);
}

/** One hour's exhibitions: `perHour` pairings drawn at random (seeded by the hour); nobody plays twice an hour. */
/** Settings "Every-hour teams" (team codes, comma-separated) play in every hour's exhibitions against a random opponent,
 *  from FEATURED_FROM on (earlier hours keep their old draw, so finished exhibitions and their ratings don't change). */
export const FEATURED_FROM = Date.UTC(2026, 11, 15, 15); // 2026-12-15 10:00 ET
/** Commissioner 2026-12-17: from HUMANS_FROM until the Saturnalia Showdown (exhibitions also stop at the first official
 *  match), every team with a human manager plays every hour, with no cap per hour. NPC-managed teams (Manager "NPC") only
 *  fill in as opponents, never every hour, and two NPC teams never play each other. Nobody plays twice an hour. */
export const HUMANS_FROM = Date.UTC(2026, 11, 17, 19); // 2026-12-17 14:00 ET
export const HUMANS_UNTIL = Date.UTC(2026, 11, 22, 5); // 2026-12-22 00:00 ET
export const isNpc = (t: BrandTeam) => !t.manager || /^npc$/i.test(t.manager.trim());
export function humanHour(key: string, secret: string, field: BrandTeam[]): [BrandTeam, BrandTeam][] {
  const draw = makeRng(`${secret}|exhibition-humans|${key}`);
  const shuffle = <T>(xs: T[]) => { for (let i = xs.length - 1; i > 0; i--) { const j = Math.floor(draw() * (i + 1)); [xs[i], xs[j]] = [xs[j]!, xs[i]!]; } return xs; };
  const humans = shuffle(field.filter((t) => !isNpc(t))), npcs = shuffle(field.filter(isNpc));
  // How many humans face an NPC this hour: same parity as the number of humans (so the rest pair up), at most one per NPC,
  // chosen at random so the matchups vary from hour to hour.
  const ks: number[] = [];
  for (let k = humans.length % 2; k <= Math.min(npcs.length, humans.length); k += 2) ks.push(k);
  const k = ks.length ? ks[Math.floor(draw() * ks.length)]! : 0;
  const out: [BrandTeam, BrandTeam][] = [];
  for (let i = 0; i < k; i++) out.push(draw() < 0.5 ? [humans[i]!, npcs[i]!] : [npcs[i]!, humans[i]!]);
  for (let i = ks.length ? k : 0; i + 1 < humans.length; i += 2) out.push([humans[i]!, humans[i + 1]!]);
  return shuffle(out);
}
export function hourExhibitions(league: League, secret: string, s: number, field: BrandTeam[], perHour: number, clock: Clock, featured: string[] = []): LiveMatch[] {
  const key = new Date(s).toISOString().slice(0, 13), out: LiveMatch[] = [];
  if (s >= HUMANS_FROM && s < HUMANS_UNTIL) {
    return humanHour(key, secret, field).map(([a, b]) => {
      const m = playMatch(a.name, b.name, league, makeRng(`${secret}|exhibition|${key}|${a.id}|${b.id}`), 3);
      return liveMatch(`EXH-${key}-${a.id}-${b.id}`, m, [a.id, b.id], s, clock, { label: "Exhibition" });
    });
  }
  const draw = makeRng(`${secret}|exhibition-draw|${key}`), pool = field.slice();
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(draw() * (i + 1)); [pool[i], pool[j]] = [pool[j]!, pool[i]!]; }
  if (s >= FEATURED_FROM) {
    let k = 0;
    for (const id of featured) {
      const i = pool.findIndex((t) => t.id === id);
      if (i < 0 || 2 * k >= pool.length - 1) continue;
      const [t] = pool.splice(i, 1); pool.splice(2 * k++, 0, t!);
    }
    perHour = Math.max(perHour, k);
  }
  for (let i = 0; i + 1 < pool.length && out.length < perHour; i += 2) {
    const a = pool[i]!, b = pool[i + 1]!;
    const m = playMatch(a.name, b.name, league, makeRng(`${secret}|exhibition|${key}|${a.id}|${b.id}`), 3);
    out.push(liveMatch(`EXH-${key}-${a.id}-${b.id}`, m, [a.id, b.id], s, clock, { label: "Exhibition" }));
  }
  return out;
}

/** Exhibitions starting from `back` hours before `now` up to `ahead` hours after it, none from `end` on. */
export function exhibitions(league: League, secret: string, now: number, field: BrandTeam[], perHour: number, clock: Clock, end: number | null, back = 3, ahead = 24, featured: string[] = []): LiveMatch[] {
  if (field.length < 2 || perHour <= 0) return [];
  const first = Math.floor(now / HOUR) * HOUR - back * HOUR, out: LiveMatch[] = [];
  const locked = locksFor(secret).hours;
  for (let s = first; s <= now + ahead * HOUR; s += HOUR) {
    if (end !== null && s >= end) continue;
    // An hour locked when it started keeps its matches, whatever has changed on the sheet since.
    const l = locked.get(new Date(s).toISOString().slice(0, 13));
    out.push(...(l ?? hourExhibitions(league, secret, s, field, perHour, clock, featured)));
  }
  return out;
}
