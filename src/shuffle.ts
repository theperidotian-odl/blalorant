// The meta shuffle (Peridot 12/29): after an event, the map pool and the comps move a little, by odds, never by fixed counts.
// Nobody sees the new meta before it goes live, the commissioner included: it is rolled by the match job at the time on the
// Command Center's Meta Shuffles tab, written straight into the Comps tab, and announced by Blazlo (the match report webhook).
//
//   Meta Shuffles tab: When (ET) | Meta | Status
//   When: when the new meta starts. Meta: its name (blank = the next number, "Meta #02"...). The job fills in Status; a row
//   whose Status starts with "Done" is never run again.
//
// Agent strength (Peridot 12/30): every agent has a hidden strength from 0 to 100 on the hidden Agent Strength tab, one column
// per meta. It starts at the agent's VCT pick rate (src/vct-data.ts) and only decides which agents show up in comps.
// How a shuffle is rolled (all odds):
// 1. Patch: each agent's strength moves by a change a real agent at a similar pick rate had from one VCT phase to the next
//    (VCT_PATCHES), so strong agents mostly fall, sometimes hard, and weak ones mostly hold, sometimes jump.
// 2. MAPS_OUT random maps leave the pool; as many official maps that are not in the pool come in, each with COMPS_PER_MAP
//    freshly rolled comps.
// 3. Every comp of the maps that stay swaps agents at the pace of a random real VCT step (VCT_STEP_SLOTS). The agent that
//    leaves is drawn by how far it is above its strength (its share of comps / its strength): any agent can lose its last comp.
// 4. Every agent that comes in is drawn in two steps (Peridot 12/29): first its role, by how often VCT teams played the role
//    shape it leads to (VCT_SHAPES; new comps draw a whole shape first), then the agent within that role, by its strength (squared).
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
import { VCT_PATCHES, VCT_START } from "./vct-data.js";
import type { SheetsApi } from "./sheet/api.js";

export const SHUFFLE_TAB = "Meta Shuffles", STRENGTH_TAB = "Agent Strength";
/** Every official Valorant map (12/29/2026). Only these can come into the pool (Peridot 12/29). */
export const OFFICIAL_MAPS = ["Bind", "Haven", "Split", "Ascent", "Icebox", "Breeze", "Fracture", "Pearl", "Lotus", "Sunset", "Abyss", "Corrode", "Summit"];
export const MAPS_OUT = 2, COMPS_PER_MAP = 3;
/** VCT data (Peridot's "VCT comp counts" sheet, 9,170 team comps from 51 events, 2023-2026), tab Phase turnover: the share
 *  of agent slots that changed at each of the 21 steps from one phase to the next. Each shuffle takes one step at random as
 *  its pace: every slot of a kept comp is swapped with that chance (at most MAX_SWAPS per comp). */
export const VCT_STEP_SLOTS = [13.1, 11.4, 11.3, 24.4, 9.4, 9.1, 5.7, 16.9, 11.8, 24.7, 22.9, 15.3, 29.4, 9, 13.5, 24, 12.5, 26.7, 21.1, 21.8, 18.4];
export const MAX_SWAPS = 3;
/** VCT data, tab All comps: how often each role shape (Duelists-Initiators-Controllers-Sentinels) was played, per 10,000,
 *  with 2023, 2024, 2025 and 2026 counting equally (Peridot 12/30; 2026 alone has a third of the comps). Every comp the shuffle
 *  makes or changes lands on one of these shapes, with these odds: about 77% have one of each role, 21% have no Sentinel. */
export const VCT_SHAPES: [string, number][] = [
  ["1211", 3135], ["1121", 2382], ["2111", 1541], ["2120", 1060], ["1220", 953], ["1112", 620], ["0221", 92], ["2210", 49],
  ["0212", 33], ["1310", 28], ["1130", 24], ["0122", 23], ["2012", 21], ["0113", 12], ["3110", 8], ["0230", 7], ["0311", 6],
  ["3020", 3], ["1022", 3], ["0320", 1],
];
/** Within a role, an agent is drawn by (strength + FLOOR)^STRENGTH_POWER: the weakest keep a small chance (Peridot 12/30), and
 *  the meta holds about 18 agents in at least one comp, as VCT phases have 17-19 agents on 5% or more of team-maps. */
