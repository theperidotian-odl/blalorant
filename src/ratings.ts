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

export function addMatch(p: RatingSums, m: LiveMatch): void {
  for (const x of m.m) {
    const add = (l: [string, string, unknown][], r: number[]) => l.forEach(([n, a], i) => {
      const v = r[i]; if (typeof v !== "number" || !Number.isFinite(v)) return;
      const cell = (((p[n] ??= {})[x.map] ??= {})[a] ??= [0, 0]);
      cell[0] = Math.round((cell[0] + v) * 10) / 10; cell[1]++;
    });
    add(x.l1, x.p1); add(x.l2, x.p2);
  }
}

/** Adds every exhibition that finished after upTo and by now. Returns how many were added. */
export function addExhibitions(r: ExhRatings, matches: LiveMatch[], now: number): number {
  const done = matches.filter((m) => m.label === "Exhibition" && m.e <= now && m.e > r.upTo).sort((a, b) => a.e - b.e);
  for (const m of done) { addMatch(r.p, m); r.upTo = Math.max(r.upTo, m.e); }
  return done.length;
}

/** ratings.json: official (frozen) plus exhibitions, with each player's current team. */
export function ratingsFile(official: LiveMatch[], exh: ExhRatings, teamOf: (player: string) => string) {
  const p: RatingSums = JSON.parse(JSON.stringify(exh.p));
  official.forEach((m) => addMatch(p, m));
  return { players: Object.keys(p).sort().map((n) => ({ n, t: teamOf(n), r: p[n]! })) };
}
