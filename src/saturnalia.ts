// The Saturnalia Showdown: seeding (12/22) and the 32-team bracket (12/23). Commissioner, 2026-12-21:
//  - The teams with a human manager take the top seeds, the NPC teams the rest down to 32 (14 human and 18 NPC teams since
//    12/21), each group ranked by its own seeding matches:
//    series wins, then map difference, then round difference. Teams still level: human teams by exhibition win %, where a
//    team that never played one counts as 50%
//    (then a random draw), NPC teams by a random draw.
//  - 12/23 round of 32: the NPC v NPC matches first, then up the seeds to 1 v 32. Every later round runs top to bottom.
//  - The table, and the human teams in the bracket, appear once every human seeding match has finished; the NPC teams stay
//    out of both until theirs have. The bracket and its full schedule show from the start, with seeds in place of teams.
//
// The seeding matches are the Schedule tab's rows with stage "Human seeding ..." / "NPC seeding ...". The bracket's matches are
// made here, not on the sheet: each one joins the schedule once both of its teams are known. A Schedule row whose Match ID is
// the bracket match's (e.g. SAT-R32-1) replaces the made one, so the commissioner can still move or change a match.
//
// Everything here comes from frozen (finished) results only, so nothing published can give a result away early.
import { easternToMs } from "./calendar.js";
import type { Official } from "./league.js";
import type { LiveMatch } from "./live.js";
import { makeRng } from "./rng.js";
import type { BrandTeam } from "./teams.js";

export const COMP = "Saturnalia Showdown";
const HOUR = 3600_000, MIN = 60_000;
const FIRST_SLOT = easternToMs(2026, 12, 23, 6, 0);
const SEEDS = 32, AT_ONCE = 2;
/** A match whose teams come from matches that ran long starts this long after the later one ends. */
const GAP = 10 * MIN;
/** Win share used in a tie for a team with no exhibitions (it joined after they stopped): neither helped nor hurt. */
const NO_EXH = 0.5;
export const ROUNDS = [
  { id: "R32", name: "Round of 32", bo: 3 }, { id: "R16", name: "Round of 16", bo: 3 }, { id: "QF", name: "Quarterfinals", bo: 3 },
  { id: "SF", name: "Semifinals", bo: 3 }, { id: "GF", name: "Grand final", bo: 5 },
] as const;

export interface SeedRow { seed: number; id: string; w: number; l: number; mw: number; ml: number; rw: number; rl: number;
  /** Exhibition win share, only on human teams that were level after round difference (it decided their order). */
  exh?: number;
  /** The team never played an exhibition, so exh is the neutral NO_EXH. */
  noExh?: true }
/** from: the number of the match whose winner takes this place (from the round of 16 on). */
export interface Slot { seed: number | null; id: string | null; from?: number }
/** n: the match's number, 1 to 31 in playing order. */
export interface BracketMatch { k: string; n: number; s: number; bo: number; a: Slot; b: Slot; w: 0 | 1 | 2; wins: [number, number] | null }
export interface Group { rows: SeedRow[]; played: number; total: number; done: boolean }
export interface Showdown { human: Group; npc: Group; rounds: { name: string; matches: BracketMatch[] }[] | null }

/** The seeds in bracket order, top to bottom: 1 v 32, 16 v 17, 8 v 25 ... so seeds 1 and 2 can only meet in the final. */
export function seedOrder(n: number): number[] {
  let o = [1];
  while (o.length < n) { const m = o.length * 2 + 1; o = o.flatMap((s) => [s, m - s]); }
  return o;
}

function group(sched: Official[], results: Map<string, LiveMatch>, stage: RegExp, firstSeed: number, secret: string, exh: Map<string, number> | null): Group {
  const ms = sched.filter((o) => o.comp === COMP && stage.test(o.stage)), by = new Map<string, SeedRow>();
  const row = (id: string) => { let r = by.get(id); if (!r) by.set(id, r = { seed: 0, id, w: 0, l: 0, mw: 0, ml: 0, rw: 0, rl: 0 }); return r; };
  let played = 0;
  for (const o of ms) {
    row(o.t1.id); row(o.t2.id);
    const m = results.get(o.id);
    if (!m) continue;
    played++;
    const sides = [row(m.t1.id), row(m.t2.id)];
    sides.forEach((r, i) => {
      if (m.w === i + 1) r.w++; else r.l++;
      r.mw += m.wins[i]!; r.ml += m.wins[1 - i]!;
      for (const x of m.m) { r.rw += x.sc[i]!; r.rl += x.sc[1 - i]!; }
    });
  }
  const draw = new Map([...by.keys()].map((id) => [id, makeRng(`${secret}|saturnalia-seed-draw|${id}`)()]));
  const level = (x: SeedRow, y: SeedRow) => y.w - x.w || (y.mw - y.ml) - (x.mw - x.ml) || (y.rw - y.rl) - (x.rw - x.rl);
  const rows = [...by.values()].sort((x, y) => level(x, y) || (exh ? (exh.get(y.id) ?? NO_EXH) - (exh.get(x.id) ?? NO_EXH) : 0) || draw.get(x.id)! - draw.get(y.id)!);
  if (exh) for (const r of rows) if (rows.some((o) => o !== r && level(o, r) === 0)) { r.exh = exh.get(r.id) ?? NO_EXH; if (!exh.has(r.id)) r.noExh = true; }
  rows.forEach((r, i) => { r.seed = firstSeed + i; });
  return { rows, played, total: ms.length, done: ms.length > 0 && played === ms.length };
}

