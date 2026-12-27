// The live page's data: matches laid out on the clock, map by map and round by round, so the page can show a match as it
// "happens". The page shows a round only once its time has come.
//
// THIS DATA IS PUBLISHED AHEAD OF TIME (scrambled with a shift cipher that only stops casual reading, as on IDAHO). It holds
// names, agents, maps, round results and each player's rolled map rating (as the ODL Live sheet shows): each player's Current Stat on the agent they play
// (commissioner 2026-12-14), never Valley or Peak.
import type { MatchResult } from "./engine/match.js";
import type { Clock } from "./engine/types.js";

export const LIVE_SHIFT = 23; // the page (site/live.js) has the same number
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

export function scramble(data: unknown): string {
  const b64 = Buffer.from(JSON.stringify(data), "utf8").toString("base64");
  return [...b64].map((ch) => { const k = ALPHABET.indexOf(ch); return k < 0 ? ch : ALPHABET[(k + LIVE_SHIFT) % 64]!; }).join("");
}
export function unscramble(text: string): unknown {
  const b64 = [...text.trim()].map((ch) => { const k = ALPHABET.indexOf(ch); return k < 0 ? ch : ALPHABET[(k - LIVE_SHIFT + 64) % 64]!; }).join("");
  return JSON.parse(Buffer.from(b64, "base64").toString("utf8"));
}

export interface LiveMap {
  n: number; map: string;
  /** Who picked the map: 1 or 2, 0 = the decider. */
  pk: 0 | 1 | 2;
  /** Each team's comp name and line-up: [player, agent, proficiency (Current Stat on that agent)]. */
  c1: string; c2: string; l1: [string, string, number | null][]; l2: [string, string, number | null][];
  s: number; e: number; w: 1 | 2; sc: [number, number];
  /** Each player's map rating (rolled strength, 1 decimal), same order as l1 / l2. The page shows it once the map ends. */
  p1: number[]; p2: number[];
  /** Rounds: [end ms, winner 1/2, attacking side 1/2]. */
  r: [number, number, number][];
}
export interface LiveMatch {
  k: string; label: string; comp: string; stage: string;
  /** 1 = between national teams: kept apart from club matches in Stats. */
  nat?: 1;
  t1: { id: string; n: string }; t2: { id: string; n: string };
  /** The side that counts as the higher seed (src/elo.ts): its colour tints the card. Set when the site is built. */
  hi?: 1 | 2;
  s: number; e: number; bo: number; w: 1 | 2; wins: [number, number];
  /** The veto: [team 0/1/2, "ban" | "pick" | "decider", map]; shown from s until vt. */
  veto: [number, string, string][]; vt: number;
  m: LiveMap[];
  /** Line-ups for every picked map and the decider, in veto order, played or not: [map, comp1, comp2, l1, l2]. */
  lu: [string, string, string, Lineup, Lineup][];
}
type Lineup = [string, string, number | null][];

/** A copy without proficiency (Current Stat) in the line-ups: proficiency is shown only to someone who has scouted the
 *  player (🪪), so it is left out of public files unless "Scouting for everyone" is on, and never frozen into history. */
export function hideStats(m: LiveMatch): LiveMatch {
  const strip = (l: Lineup): Lineup => l.map(([p, a]) => [p, a, null]);
  return { ...m, m: m.m.map((x) => ({ ...x, l1: strip(x.l1), l2: strip(x.l2) })), lu: m.lu.map(([map, c1, c2, l1, l2]) => [map, c1, c2, strip(l1), strip(l2)]) };
}

/** Lays one played match out on the clock from `start` (ms since 1970). */
export function liveMatch(key: string, m: MatchResult, ids: [string, string], start: number, clock: Clock, info: { label?: string; comp?: string; stage?: string; nat?: 1 } = {}): LiveMatch {
  const ms = (sec: number) => start + Math.round(sec * 1000);
  let t = clock.vetoSec;
  const maps: LiveMap[] = m.maps.map((x, i) => {
    if (i > 0) t += clock.breakSec;
    const s = t, r: LiveMap["r"] = [];
    for (const rd of x.rounds) { t += clock.roundSec; r.push([ms(t), rd.w, rd.atk]); }
    return {
      n: x.n, map: x.map, pk: x.pickedBy, c1: x.plan1.comp, c2: x.plan2.comp,
      l1: x.plan1.picks.map((p) => [p.player, p.agent, p.stat] as [string, string, number]), l2: x.plan2.picks.map((p) => [p.player, p.agent, p.stat] as [string, string, number]),
      s: ms(s), e: ms(t), w: x.winner, sc: x.score, r,
      p1: x.str1.map((v) => Math.round(v * 10) / 10), p2: x.str2.map((v) => Math.round(v * 10) / 10),
    };
  });
  const lineup = (p: MatchResult["maps"][number]["plan1"]): Lineup => p.picks.map((q) => [q.player, q.agent, q.stat ?? 0] as [string, string, number]);
  const lu: LiveMatch["lu"] = (m.lineups ?? m.maps.map((x) => ({ map: x.map, plan1: x.plan1, plan2: x.plan2 })))
    .map((x) => [x.map, x.plan1.comp, x.plan2.comp, lineup(x.plan1), lineup(x.plan2)]);
  return {
    k: key, lu, label: info.label ?? "", comp: info.comp ?? "", stage: info.stage ?? "", ...(info.nat ? { nat: 1 as const } : {}),
    t1: { id: ids[0], n: m.team1 }, t2: { id: ids[1], n: m.team2 }, s: start, e: ms(t), bo: m.bestOf, w: m.winner, wins: m.wins,
    veto: m.veto.map((v) => [v.team, v.action, v.map]), vt: ms(clock.vetoSec), m: maps,
  };
}

