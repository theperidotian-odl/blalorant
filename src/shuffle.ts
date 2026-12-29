// The meta shuffle (Peridot 12/29): after an event, the map pool and the comps move a little, by odds, never by fixed counts.
// Nobody sees the new meta before it goes live, the commissioner included: it is rolled by the match job at the time on the
// Command Center's Meta Shuffles tab, written straight into the Comps tab, and announced by Blazlo (the match report webhook).
//
//   Meta Shuffles tab: When (ET) | Meta | Status
//   When: when the new meta starts. Meta: its name (blank = the next number, "Meta #02"...). The job fills in Status; a row
//   whose Status starts with "Done" is never run again.
//
// How a shuffle is rolled (all odds, see the constants below):
// 1. Hard nerf: an agent in more than NERF_SHARE of all comps has a NERF_CHANCE chance of leaving every comp, and otherwise a
//    HOLD_CHANCE chance of staying in favour (kept in its comps, drawn often).
// 2. MAPS_OUT random maps leave the pool; as many official maps that are not in the pool come in, each with COMPS_PER_MAP
//    freshly rolled comps.
// 3. Every comp of the maps that stay swaps 0, 1 or 2 agents (SWAP_ODDS). The agent that leaves is drawn by how many comps it
//    is in (popular agents leave most); an agent's last comp is almost never taken (LAST_COMP).
// 4. Every agent that comes in (swaps, nerfs and the new maps' comps) is drawn in two steps (Peridot 12/29): first its role,
//    by a role factor that bends each comp toward one Duelist, Initiator, Controller and Sentinel (ROLE_FACTOR), then the
//    agent within that role, by 1 / (1 + comps it is in)^RARITY.
// Players do not change: their proficiency stays as it is.
import { writeFileSync } from "node:fs";
import { METAS_FILE, readMetas } from "./metas.js";
import { randomBytes } from "node:crypto";
import { easternToMs, parseWhen } from "./calendar.js";
import { loadAnnounce, MAP_EMOJI, saveAnnounce } from "./discord.js";
import { parseComps } from "./engine/data.js";
import { AGENTS, type Comp } from "./engine/types.js";
import { SUBROLES } from "./items.js";
import { makeRng, type Rng } from "./rng.js";
import type { SheetsApi } from "./sheet/api.js";

export const SHUFFLE_TAB = "Meta Shuffles";
/** Every official Valorant map (12/29/2026). Only these can come into the pool (Peridot 12/29). */
export const OFFICIAL_MAPS = ["Bind", "Haven", "Split", "Ascent", "Icebox", "Breeze", "Fracture", "Pearl", "Lotus", "Sunset", "Abyss", "Corrode", "Summit"];
export const MAPS_OUT = 2, COMPS_PER_MAP = 3;
export const NERF_SHARE = 0.5, NERF_CHANCE = 0.1;
/** An agent over NERF_SHARE that isn't nerfed can stay in favour instead (Peridot 12/29: popular agents can stay popular):
 *  then it is almost never swapped out (HOLD_LEAVE) and is drawn as if it were in no comps. */
export const HOLD_CHANCE = 0.1, HOLD_LEAVE = 0.05;
export const SWAP_ODDS: [number, number][] = [[0, 25], [1, 60], [2, 15]];
export const LEAVE_POWER = 1.5, LAST_COMP = 0.03, RARITY = 1.5;
/** By how many agents of the same role the comp already has: 0, 1, 2 or more. */
export const ROLE_FACTOR = [1, 0.08, 0.01];

export const ROLES = ["Duelist", "Initiator", "Controller", "Sentinel"];
/** Agent -> Duelist / Initiator / Controller / Sentinel. */
export const ROLE: Record<string, string> = Object.fromEntries(
  Object.entries(SUBROLES).flatMap(([sub, agents]) => agents.map((a) => [a, sub.split(" ").pop()!])));

function draw<T>(rng: Rng, items: [T, number][]): T {
  const total = items.reduce((s, [, w]) => s + w, 0);
  let r = rng() * total;
  for (const [x, w] of items) { r -= w; if (r <= 0) return x; }
  return items[items.length - 1]![0];
}

export interface Shuffle {
  comps: Comp[]; out: string[]; in: string[]; nerfed: string[]; held: string[];
  /** Comps each agent is in, before and after. */
  before: Record<string, number>; after: Record<string, number>;
}

