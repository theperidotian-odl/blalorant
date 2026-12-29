// Player ratings history: every player's R rating (shown on Live once a map ends), summed by map
// and agent. Official matches come from their frozen results; exhibitions aren't frozen, so the match job adds each one
// to data/ratings-exh.json as it finishes (upTo = the end time of the last one counted, so none is counted twice).
// The build merges both into ratings.json for the Stats page. Ratings are public; proficiency is not in here.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { LiveMap, LiveMatch } from "./live.js";
import { readMetas } from "./metas.js";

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

/** R rating (Peridot 12/23: a close map must have close ratings, as in real Valorant). The rounds set each team's average,
 *  0.5 + its share of the rounds played (13-11 gives 1.04 and 0.96, 13-3 gives 1.31 and 0.69), and each player's map
 *  rating against their own team's average splits it. The ten always average 1.00. site/live.js rrOf is the same sum. */
export function rRatings(x: Pick<LiveMap, "p1" | "p2" | "sc">): [number[], number[]] {
  const rounds = x.sc[0] + x.sc[1];
  const side = (xs: number[], won: number) => {
    const ok = xs.filter((v) => typeof v === "number" && Number.isFinite(v));
    const avg = ok.length ? ok.reduce((a, b) => a + b, 0) / ok.length : 0, team = 0.5 + (rounds ? won / rounds : 0.5);
    return xs.map((v) => (avg > 0 ? v / avg : 1) * team);
  };
  return [side(x.p1 ?? [], x.sc[0]), side(x.p2 ?? [], x.sc[1])];
}

export function addMatch(p: RatingSums, m: LiveMatch): void {
  for (const x of m.m) {
    const [r1, r2] = rRatings(x);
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
export function seasonOf(m: Pick<LiveMatch, "comp" | "nat">): string {
  const c = (m.comp ?? "").trim();
  if (m.nat) return `${c || "Matches"} (national teams)`; // never mixed with club results (Peridot 12/25)
  if (!c) return SEASONS[0]![0];
  return SEASONS.find(([, rs]) => rs.some((r) => r.test(c)))?.[0] ?? c;
}

/** Metas (Peridot 12/28): each a name and when it started (ms). A match belongs to the latest meta that started at or before
 *  its start. Meta #01 is everything before the first meta shuffle; later metas come from data/metas.json (src/shuffle.ts). */
export const METAS: [string, number][] = [["Meta #01", 0], ...readMetas()];
export function metaOf(m: Pick<LiveMatch, "s">): string {
  let name = METAS[0]![0];
  for (const [n, from] of METAS) if ((m.s ?? 0) >= from) name = n;
  return name;
}

/** ratings.json: official (frozen) plus exhibitions, with each player's current team; also split by season. National team
 *  matches are only in their own seasons, where each player's team is their national team. */
export function ratingsFile(official: LiveMatch[], exh: ExhRatings, teamOf: (player: string) => string, nationOf: (player: string) => string = () => "") {
  const p: RatingSums = JSON.parse(JSON.stringify(exh.p));
  official.filter((m) => !m.nat).forEach((m) => addMatch(p, m));
  const national = new Set(official.filter((m) => m.nat).map(seasonOf));
  const list = (x: RatingSums, of = teamOf) => Object.keys(x).sort().map((n) => ({ n, t: of(n), r: x[n]! }));
  const bySeason: Record<string, RatingSums> = {}, byComp: Record<string, RatingSums> = {};
  const byMeta: Record<string, RatingSums> = {}; // "meta|season|competition", for the Meta filter on Players
  official.forEach((m) => {
    addMatch((bySeason[seasonOf(m)] ??= {}), m); addMatch((byComp[`${seasonOf(m)}|${m.comp || "Other matches"}`] ??= {}), m);
    addMatch((byMeta[`${metaOf(m)}|${seasonOf(m)}|${m.comp || "Other matches"}`] ??= {}), m);
  });
  const out = (x: Record<string, RatingSums>) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, list(v, national.has(k.split("|")[0]!) ? nationOf : teamOf)]));
  const outMeta = Object.fromEntries(Object.entries(byMeta).map(([k, v]) => [k, list(v, national.has(k.split("|")[1]!) ? nationOf : teamOf)]));
  return { players: list(p), seasons: out(bySeason), comps: out(byComp), metas: METAS.map(([n]) => n), byMeta: outMeta };
}
