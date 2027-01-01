// The Olympics (16 national teams, 1/6 to 1/22/2027). Commissioner, 2026-12-30:
//  - Four groups of four, drawn 12/30. The group games are the Schedule tab's rows with competition "Olympics" and a stage
//    that starts "Group A" ... "Group D" (pairings drawn at random 12/30, it's unseeded). All Bo3.
//  - Group tables: series wins, then map difference, then round difference, then head-to-head among the teams still level
//    (series wins between them), then a random draw (the same on every build).
//  - Top two go through. Quarterfinals 1/19: A1 v D2, B1 v C2, C1 v A2, D1 v B2 at 9, 10, 11 and 12 Mountain time. Semifinals
//    1/21 at 10 and 11 Mountain: winners of QF1 v QF2, then QF3 v QF4. Medal matches 1/22: bronze (Bo3) at 10, gold (Bo5) at 11.
//
// As with the Saturnalia bracket, the knockout matches are made here, not on the sheet: each joins the schedule once both of
// its teams are known. A Schedule row with the knockout match's ID (e.g. OLY-QF-1) replaces the made one, so the
// commissioner can still move or change a match. A group's teams enter the bracket once all six of its games are finished.
// Everything here comes from frozen (finished) results only, so nothing published can give a result away early.
import { easternToMs } from "./calendar.js";
import type { Official } from "./league.js";
import type { LiveMatch } from "./live.js";
import { makeRng } from "./rng.js";
import type { BrandTeam } from "./teams.js";

export const OLYMPICS = "Olympics";
const GROUPS = ["A", "B", "C", "D"] as const;
/** Mountain time is Eastern minus 2 hours. */
const et = (d: number, mtHour: number) => easternToMs(2027, 1, d, mtHour + 2, 0);

/** ph: what the place shows while its team isn't known. */
export interface Place { id: string | null; ph: string }
/** n: the match's number, 1 to 8 in playing order. */
export interface KoMatch { k: string; n: number; s: number; bo: number; a: Place; b: Place; w: 0 | 1 | 2; wins: [number, number] | null; medal?: "gold" | "bronze" }
export interface TableRow { pos: number; id: string; w: number; l: number; mw: number; ml: number; rw: number; rl: number;
  /** Series won against the other teams it was level with, only when head-to-head was needed. */
  h2h?: number }
export interface GroupTable { g: string; rows: TableRow[]; played: number; total: number; done: boolean }
export interface Olympics { groups: GroupTable[]; rounds: { name: string; matches: KoMatch[] }[] }

const groupOf = (o: Official) => (o.comp === OLYMPICS ? /^group ([a-d])\b/i.exec(o.stage)?.[1]?.toUpperCase() : undefined);

function table(g: string, ms: Official[], results: Map<string, LiveMatch>, secret: string): GroupTable {
  const by = new Map<string, TableRow>(), games: LiveMatch[] = [];
  const row = (id: string) => { let r = by.get(id); if (!r) by.set(id, r = { pos: 0, id, w: 0, l: 0, mw: 0, ml: 0, rw: 0, rl: 0 }); return r; };
  for (const o of ms) {
    row(o.t1.id); row(o.t2.id);
    const m = results.get(o.id);
    if (!m) continue;
    games.push(m);
    [row(m.t1.id), row(m.t2.id)].forEach((r, i) => {
      if (m.w === i + 1) r.w++; else r.l++;
      r.mw += m.wins[i]!; r.ml += m.wins[1 - i]!;
      for (const x of m.m) { r.rw += x.sc[i]!; r.rl += x.sc[1 - i]!; }
    });
  }
  const level = (x: TableRow, y: TableRow) => y.w - x.w || (y.mw - y.ml) - (x.mw - x.ml) || (y.rw - y.rl) - (x.rw - x.rl);
  const draw = new Map([...by.keys()].map((id) => [id, makeRng(`${secret}|olympics-draw|${id}`)()]));
  const all = [...by.values()].sort(level), rows: TableRow[] = [];
  // Each run of teams level on the first three: head-to-head among just those teams, then the draw.
  for (let i = 0; i < all.length;) {
    let j = i + 1;
    while (j < all.length && level(all[i]!, all[j]!) === 0) j++;
    const tied = all.slice(i, j);
    if (tied.length > 1) {
      const ids = new Set(tied.map((r) => r.id));
      for (const r of tied) r.h2h = games.filter((m) => ids.has(m.t1.id) && ids.has(m.t2.id) && (m.w === 1 ? m.t1.id : m.t2.id) === r.id).length;
      tied.sort((x, y) => y.h2h! - x.h2h! || draw.get(x.id)! - draw.get(y.id)!);
    }
    rows.push(...tied); i = j;
  }
  rows.forEach((r, i) => { r.pos = i + 1; });
  return { g, rows, played: games.length, total: ms.length, done: ms.length > 0 && games.length === ms.length };
}