const counts = (comps: Comp[]) => {
  const n: Record<string, number> = Object.fromEntries(AGENTS.map((a) => [a, 0]));
  for (const c of comps) for (const a of c.agents) n[a] = (n[a] ?? 0) + 1;
  return n;
};

/** Rolls the next meta from the current comps. Nothing is written. */
export function rollShuffle(current: Comp[], rng: Rng): Shuffle {
  const before = counts(current), total = current.length;
  const pool = [...new Set(current.map((c) => c.map))];
  const nerfed = AGENTS.filter((a) => before[a]! > total * NERF_SHARE && rng() < NERF_CHANCE);
  const held: string[] = AGENTS.filter((a) => before[a]! > total * NERF_SHARE && !nerfed.includes(a) && rng() < HOLD_CHANCE);
  const reserve = OFFICIAL_MAPS.filter((m) => !pool.includes(m));
  const out: string[] = [], left = pool.slice();
  for (let i = 0; i < Math.min(MAPS_OUT, reserve.length, pool.length); i++) out.push(left.splice(Math.floor(rng() * left.length), 1)[0]!);
  const free = reserve.slice(), inn: string[] = [];
  for (let i = 0; i < out.length; i++) inn.push(free.splice(Math.floor(rng() * free.length), 1)[0]!);

  const comps = current.filter((c) => !out.includes(c.map)).map((c) => ({ ...c, agents: c.agents.slice() }));
  const use = counts(comps);
  const bring = (agents: string[]): string => {
    // First the role (Peridot 12/29), so a role with more agents isn't drawn more often; then the agent within it.
    const open = (r: string) => AGENTS.filter((x) => ROLE[x] === r && !agents.includes(x) && !nerfed.includes(x));
    const role = draw(rng, ROLES.filter((r) => open(r).length).map((r) => {
      const same = agents.filter((y) => ROLE[y] === r).length;
      return [r, ROLE_FACTOR[Math.min(same, ROLE_FACTOR.length - 1)]!] as [string, number];
    }));
    const a = draw(rng, open(role).map((x) => [x, 1 / (1 + (held.includes(x) ? 0 : use[x]!)) ** RARITY] as [string, number]));
    agents.push(a); use[a]!++;
    return a;
  };
  const drop = (agents: string[], a: string) => { agents.splice(agents.indexOf(a), 1); use[a]!--; };
  for (const c of comps) for (const a of nerfed) if (c.agents.includes(a)) { drop(c.agents, a); bring(c.agents); }
  for (const c of comps) {
    const k = draw(rng, SWAP_ODDS);
    const swapped: string[] = [];
    for (let i = 0; i < k; i++) {
      const a = draw(rng, c.agents.filter((x) => !swapped.includes(x)).map((x) => [x, use[x]! ** LEAVE_POWER * (use[x] === 1 ? LAST_COMP : 1) * (held.includes(x) ? HOLD_LEAVE : 1)] as [string, number]));
      drop(c.agents, a); swapped.push(bring(c.agents));
    }
  }
  for (const m of inn) for (let i = 0; i < COMPS_PER_MAP; i++) {
    const agents: string[] = [];
    for (let j = 0; j < 5; j++) bring(agents);
    comps.push({ map: m, name: `Comp ${i + 1}`, agents });
  }
  // The Comps tab's agent order: by role (Duelist, Initiator, Controller, Sentinel), then the Players tab order.
  const order = (a: string) => ROLES.indexOf(ROLE[a]!) * 100 + AGENTS.indexOf(a as never);
  for (const c of comps) c.agents.sort((a, b) => order(a) - order(b));
  return { comps, out, in: inn, nerfed, held, before, after: counts(comps) };
}

const mapLbl = (m: string) => (MAP_EMOJI[m] ? `${MAP_EMOJI[m]} ${m}` : m);
const list = (xs: string[]) => (xs.length < 3 ? xs.join(" and ") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** Blazlo's post: the maps in and out, and a teaser of the agents whose share moved most (Peridot 12/29). No comps. */
export function shuffleText(s: Shuffle, meta: string): string {
  const tb = Object.values(s.before).reduce((a, b) => a + b, 0) / 5 || 1, ta = s.comps.length || 1;
  const move = AGENTS.map((a) => [a, s.after[a]! / ta - s.before[a]! / tb] as [string, number]);
  const up = move.filter(([, d]) => d >= 0.1).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([a]) => a);
  const down = move.filter(([, d]) => d <= -0.1).sort((a, b) => a[1] - b[1]).slice(0, 3).map(([a]) => a);
  const lines = [`🔀 **${meta} has arrived.**`, `Leaving the map pool: ${s.out.map(mapLbl).join(", ")}`, `Joining the map pool: ${s.in.map(mapLbl).join(", ")}`];
  if (up.length) lines.push(`Scouts report ${list(up)} turning up far more often.`);
  if (down.length) lines.push(`${list(down)} ${down.length === 1 ? "is" : "are"} being seen a lot less.`);
  return lines.join("\n");
}