export const FLOOR = 0.2, STRENGTH_POWER = 2;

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
  comps: Comp[]; out: string[]; in: string[]; /** The VCT step pace used (share of slots). */ pace: number;
  /** Comps each agent is in, before and after. */
  before: Record<string, number>; after: Record<string, number>;
  /** Strength before and after the patch. */
  strength: Record<string, number>; next: Record<string, number>;
}

const counts = (comps: Comp[]) => {
  const n: Record<string, number> = Object.fromEntries(AGENTS.map((a) => [a, 0]));
  for (const c of comps) for (const a of c.agents) n[a] = (n[a] ?? 0) + 1;
  return n;
};

/** The patch: each agent's new strength (0-100, one decimal). */
export function patch(strength: Record<string, number>, rng: Rng): Record<string, number> {
  const moved = AGENTS.map((a) => {
    const s = strength[a] ?? 0, b = VCT_PATCHES.find(([lo, hi]) => s >= lo && s < hi) ?? VCT_PATCHES[VCT_PATCHES.length - 1]!;
    return Math.max(0, Math.min(100, s + b[2][Math.floor(rng() * b[2].length)]!));
  });
  // Pick rates always add up to 500% (five agents a comp), so the patch keeps that total.
  const k = 500 / (moved.reduce((x, y) => x + y, 0) || 500);
  return Object.fromEntries(AGENTS.map((a, i) => [a, Math.round(Math.min(100, moved[i]! * k) * 10) / 10]));
}