/** The group tables and the knockout bracket as they stand, or null when the Schedule tab has no Olympics group games. */
export function olympics(sched: Official[], results: Map<string, LiveMatch>, secret: string): Olympics | null {
  const groups = GROUPS.map((g) => table(g, sched.filter((o) => groupOf(o) === g), results, secret));
  if (!groups.some((t) => t.total)) return null;
  const at = (g: string, pos: 1 | 2): Place => {
    const t = groups.find((x) => x.g === g)!;
    return { id: t.done ? t.rows[pos - 1]?.id ?? null : null, ph: `Group ${g} ${pos === 1 ? "winner" : "runner-up"}` };
  };
  const all: KoMatch[] = [];
  const make = (k: string, s: number, bo: number, a: Place, b: Place, medal?: KoMatch["medal"]): KoMatch => {
    const own = sched.find((o) => o.id === k), m = results.get(k);
    // A result counts only for the two teams that are in this match.
    const i = m && a.id && b.id ? [m.t1.id, m.t2.id].indexOf(a.id) : -1;
    const ok = !!m && i >= 0 && [m.t1.id, m.t2.id].includes(b.id!);
    const w = ok ? ((m.w - 1 === i ? 1 : 2) as 1 | 2) : 0;
    const x: KoMatch = { k, n: all.length + 1, s: own?.start ?? s, bo: own?.bo ?? bo, a, b, w, wins: ok ? [m.wins[i]!, m.wins[1 - i]!] : null, ...(medal ? { medal } : {}) };
    all.push(x);
    return x;
  };
  const winner = (m: KoMatch): Place => ({ id: m.w ? (m.w === 1 ? m.a : m.b).id : null, ph: `Winner of match ${m.n}` });
  const loser = (m: KoMatch): Place => ({ id: m.w ? (m.w === 1 ? m.b : m.a).id : null, ph: `Loser of match ${m.n}` });
  const qf = ([["A", "D"], ["B", "C"], ["C", "A"], ["D", "B"]] as const).map(([x, y], i) => make(`OLY-QF-${i + 1}`, et(19, 9 + i), 3, at(x, 1), at(y, 2)));
  const sf = [0, 1].map((i) => make(`OLY-SF-${i + 1}`, et(21, 10 + i), 3, winner(qf[2 * i]!), winner(qf[2 * i + 1]!)));
  const medals = [make("OLY-BRONZE", et(22, 10), 3, loser(sf[0]!), loser(sf[1]!), "bronze"), make("OLY-GOLD", et(22, 11), 5, winner(sf[0]!), winner(sf[1]!), "gold")];
  return { groups, rounds: [{ name: "Quarterfinals", matches: qf }, { name: "Semifinals", matches: sf }, { name: "Medal matches", matches: medals }] };
}

/** The schedule plus every knockout match whose two teams are known. teams must include the national teams. */
export function withOlympics(sched: Official[], results: Map<string, LiveMatch>, teams: BrandTeam[], secret: string): Official[] {
  const o = olympics(sched, results, secret), have = new Set(sched.map((x) => x.id)), out = sched.slice();
  o?.rounds.forEach((r) => r.matches.forEach((m) => {
    const t1 = teams.find((t) => t.id === m.a.id), t2 = teams.find((t) => t.id === m.b.id);
    if (!t1 || !t2 || have.has(m.k)) return;
    out.push({ id: m.k, start: m.s, comp: OLYMPICS, stage: m.medal === "gold" ? "Gold medal match" : m.medal === "bronze" ? "Bronze medal match" : r.name.replace(/s$/, ""), t1, t2, bo: m.bo });
  }));
  return out.sort((x, y) => x.start - y.start);
}