interface Row { row: number; at: number | null; meta: string; status: string }

export function parseShuffles(rows: string[][]): Row[] {
  const h = (rows[0] ?? []).map((x) => x.trim().toLowerCase()), col = (p: string) => h.findIndex((x) => x.startsWith(p));
  const cW = col("when"), cM = col("meta"), cS = col("status");
  return rows.slice(1).map((r, i) => {
    const w = parseWhen((r[cW] ?? "").trim());
    return { row: i + 2, at: w ? easternToMs(...w) : null, meta: (r[cM] ?? "").trim(), status: (r[cS] ?? "").trim() };
  }).filter((r) => r.at !== null || r.meta || r.status);
}

const letter = (i: number) => String.fromCharCode(65 + i);

/** Carries out every shuffle that is due. Returns true if data/metas.json or the Discord queue changed. */
export async function runShuffles(sheet: SheetsApi, now: number, warnings: string[], seed: () => string = () => randomBytes(16).toString("hex")): Promise<boolean> {
  const tabs = await sheet.tabs();
  if (!tabs.includes(SHUFFLE_TAB)) return false;
  const rows = await sheet.getValues(`'${SHUFFLE_TAB}'!A1:F100`), cS = (rows[0] ?? []).findIndex((x) => /^status/i.test(x.trim()));
  if (cS < 0) { warnings.push(`The ${SHUFFLE_TAB} tab needs a Status column.`); return false; }
  let changed = false;
  for (const r of parseShuffles(rows).filter((x) => !/^done/i.test(x.status)).sort((a, b) => (a.at ?? 0) - (b.at ?? 0))) {
    if (r.at !== null && r.at > now) continue;
    const cell = `'${SHUFFLE_TAB}'!${letter(cS)}${r.row}`;
    try {
      if (r.at === null) throw new Error("When is not a date and time, e.g. 2027-01-04 6:00 AM");
      const old = await sheet.getValues("Comps!A1:G200"), comps = parseComps(old);
      const metas = readMetas(), meta = r.meta || `Meta #${String(metas.length + 2).padStart(2, "0")}`;
      const s = rollShuffle(comps, makeRng(seed()));
      // The old comps go on a hidden tab first, so a shuffle can always be undone by hand.
      const backup = `Comps before ${meta}`;
      if (!tabs.includes(backup)) { await sheet.addTab(backup, true, 200, 7); tabs.push(backup); }
      await sheet.setValues(`'${backup}'!A1`, old);
      const body = s.comps.map((c) => [c.map, c.name, ...c.agents]);
      const blank = Array.from({ length: Math.max(0, old.length - 1 - body.length) }, () => Array(7).fill(""));
      await sheet.setMany([
        { range: "Comps!A1", values: [["Map", "Comp", "1", "2", "3", "4", "5"], ...body, ...blank] },
        { range: cell, values: [[`Done: ${new Date(now).toISOString().slice(0, 16)} UTC`]] },
      ]);
      // A match that locked before the shuffle (LOCK_AHEAD) still plays the old comps, so it stays in the old meta.
      metas.push([meta, now + 6 * 60_000]);
      writeFileSync(METAS_FILE, JSON.stringify(metas) + "\n");
      const a = loadAnnounce(), id = `META-${meta}`;
      if (!a.posted.includes(id) && !a.notices.some((n) => n.id === id)) { a.notices.push({ id, at: now, text: shuffleText(s, meta) }); saveAnnounce(a); }
      changed = true;
    } catch (err) {
      warnings.push(`${SHUFFLE_TAB} row ${r.row} could not be carried out; see its Status on the Command Center.`);
      await sheet.setValues(cell, [[`Problem: ${err instanceof Error ? err.message : String(err)}`.slice(0, 300)]]).catch(() => {});
    }
  }
  return changed;
}
