// The Valorant match engine: map veto, each team's comp and agent picks, and every round of every map.
//
// How a map is decided (commissioner, 2026-12-14, after the ODL sheet's Match Calc):
// 1. Each team plays its best comp for the map: of the map's comps (Comps tab), the one where the best fit of its players to
//    the five agents has the highest total Current Stat.
// 2. Each player's map strength = their agent's Current Stat x a roll between their Valley and Peak, plus a small random
//    swing (-0.50 to +0.60, as Match Calc's RANDBETWEEN(-50,60)/100). A team's strength is the sum of its five.
// 3. Each round, team 1 wins with chance strength1 / (strength1 + strength2), kept between 30% and 70%.
// 4. First to 13 rounds. At 12-12 the map goes to overtime and is won by the first team two rounds ahead.
// No player stats (kills, ACS...) are made up: the game decides rounds only (commissioner, 2026-12-14).
import { randBetween, type Rng } from "../rng.js";
import type { Comp, League, Player } from "./types.js";

export interface Pick { player: string; agent: string; /** The player's Current Stat on that agent (their proficiency). */ stat: number }
export interface Plan { comp: string; score: number; picks: Pick[] }

/** All orderings of 0..n-1. */
function perms(n: number): number[][] {
  if (n <= 1) return [[0]];
  const out: number[][] = [];
  for (const p of perms(n - 1)) for (let i = 0; i <= p.length; i++) out.push([...p.slice(0, i), n - 1, ...p.slice(i)]);
  return out;
}
const P5 = perms(5);

export function combos<T>(xs: T[], k: number): T[][] {
  if (k === 0) return [[]];
  if (xs.length < k) return [];
  const [first, ...rest] = xs;
  return [...combos(rest, k - 1).map((c) => [first!, ...c]), ...combos(rest, k)];
}

/** The best fit of the team's players to one comp: the five players and agent order with the highest total stat. */
export function bestFit(players: Player[], comp: Comp): Plan {
  let best: Plan = { comp: comp.name, score: -Infinity, picks: [] };
  for (const five of combos(players, 5)) for (const p of P5) {
    let score = 0;
    for (let i = 0; i < 5; i++) score += five[p[i]!]!.stats[comp.agents[i]!] ?? 0;
    if (score > best.score) best = { comp: comp.name, score, picks: comp.agents.map((a, i) => ({ player: five[p[i]!]!.name, agent: a, stat: five[p[i]!]!.stats[a] ?? 0 })) };
  }
  return best;
}

/** The team's plan for a map: its best comp of the map's comps. Ties go to the comp listed first. */
export function planFor(players: Player[], map: string, league: League): Plan {
  const comps = league.comps.filter((c) => c.map === map);
  if (!comps.length) throw new Error(`The Comps tab has no comps for ${map}.`);
  if (players.length < 5) throw new Error(`A team needs five players (has ${players.length}).`);
  return comps.map((c) => bestFit(players, c)).reduce((a, b) => (b.score > a.score ? b : a));
}

/** A club's players, or the five a national team plays with. */
export function rosterOf(team: string, league: League): Player[] {
  const nation = league.nations?.find((n) => n.team.name === team);
  if (nation && !league.players.some((p) => p.team === team)) return league.players.filter((p) => nation.five.includes(p.name));
  return league.players.filter((p) => p.team === team);
}

export type VetoAction = "ban" | "pick" | "decider";
export interface VetoStep { team: 0 | 1 | 2; action: VetoAction; map: string }

/** The veto order for a best-of-N from a pool: two bans, the picks (alternating), then the rest banned, then the decider. */
export function vetoOrder(pool: number, bestOf: number): ("ban" | "pick")[] {
  const picks = bestOf - 1, bans = pool - bestOf;
  if (bans < 0) throw new Error(`A best of ${bestOf} needs at least ${bestOf} maps in the pool (has ${pool}).`);
  const first = Math.min(2, bans);
  return [...Array(first).fill("ban"), ...Array(picks).fill("pick"), ...Array(bans - first).fill("ban")];
}

/** The veto: each team bans the map it is weakest on (against this opponent) and picks the one it is strongest on. */
export function veto(edge: Record<string, number>, pool: string[], bestOf: number, rng: Rng): VetoStep[] {
  const left = pool.slice(), steps: VetoStep[] = [];
  vetoOrder(pool.length, bestOf).forEach((action, i) => {
    const team = (i % 2 === 0 ? 1 : 2) as 1 | 2;
    // Team 1's view of a map is edge[map]; team 2's is the opposite. A little noise so the same pairing isn't always identical.
    const view = left.map((m) => ({ m, v: (team === 1 ? 1 : -1) * (edge[m] ?? 0) + rng() * 2 }));
    view.sort((a, b) => (action === "pick" ? b.v - a.v : a.v - b.v));
    const m = view[0]!.m;
    left.splice(left.indexOf(m), 1);
    steps.push({ team, action, map: m });
  });
  steps.push({ team: 0, action: "decider", map: left[0]! });
  return steps;
}

