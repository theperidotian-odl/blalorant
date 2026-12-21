// Player ratings history: every player's map rating (the rolled strength shown on Live once a map ends), summed by map
// and agent. Official matches come from their frozen results; exhibitions aren't frozen, so the match job adds each one
// to data/ratings-exh.json as it finishes (upTo = the end time of the last one counted, so none is counted twice).
// The build merges both into ratings.json for the Stats page. Ratings are public; proficiency is not in here.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { LiveMatch } from "./live.js";

/** player -> map -> agent -> [sum of ratings, maps] */
export type RatingSums = Record<string, Record<string, Record<string, [number, number]>>>;
export interface ExhRatings { upTo: number; p: RatingSums }

export const EXH_RATINGS = "data/ratings-exh.json";

export function readExh(path = EXH_RATINGS): ExhRatings {
  if (!existsSync(path)) return { upTo: 0, p: {} };
  return JSON.parse(readFileSync(path, "utf8")) as ExhRatings;
}

export function writeExh(r: ExhRatings, path = EXH_RATINGS): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(r) + "\n");
}

/** VLR-style R rating: a player's map rating / the average map rating of all ten players on that map (1 = average). */
export function rRatings(p1: number[], p2: number[]): [number[], number[]] {
  const all = [...p1, ...p2].filter((v) => typeof v === "number" && Number.isFinite(v));
  const avg = all.length ? all.reduce((a, b) => a + b, 0) / all.length : 0;
  const r = (xs: number[]) => xs.map((v) => (avg > 0 ? v / avg : 1));
  return [r(p1), r(p2)];
}

export function addMatch(p: RatingSums, m: LiveMatch): void {
  for (const x of m.m) {
    const [r1, r2] = rRatings(x.p1 ?? [], x.p2 ?? []);
    const add = (l: [string, string, unknown][], r: number[]) => l.forEach(([n, a], i) => {
      const v = r[i]; if (typeof v !== "number" || !Number.isFinite(v)) return;
      const cell = (((p[n] ??= {})[x.map] ??= {})[a] ??= [0, 0]);
      cell[0] = Math.round((cell[0] + v) * 1000) / 1000; cell[1]++;
    });
    add(x.l1, r1); add(x.l2, r2);
  }
}

/** Adds every exhibition that finished after upTo and by now. Returns how many were added. */
export function addExhibitions(r: ExhRatings, matches: LiveMatch[], now: number): number {
  const done = matches.filter((m) => m.label === "Exhibition" && m.e <= now && m.e > r.upTo).sort((a, b) => a.e - b.e);
  for (const m of done) { addMatch(r.p, m); r.upTo = Math.max(r.upTo, m.e); }
  return done.length;
}

/** Which season a match counts toward (Peridot 12/21): Season 0 holds the Saturnalia Showdown (its first competition);
 *  any other competition is its own season until it is listed here. Worked out from each frozen match, so it can change. */
const SEASONS: [string, RegExp[]][] = [["Season 0", [/saturnalia/i]]];
export function seasonOf(m: Pick<LiveMatch, "comp">): string {
  const c = (m.comp ?? "").trim();
  if (!c) return SEASONS[0]![0];
  return SEASONS.find(([, rs]) => rs.some((r) => r.test(c)))?.[0] ?? c;
}

/** ratings.json: official (frozen) plus exhibitions, with each player's current team; also split by season. */
export function ratingsFile(official: LiveMatch[], exh: ExhRatings, teamOf: (player: string) => string) {
  const p: RatingSums = JSON.parse(JSON.stringify(exh.p));
  official.forEach((m) => addMatch(p, m));
  const list = (x: RatingSums) => Object.keys(x).sort().map((n) => ({ n, t: teamOf(n), r: x[n]! }));
  const bySeason: Record<string, RatingSums> = {}, byComp: Record<string, RatingSums> = {};
  official.forEach((m) => { addMatch((bySeason[seasonOf(m)] ??= {}), m); addMatch((byComp[`${seasonOf(m)}|${m.comp || "Other matches"}`] ??= {}), m); });
  const out = (x: Record<string, RatingSums>) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, list(v)]));
  return { players: list(p), seasons: out(bySeason), comps: out(byComp) };
}