/** Rolls the next meta from the current comps and strengths. Nothing is written. */
export function rollShuffle(current: Comp[], strength: Record<string, number>, rng: Rng): Shuffle {
  const before = counts(current);
  const next = patch(strength, rng);
  const pool = [...new Set(current.map((c) => c.map))];
  const reserve = OFFICIAL_MAPS.filter((m) => !pool.includes(m));
  const out: string[] = [], left = pool.slice();
  for (let i = 0; i < Math.min(MAPS_OUT, reserve.length, pool.length); i++) out.push(left.splice(Math.floor(rng() * left.length), 1)[0]!);
  const free = reserve.slice(), inn: string[] = [];
  for (let i = 0; i < out.length; i++) inn.push(free.splice(Math.floor(rng() * free.length), 1)[0]!);

  const comps = current.filter((c) => !out.includes(c.map)).map((c) => ({ ...c, agents: c.agents.slice() }));
  const use = counts(comps), total = comps.length || 1;
  const shapeOf = (agents: string[]) => ROLES.map((r) => agents.filter((a) => ROLE[a] === r).length);
  const pick = (agents: string[], role: string): string => {
    const open = AGENTS.filter((x) => ROLE[x] === role && !agents.includes(x));
    const a = draw(rng, open.map((x) => [x, (next[x]! + FLOOR) ** STRENGTH_POWER] as [string, number]));
    agents.push(a); use[a]!++;
    return a;
  };
  // First the role (Peridot 12/29), so a role with more agents isn't drawn more often; then the agent within it. The role is
  // drawn by how often VCT teams played the shapes it leads to.
  const bring = (agents: string[]): string => {
    const have = shapeOf(agents);
    const role = draw(rng, ROLES.map((r, i) => [r, VCT_SHAPES.reduce((sum, [sh, n]) =>
      sum + ([...sh].every((d, j) => +d >= have[j]! + (j === i ? 1 : 0)) ? n : 0), 0) + 1e-6] as [string, number]));
    return pick(agents, role);
  };
  const drop = (agents: string[], a: string) => { agents.splice(agents.indexOf(a), 1); use[a]!--; };
  const pace = VCT_STEP_SLOTS[Math.floor(rng() * VCT_STEP_SLOTS.length)]! / 100;
  for (const c of comps) {
    let k = 0;
    for (let i = 0; i < 5; i++) if (rng() < pace) k++;
    k = Math.min(k, MAX_SWAPS);
    const swapped: string[] = [];
    for (let i = 0; i < k; i++) {
      const a = draw(rng, c.agents.filter((x) => !swapped.includes(x)).map((x) => [x, (use[x]! / total) / ((next[x]! + FLOOR) / 100)] as [string, number]));
      drop(c.agents, a); swapped.push(bring(c.agents));
    }
  }
  for (const m of inn) for (let i = 0; i < COMPS_PER_MAP; i++) {
    const agents: string[] = [], shape = draw(rng, VCT_SHAPES);
    [...shape].forEach((d, j) => { for (let n = 0; n < +d; n++) pick(agents, ROLES[j]!); });
    comps.push({ map: m, name: `Comp ${i + 1}`, agents });
  }
  // The Comps tab's agent order: by role (Duelist, Initiator, Controller, Sentinel), then the Players tab order.
  const order = (a: string) => ROLES.indexOf(ROLE[a]!) * 100 + AGENTS.indexOf(a as never);
  for (const c of comps) c.agents.sort((a, b) => order(a) - order(b));
  return { comps, out, in: inn, pace, before, after: counts(comps), strength, next };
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

const letter = (i: number) => (i >= 26 ? String.fromCharCode(64 + Math.floor(i / 26)) : "") + String.fromCharCode(65 + (i % 26));

/** The hidden Agent Strength tab: Agent | Role | one column per meta (the latest on the right). Made on first use with
 *  Meta #01 = the VCT starting strengths. Returns the latest strengths, the column after it, and each agent's row. */
export async function readStrength(sheet: SheetsApi, tabs: string[]): Promise<{ strength: Record<string, number>; nextCol: number; rows: Map<string, number> }> {
  if (!tabs.includes(STRENGTH_TAB)) {
    await sheet.addTab(STRENGTH_TAB, true, 40, 30); tabs.push(STRENGTH_TAB);
    await sheet.setValues(`'${STRENGTH_TAB}'!A1`, [["Agent", "Role", "Meta #01"], ...AGENTS.map((a) => [a, ROLE[a]!, VCT_START[a] ?? 0])]);
  }
  const v = await sheet.getValues(`'${STRENGTH_TAB}'!A1:AZ40`), head = v[0] ?? [];
  let last = head.length - 1;
  while (last > 2 && !(head[last] ?? "").trim()) last--;
  if (last < 2) throw new Error(`the ${STRENGTH_TAB} tab has no meta column`);
  const strength: Record<string, number> = {}, rows = new Map<string, number>();
  v.slice(1).forEach((r, i) => {
    const a = AGENTS.find((x) => x.toLowerCase() === (r[0] ?? "").trim().toLowerCase());
    if (!a) return;
    const n = Number((r[last] ?? "").trim());
    if (!Number.isFinite(n)) throw new Error(`${a} has no number under ${head[last]} on the ${STRENGTH_TAB} tab`);
    strength[a] = n; rows.set(a, i + 2);
  });
  for (const a of AGENTS) if (!rows.has(a)) throw new Error(`${a} is missing from the ${STRENGTH_TAB} tab`);
  return { strength, nextCol: last + 1, rows };
}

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
      const st = await readStrength(sheet, tabs);
      const s = rollShuffle(comps, st.strength, makeRng(seed()));
      const col = letter(st.nextCol), strengthCol = [[meta], ...Array.from({ length: Math.max(...st.rows.values()) - 1 }, (_, i) => {
        const a = [...st.rows].find(([, r]) => r === i + 2)?.[0];
        return [a ? s.next[a]! : ""];
      })];
      // The old comps go on a hidden tab first, so a shuffle can always be undone by hand.
      const backup = `Comps before ${meta}`;
      if (!tabs.includes(backup)) { await sheet.addTab(backup, true, 200, 7); tabs.push(backup); }
      await sheet.setValues(`'${backup}'!A1`, old);
      const body = s.comps.map((c) => [c.map, c.name, ...c.agents]);
      const blank = Array.from({ length: Math.max(0, old.length - 1 - body.length) }, () => Array(7).fill(""));
      await sheet.setMany([
        { range: "Comps!A1", values: [["Map", "Comp", "1", "2", "3", "4", "5"], ...body, ...blank] },
        { range: `'${STRENGTH_TAB}'!${col}1`, values: strengthCol },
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
