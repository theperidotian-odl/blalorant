// Which team of a match counts as the higher seed (commissioner 2026-12-27): live and recap cards are tinted with its colour.
//  - A bracket match with seeds (the Saturnalia Showdown's): its higher seed, who is always Team 1 there.
//  - Anything else: the team with the higher Elo rating going into the match. Elo starts at 1500 and moves by K = 32 after
//    each finished official match (exhibitions don't count). A tie goes to Team 1.
import type { LiveMatch } from "./live.js";
import type { Showdown } from "./saturnalia.js";

export const ELO_START = 1500;
export const ELO_K = 32;

/** Ratings after each finished official match, oldest first: [end ms, ratings after it]. */
export function eloTimeline(finished: LiveMatch[]): { at: number; elo: Map<string, number> }[] {
  const elo = new Map<string, number>(), out: { at: number; elo: Map<string, number> }[] = [];
  for (const m of [...finished].sort((a, b) => a.e - b.e)) {
    const a = elo.get(m.t1.id) ?? ELO_START, b = elo.get(m.t2.id) ?? ELO_START;
    const ea = 1 / (1 + 10 ** ((b - a) / 400)), sa = m.w === 1 ? 1 : 0;
    elo.set(m.t1.id, a + ELO_K * (sa - ea));
    elo.set(m.t2.id, b + ELO_K * (1 - sa - (1 - ea)));
    out.push({ at: m.e, elo: new Map(elo) });
  }
  return out;
}

/** A function giving 1 or 2: the side whose colour tints the card. */
export function higherSeed(finished: LiveMatch[], sd: Showdown | null): (m: LiveMatch) => 1 | 2 {
  const line = eloTimeline(finished);
  const bracket = new Map<string, string>();
  sd?.rounds?.forEach((r) => r.matches.forEach((x) => { if (x.a.seed != null && x.b.seed != null && x.a.id) bracket.set(x.k, x.a.id); }));
  return (m) => {
    const top = bracket.get(m.k);
    if (top && (top === m.t1.id || top === m.t2.id)) return top === m.t1.id ? 1 : 2;
    let elo = new Map<string, number>();
    for (const p of line) { if (p.at > m.s) break; elo = p.elo; }
    return (elo.get(m.t2.id) ?? ELO_START) > (elo.get(m.t1.id) ?? ELO_START) ? 2 : 1;
  };
}
