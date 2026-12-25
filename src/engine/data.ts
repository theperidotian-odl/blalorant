// Reads everything the match engine needs from the Command Center: the Players tab and the Comps tab.
// Columns are found by their header text, so adding or moving a column in the sheet does not break the job.
import type { SheetsApi } from "../sheet/api.js";
import { loadItems, withItem } from "../items.js";
import { readNames, renameMap } from "../names.js";
import { makeNations, NATIONS_TAB, nationalsOn, parseNations } from "../nationals.js";
import { AGENTS, DEFAULT_CLOCK, type Clock, type Comp, type League, type Player } from "./types.js";

function num(text: string | undefined, fallback = 0): number {
  const t = (text ?? "").trim().replace(/,/g, "");
  if (t === "") return fallback;
  const n = Number(t);
  return Number.isFinite(n) ? n : fallback;
}

const norm = (s: string) => s.trim().toLowerCase();

/** Players tab: Player, Team, Nationality, Level, Valley, Peak, then one column per agent (Current Stat). */
export function parsePlayers(rows: string[][]): Player[] {
  const [head = [], ...body] = rows;
  const h = head.map(norm);
  const col = (...names: string[]) => h.findIndex((x) => names.includes(x));
  const c = { name: col("player", "name"), team: col("team", "national team"), nation: col("nationality", "nation"), level: col("level"), valley: col("valley"), peak: col("peak"), item: col("equipped item") };
  const missing = (["name", "team", "valley", "peak"] as const).filter((k) => c[k] < 0);
  if (missing.length) throw new Error(`The Players tab has no column called: ${missing.join(", ")}`);
  const agentCols = AGENTS.map((a) => [a, h.indexOf(norm(a))] as const).filter(([, i]) => i >= 0);
  if (!agentCols.length) throw new Error("The Players tab has no agent columns (Jett, Raze, ...).");
  return body.filter((r) => (r[c.name] ?? "").trim()).map((r) => {
    const valley = num(r[c.valley], 1), peak = num(r[c.peak], 1);
    const stats: Record<string, number> = {};
    for (const [a, i] of agentCols) stats[a] = num(r[i]);
    return {
      name: r[c.name]!.trim(), team: (r[c.team] ?? "").trim(), nation: c.nation >= 0 ? (r[c.nation] ?? "").trim() : "",
      level: c.level >= 0 ? num(r[c.level]) : 0, valley: Math.min(valley, peak), peak: Math.max(valley, peak), stats,
      ...(c.item >= 0 && (r[c.item] ?? "").trim() ? { item: r[c.item]!.trim() } : {}),
    };
  });
}

/** Comps tab: Map, Comp, then the five agents (the same layout as the ODL sheet's MapComps tab). */
export function parseComps(rows: string[][]): Comp[] {
  const out: Comp[] = [];
  const known = new Map(AGENTS.map((a) => [norm(a), a as string]));
  rows.slice(1).forEach((r, i) => {
    const [map = "", name = "", ...rest] = r.map((x) => (x ?? "").trim());
    if (!map) return;
    const agents = rest.slice(0, 5).filter(Boolean);
    if (agents.length !== 5) throw new Error(`Comps tab row ${i + 2} (${map}) needs five agents.`);
    const bad = agents.filter((a) => !known.has(norm(a)));
    if (bad.length) throw new Error(`Comps tab row ${i + 2} (${map}): unknown agent ${bad.join(", ")}.`);
    out.push({ map, name: name || `Comp ${out.filter((c) => c.map === map).length + 1}`, agents: agents.map((a) => known.get(norm(a))!) });
  });
  return out;
}

/** Settings tab: Setting (A) and Value (B). Unknown or blank settings keep their defaults. */
export function parseSettings(rows: string[][]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const r of rows) { const k = norm(r[0] ?? ""); if (k) out[k] = (r[1] ?? "").trim(); }
  return out;
}

export function clockFrom(settings: Record<string, string>): Clock {
  const pos = (k: string, d: number) => { const n = num(settings[k], d); return n > 0 ? n : d; };
  return { roundSec: pos("round seconds", DEFAULT_CLOCK.roundSec), breakSec: pos("break seconds", DEFAULT_CLOCK.breakSec), vetoSec: pos("veto seconds", DEFAULT_CLOCK.vetoSec) };
}

/** Players pulled from packs (Pack Players tab, written by the Command Center's "Give packs" menu) join the Players tab.
 *  A pulled player's Team is a team name, or "Free Agent" (on no team, so they never play until signed). */
export function mergePlayers(base: Player[], packs: Player[]): Player[] {
  const seen = new Set(base.map((p) => p.name));
  return [...base, ...packs.filter((p) => !seen.has(p.name) && (seen.add(p.name), true))];
}

export async function loadLeague(sheet: SheetsApi): Promise<League> {
  const settings = await loadSettings(sheet);
  const [players, comps, packs, book, nations] = await Promise.all([
    sheet.getValues("Players!A1:BZ2000"), sheet.getValues("Comps!A1:G200"), sheet.getValues("'Pack Players'!A1:CZ3000").catch(() => [] as string[][]),
    loadItems(sheet, settings), nationalsOn(settings) ? sheet.getValues(`'${NATIONS_TAB}'!A1:Z200`).catch(() => [] as string[][]) : null,
  ]);
  const c = parseComps(comps);
  const all = mergePlayers(parsePlayers(players), packs.length > 1 ? parsePlayers(packs) : []);
  const withItems = all.map((p) => withItem(p, book));
  return { players: withItems, comps: c, maps: [...new Set(c.map((x) => x.map))], ...(book ? { book } : {}),
    ...(nations ? { nations: makeNations(parseNations(nations), withItems, c, renameMap(readNames(), packs)) } : {}) };
}

export async function loadSettings(sheet: SheetsApi): Promise<Record<string, string>> {
  return parseSettings(await sheet.getValues("Settings!A1:B100").catch(() => [] as string[][]));
}