/** Commissioner 2026-12-21: once the seeding matches are finished, the exhibitions played before the Main Event leave Match
 *  history (the site only; data/history-exh keeps them, and the seeding tiebreak still reads them there). The start of the
 *  Main Event is the backstop, so they stay hidden whatever happens to the Schedule tab later. */
export function hidesExhibition(sd: Showdown | null, now: number): (m: Pick<LiveMatch, "s">) => boolean {
  const over = now >= FIRST_SLOT || (!!sd && sd.human.done && sd.npc.done);
  return (m) => over && m.s < FIRST_SLOT;
}

/** Each team's share of its exhibitions won, counting only those before the Main Event, so later ones never move a seed. */
export function exhibitionWinShare(ms: LiveMatch[]): Map<string, number> {
  const n = new Map<string, [number, number]>();
  for (const m of ms) if (m.s < FIRST_SLOT) [m.t1.id, m.t2.id].forEach((id, i) => { const r = n.get(id) ?? [0, 0]; if (m.w === i + 1) r[0]++; r[1]++; n.set(id, r); });
  return new Map([...n].map(([id, [w, all]]) => [id, w / all]));
}

/** The tables and the bracket as they stand, or null when the Schedule tab has no human seeding matches. */
export function showdown(sched: Official[], results: Map<string, LiveMatch>, secret: string, exh: Map<string, number>): Showdown | null {
  const human = group(sched, results, /^human seeding/i, 1, secret, exh);
  if (!human.total) return null;
  const npc = group(sched, results, /^npc seeding/i, human.rows.length + 1, secret, null);
  if (human.rows.length + npc.rows.length !== SEEDS) return { human, npc, rounds: null };

  const team = new Map([...(human.done ? human.rows : []), ...(human.done && npc.done ? npc.rows : [])].map((r) => [r.seed, r.id]));
  let slots: Slot[] = seedOrder(SEEDS).map((seed) => ({ seed, id: team.get(seed) ?? null }));
  let ends: number[] = slots.map(() => 0), hour = 0, before = 0;
  const rounds = ROUNDS.map((R, ri) => {
    // Playing order: the round of 32 from the lowest top seed (16 v 17) up to 1 v 32, later rounds top to bottom.
    const order = Array.from({ length: slots.length / 2 }, (_, i) => i);
    if (ri === 0) { const top = (i: number) => Math.min(slots[2 * i]!.seed!, slots[2 * i + 1]!.seed!); order.sort((x, y) => top(y) - top(x)); }
    const next: Slot[] = [], nextEnds: number[] = [];
    const matches = Array.from({ length: slots.length / 2 }, (_, i): BracketMatch => {
      // Team 1 is the higher seed (it bans first).
      const [a, b] = [slots[2 * i]!, slots[2 * i + 1]!].sort((x, y) => (x.seed ?? 99) - (y.seed ?? 99) || (x.from ?? 0) - (y.from ?? 0)) as [Slot, Slot];
      const k = `SAT-${R.id}-${i + 1}`, own = sched.find((o) => o.id === k), m = results.get(k);
      const late = Math.max(ends[2 * i]!, ends[2 * i + 1]!) + GAP;
      const s = own?.start ?? Math.max(FIRST_SLOT + (hour + Math.floor(order.indexOf(i) / AT_ONCE)) * HOUR, Math.ceil(late / (5 * MIN)) * 5 * MIN);
      // A result counts only for the two teams that are in this match.
      const at = m && a.id && b.id ? [m.t1.id, m.t2.id].indexOf(a.id) : -1;
      const ok = !!m && at >= 0 && [m.t1.id, m.t2.id].includes(b.id!);
      const w = ok ? ((m.w - 1 === at ? 1 : 2) as 1 | 2) : 0;
      const n = before + order.indexOf(i) + 1;
      next.push({ ...(w ? (w === 1 ? a : b) : { seed: null, id: null }), from: n }); nextEnds.push(ok ? m.e : 0);
      return { k, n, s, bo: own?.bo ?? R.bo, a, b, w, wins: ok ? [m.wins[at]!, m.wins[1 - at]!] : null };
    });
    before += matches.length; hour += Math.ceil(matches.length / AT_ONCE); slots = next; ends = nextEnds;
    return { name: R.name, matches };
  });
  return { human, npc, rounds };
}

/** The Schedule tab's matches plus every bracket match whose two teams are known. */
export function withBracket(sched: Official[], results: Map<string, LiveMatch>, teams: BrandTeam[], secret: string, exh: Map<string, number>): Official[] {
  const sd = showdown(sched, results, secret, exh), have = new Set(sched.map((o) => o.id)), out = sched.slice();
  sd?.rounds?.forEach((r) => r.matches.forEach((m) => {
    const t1 = teams.find((t) => t.id === m.a.id), t2 = teams.find((t) => t.id === m.b.id);
    if (!t1 || !t2 || have.has(m.k)) return;
    out.push({ id: m.k, start: m.s, comp: COMP, stage: r.name, t1, t2, bo: m.bo });
  }));
  return out.sort((x, y) => x.start - y.start);
}

/** data/saturnalia.json: a group's rows are left out until its seeding is finished (the page shows how many are played). */
export function publicShowdown(sd: Showdown | null) {
  if (!sd) return {};
  const pub = (g: Group) => ({ ...g, rows: g.done ? g.rows : [] });
  return { human: pub(sd.human), npc: pub(sd.npc.done && !sd.human.done ? { ...sd.npc, rows: [] } : sd.npc), rounds: sd.rounds };
}
