// Items and team traits (Peridot 12/24). Everything here comes from the Command Center and does nothing until Settings
// "Items and traits" is On.
//
// Equipment tab: Item | Tag 1 | Tag 2 | Tag 3 | Proficiency | Growth rate | Description | Problems. A player holds one item
// (Pack Players "Equipped item"). A bonus cell lists targets with a number, e.g. "Jett +2, Duelist +1, Recon Initiator -1":
// a target is an agent, a sub-role, a role, or All, and every target an agent falls under adds up.
//   Proficiency: added to the Current Stat, never above the player's level (as the ODL sheet's Player Stats caps it).
//   Growth rate: points added to the % chance of gaining proficiency at each level gained (src/levels.ts).
//
// Team Traits tab: Trait | Tiers | Description. A trait counts the team's players carrying an item with that tag; the same
// item on two players counts once, like duplicate champions in an autobattler. Each trait has its own tiers (e.g. "1, 2, 4"
// or "3, 5"). Traits have no effect on matches yet.
import type { SheetsApi } from "./sheet/api.js";
import { AGENTS, type Player } from "./engine/types.js";

/** Each agent's sub-role, as row 1 of the PGPv2 tab names it. The role is the sub-role's last word. */
export const SUBROLES: Record<string, readonly string[]> = {
  "Movement Duelist": ["Jett", "Raze", "Waylay", "Neon", "Hush"],
  "Tank Duelist": ["Reyna", "Phoenix", "Iso", "Yoru"],
  "Recon Initiator": ["Sova", "Fade"],
  "Catalyst Initiator": ["Breach", "Kayo", "Tejo"],
  "Hybrid Initiator": ["Skye", "Gekko"],
  "Captain Controller": ["Brimstone", "Astra", "Mikz"],
  "Fighter Controller": ["Omen", "Clove"],
  "Slicer Controller": ["Harbor", "Viper"],
  "Info Sentinel": ["Cypher", "Killjoy"],
  "Blockage Sentinel": ["Deadlock", "Sage", "Vyse"],
  "Gunslinger Sentinel": ["Chamber", "Veto"],
};

const norm = (s: string | undefined) => (s ?? "").trim().toLowerCase();

/** Target (lower case) -> the agents it covers. */
const TARGETS = new Map<string, string[]>([["all", [...AGENTS]]]);
for (const a of AGENTS) TARGETS.set(norm(a), [a]);
for (const [sub, agents] of Object.entries(SUBROLES)) {
  TARGETS.set(norm(sub), [...agents]);
  const role = norm(sub.split(" ").pop());
  TARGETS.set(role, [...(TARGETS.get(role) ?? []), ...agents]);
}

/** Agent -> the points added on that agent. */
export type Bonus = Record<string, number>;

/** "Jett +2, Duelist +1" -> {Jett: 3, Raze: 1, ...}. Parts that can't be read are left out and reported. */
export function parseBonus(text: string): { bonus: Bonus; problems: string[] } {
  const bonus: Bonus = {}, problems: string[] = [];
  for (const part of text.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean)) {
    const m = /^(.*?)\s*([+\-−–]?)\s*(\d+(?:\.\d+)?)\s*%?$/.exec(part);
    const agents = m ? TARGETS.get(norm(m[1]).replace(/\s+/g, " ")) : undefined;
    if (!m || !agents) { problems.push(`can't read "${part}"`); continue; }
    const n = Number(m[3]) * (m[2] && m[2] !== "+" ? -1 : 1);
    for (const a of agents) bonus[a] = (bonus[a] ?? 0) + n;
  }
  return { bonus, problems };
}

export interface Item { name: string; tags: string[]; prof: Bonus; growth: Bonus }
export interface Trait { name: string; /** Players needed for each tier, lowest first. */ tiers: number[] }
export interface ItemBook { items: Map<string, Item>; traits: Trait[] }

const column = (head: string[] | undefined, name: string) => (head ?? []).findIndex((h) => norm(h) === name);