/** One round: w = the winner (1/2), atk = the attacking side. */
export interface Round { w: 1 | 2; atk: 1 | 2 }
export interface MapResult {
  n: number; map: string; pickedBy: 0 | 1 | 2;
  plan1: Plan; plan2: Plan;
  /** Each player's rolled strength on this map (the order of plan1/plan2's picks): shown on the site once the map ends. */
  str1: number[]; str2: number[]; det1?: RollDetail[]; det2?: RollDetail[];
  rounds: Round[]; score: [number, number]; winner: 1 | 2;
}
export interface MatchResult {
  team1: string; team2: string; bestOf: number; veto: VetoStep[]; maps: MapResult[]; wins: [number, number]; winner: 1 | 2;
  /** Both teams' line-ups on every picked map and the decider, in veto order, played or not. (Older frozen results lack it.) */
  lineups?: { map: string; plan1: Plan; plan2: Plan }[];
}

/** What made a player's strength on a map: the Valley-Peak roll and the RANDBETWEEN(-50,60)/100 nudge (commissioner only). */
export interface RollDetail { roll: number; nudge: number }

/** Each player's strength on this map: stat x Valley-Peak roll + RANDBETWEEN(-50,60)/100. `det` (optional) receives
 *  each player's roll and nudge; it doesn't change the random draws. */
export function mapStrength(plan: Plan, league: League, rng: Rng, det?: RollDetail[]): number[] {
  return plan.picks.map((pk) => {
    const p = league.players.find((x) => x.name === pk.player)!;
    const roll = p.valley + rng() * (p.peak - p.valley);
    const nudge = randBetween(rng, -50, 60) / 100;
    det?.push({ roll, nudge });
    return Math.max(0, (p.stats[pk.agent] ?? 0) * roll + nudge);
  });
}

export const clampChance = (s1: number, s2: number) => (s1 + s2 <= 0 ? 0.5 : Math.max(0.3, Math.min(0.7, s1 / (s1 + s2))));

export function playMap(n: number, map: string, pickedBy: 0 | 1 | 2, plans: [Plan, Plan], league: League, rng: Rng, firstAtk: 1 | 2): MapResult {
  const det1: RollDetail[] = [], det2: RollDetail[] = [];
  const str: [number[], number[]] = [mapStrength(plans[0], league, rng, det1), mapStrength(plans[1], league, rng, det2)];
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  const p1 = clampChance(sum(str[0]), sum(str[1]));
  const rounds: Round[] = [], score: [number, number] = [0, 0];
  for (let i = 0; ; i++) {
    // Sides swap after round 12; in overtime they swap every round.
    const swapped = i < 12 ? false : i < 24 ? true : (i - 24) % 2 === 1;
    const atk = (swapped ? 3 - firstAtk : firstAtk) as 1 | 2;
    const w = (rng() < p1 ? 1 : 2) as 1 | 2;
    rounds.push({ w, atk }); if (w === 1) score[0]++; else score[1]++;
    const [a, b] = score;
    if ((a >= 13 || b >= 13) && Math.abs(a - b) >= 2) break;
  }
  return { n, map, pickedBy, plan1: plans[0], plan2: plans[1], str1: str[0], str2: str[1], det1, det2, rounds, score, winner: score[0] > score[1] ? 1 : 2 };
}

/** A whole match. Team 1 is the home team (the higher seed): it bans first. */
export function playMatch(team1: string, team2: string, league: League, rng: Rng, bestOf = 3): MatchResult {
  const r1 = rosterOf(team1, league), r2 = rosterOf(team2, league);
  if (r1.length < 5) throw new Error(`${team1} has ${r1.length} players on the Players tab (needs 5).`);
  if (r2.length < 5) throw new Error(`${team2} has ${r2.length} players on the Players tab (needs 5).`);
  const plans = new Map<string, [Plan, Plan]>(), edge: Record<string, number> = {};
  for (const m of league.maps) {
    const pl: [Plan, Plan] = [planFor(r1, m, league), planFor(r2, m, league)];
    plans.set(m, pl); edge[m] = pl[0].score - pl[1].score;
  }
  const steps = veto(edge, league.maps, bestOf, rng);
  const order = steps.filter((s) => s.action !== "ban");
  const need = Math.floor(bestOf / 2) + 1, wins: [number, number] = [0, 0], maps: MapResult[] = [];
  for (const s of order) {
    if (wins[0] >= need || wins[1] >= need) break;
    // The team that did not pick the map chooses its side; it starts on defence (Valorant's usual choice). Decider: team 1 attacks.
    const firstAtk: 1 | 2 = s.team === 0 ? 1 : (s.team as 1 | 2);
    const res = playMap(maps.length + 1, s.map, s.team, plans.get(s.map)!, league, rng, firstAtk);
    maps.push(res); if (res.winner === 1) wins[0]++; else wins[1]++;
  }
  const lineups = order.map((s) => ({ map: s.map, plan1: plans.get(s.map)![0], plan2: plans.get(s.map)![1] }));
  return { team1, team2, bestOf, veto: steps, maps, wins, winner: wins[0] > wins[1] ? 1 : 2, lineups };
}