/** The Equipment tab, plus what is wrong with each row ("" when nothing is), in the tab's row order. */
export function parseEquipment(rows: string[][], traits: Trait[]): { items: Map<string, Item>; problems: string[] } {
  const items = new Map<string, Item>(), problems: string[] = [], known = new Map(traits.map((t) => [norm(t.name), t.name]));
  const c = { name: column(rows[0], "item"), prof: column(rows[0], "proficiency"), growth: column(rows[0], "growth rate") };
  const tagCols = [1, 2, 3].map((n) => column(rows[0], `tag ${n}`)).filter((i) => i >= 0);
  if (c.name < 0) return { items, problems };
  for (const r of rows.slice(1)) {
    const name = (r[c.name] ?? "").trim(), bad: string[] = [];
    if (!name) { problems.push(""); continue; }
    if (items.has(norm(name))) { problems.push("this item is listed twice; only the first row counts"); continue; }
    const tags: string[] = [];
    for (const t of tagCols.map((i) => (r[i] ?? "").trim()).filter(Boolean)) {
      const k = known.get(norm(t));
      if (!k) bad.push(`"${t}" is not on the Team Traits tab`); else if (!tags.includes(k)) tags.push(k);
    }
    const p = parseBonus(c.prof >= 0 ? r[c.prof] ?? "" : ""), g = parseBonus(c.growth >= 0 ? r[c.growth] ?? "" : "");
    bad.push(...p.problems.map((x) => `Proficiency: ${x}`), ...g.problems.map((x) => `Growth rate: ${x}`));
    items.set(norm(name), { name, tags, prof: p.bonus, growth: g.bonus });
    problems.push(bad.join("; "));
  }
  return { items, problems };
}

/** The Team Traits tab. Tiers are whole numbers from 1 to 5 in any order; a trait with none can't turn on. */
export function parseTraits(rows: string[][]): Trait[] {
  const cN = column(rows[0], "trait"), cT = column(rows[0], "tiers"), out: Trait[] = [];
  if (cN < 0) return out;
  for (const r of rows.slice(1)) {
    const name = (r[cN] ?? "").trim();
    if (!name || out.some((t) => norm(t.name) === norm(name))) continue;
    const tiers = (cT >= 0 ? r[cT] ?? "" : "").split(/[^\d]+/).filter(Boolean).map(Number).filter((n) => n >= 1 && n <= 5);
    out.push({ name, tiers: [...new Set(tiers)].sort((a, b) => a - b) });
  }
  return out;
}

export const itemsOn = (settings: Record<string, string>) => /^on$/i.test(settings["items and traits"] ?? "");

/** The items and traits, or null while they are switched off (or the tabs don't exist). */
export async function loadItems(sheet: SheetsApi, settings: Record<string, string>): Promise<ItemBook | null> {
  if (!itemsOn(settings)) return null;
  const [eq, tr] = await Promise.all([sheet.getValues("Equipment!A1:Z2000"), sheet.getValues("'Team Traits'!A1:Z200")]);
  const traits = parseTraits(tr);
  return { items: parseEquipment(eq, traits).items, traits };
}

export const itemOf = (name: string | undefined, book: ItemBook | null | undefined): Item | undefined => (name ? book?.items.get(norm(name)) : undefined);

/** The player with their item's proficiency bonus: never below 0, never above their level. */
export function withItem(p: Player, book: ItemBook | null): Player {
  const it = itemOf(p.item, book);
  if (!it) return p;
  const stats = { ...p.stats };
  for (const [a, n] of Object.entries(it.prof)) {
    const v = Math.max(0, (stats[a] ?? 0) + n);
    // A base stat already at or over the level (or a player with no level on the sheet) is never pulled down by the cap.
    stats[a] = n > 0 && p.level > 0 ? Math.min(v, Math.max(p.level, stats[a] ?? 0)) : v;
  }
  return { ...p, stats };
}

export interface TeamTrait { n: string; /** Players (different items) carrying the tag. */ c: number; /** Active tier, 0 = not active yet. */ tier: number; tiers: number[] }

/** A team's traits: every tag its players carry, active ones first. */
export function teamTraits(players: Pick<Player, "item">[], book: ItemBook): TeamTrait[] {
  const worn = new Map<string, Item>();
  for (const p of players) { const it = itemOf(p.item, book); if (it) worn.set(norm(it.name), it); }
  return book.traits.map((t) => {
    const c = [...worn.values()].filter((it) => it.tags.includes(t.name)).length;
    return { n: t.name, c, tier: t.tiers.filter((n) => n <= c).length, tiers: t.tiers };
  }).filter((t) => t.c > 0).sort((a, b) => b.tier - a.tier || b.c - a.c || a.n.localeCompare(b.n));
}

const letter = (i: number): string => (i >= 26 ? letter(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + (i % 26));

/** Fills in the Equipment tab's Problems column (whether or not items are on), writing only when something changed. */
export async function checkEquipment(sheet: SheetsApi): Promise<boolean> {
  const tabs = await sheet.tabs();
  if (!tabs.includes("Equipment") || !tabs.includes("Team Traits")) return false;
  const [eq, tr] = await Promise.all([sheet.getValues("Equipment!A1:Z2000"), sheet.getValues("'Team Traits'!A1:Z200")]);
  const c = column(eq[0], "problems"), { problems } = parseEquipment(eq, parseTraits(tr));
  if (c < 0 || problems.every((p, i) => (eq[i + 1]?.[c] ?? "") === p)) return false;
  await sheet.setValues(`Equipment!${letter(c)}2`, problems.map((p) => [p]));
  return true;
}
export { letter as columnLetter };
