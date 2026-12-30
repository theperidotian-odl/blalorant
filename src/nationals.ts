// National teams (Peridot 12/25), next to the clubs. A player keeps their club (the Team column on Pack Players) and also
// belongs to the national team of their nationality, free agents included. Off unless Settings "National teams" is On.
//
// National Teams tab: Code | Nation | Emoji | Primary | Secondary | Region | Manager | Player 1 ... Player 5 | Status | On Rosters.
//   Manager: the same name as a club's Manager on the Teams tab, so that manager's code opens both teams (Nationals.gs).
//   Player 1-5: the five who play. The manager picks them on My Team, or the commissioner types them here. Places left
//   blank, or naming someone who isn't of that nationality, go to the players who make the strongest five. NPC nations are
//   left blank, so they always play their strongest five.
//   An automatic five is never shown ahead of a match, to a manager or on the site (Peridot 12/26: don't suggest one).
//   Status: filled in by the match job.
//   On Rosters: "Yes" lists the nation on Team Rosters without a human manager; blank = only with one (Peridot 12/26).
// A nation with fewer than five players can't play. A match locks its five when it locks (src/locks.ts).
import { bestFit, combos } from "./engine/match.js";
import type { Comp, League, Player } from "./engine/types.js";
import type { SheetsApi } from "./sheet/api.js";
import { HEX, type BrandTeam } from "./teams.js";

export const NATIONS_TAB = "National Teams";
const FIVE = 5;
/** The strongest five are looked for among this many of a nation's players at most, so a big nation stays quick to work out. */
const SHORTLIST = 10;

export interface NationRow { team: BrandTeam; picks: string[]; listed: boolean }
export interface Nation {
  team: BrandTeam;
  /** Everyone of the nationality, in the order of the player tabs. */
  pool: string[];
  /** The players who play (all of the pool while there are fewer than five). */
  five: string[];
  /** True when the five may be shown: all picked by hand, or the nation has no more than five players. */
  shown: boolean;
  /** How many of the five were picked by hand. */
  picked: number;
  /** Shown on Team Rosters: it has a human manager, or "On Rosters" says Yes. */
  listed: boolean;
  /** Names in the Player columns that aren't players of this nationality. */
  unknown: string[];
}

const norm = (s: string | undefined) => (s ?? "").trim().toLowerCase();
export const nationalsOn = (settings: Record<string, string>) => /^on$/i.test(settings["national teams"] ?? "");

export function parseNations(rows: string[][]): NationRow[] {
  const h = (rows[0] ?? []).map(norm), col = (n: string) => h.indexOf(n), out: NationRow[] = [];
  const cPicks = h.map((x, i) => (/^player \d+$/.test(x) ? i : -1)).filter((i) => i >= 0);
  if (col("code") < 0 || col("nation") < 0) return out;
  for (const r of rows.slice(1)) {
    const at = (n: string) => (col(n) >= 0 ? (r[col(n)] ?? "").trim() : ""), colour = (n: string) => (HEX.test(at(n)) ? at(n).toUpperCase() : "");
    const id = at("code"), name = at("nation");
    if (!id || !name || out.some((n) => n.team.id === id || norm(n.team.name) === norm(name))) continue;
    out.push({
      team: { id, name, emoji: at("emoji"), primary: colour("primary"), secondary: colour("secondary"), competition: "", region: at("region"), ...(at("manager") ? { manager: at("manager") } : {}), national: true },
      listed: (at("manager") !== "" && norm(at("manager")) !== "npc") || /^yes$/i.test(at("on rosters")),
      picks: cPicks.map((i) => (r[i] ?? "").trim()).filter(Boolean),
    });
  }
  return out;
}

/** The five with the most proficiency over all the maps, each map on its best comp, as the engine plays them. Everyone in
 *  `must` is in it. */
export function strongestFive(pool: Player[], must: Player[], comps: Comp[]): Player[] {
  if (pool.length <= FIVE || must.length >= FIVE) return must.length >= FIVE ? must.slice(0, FIVE) : pool;
  const top = (p: Player) => Object.values(p.stats).sort((a, b) => b - a).slice(0, FIVE).reduce((a, b) => a + b, 0);
  const rest = pool.filter((p) => !must.includes(p)).map((p) => [p, top(p)] as const).sort((a, b) => b[1] - a[1]).slice(0, SHORTLIST - must.length).map(([p]) => p);
  const maps = [...new Set(comps.map((c) => c.map))];
  const score = (five: Player[]) => maps.reduce((sum, m) => sum + Math.max(...comps.filter((c) => c.map === m).map((c) => bestFit(five, c).score)), 0);
  let best: Player[] = [], bestScore = -Infinity;
  for (const more of combos(rest, FIVE - must.length)) {
    const five = [...must, ...more], s = score(five);
    if (s > bestScore) { best = five; bestScore = s; }
  }
  return best;
}

/** `renames`: old name -> current name (src/names.ts), so a pick survives the player being renamed. */
export function makeNations(rows: NationRow[], players: Player[], comps: Comp[], renames: Map<string, string> = new Map()): Nation[] {
  return rows.map(({ team, picks, listed }) => {
    const pool = players.filter((p) => norm(p.nation) === norm(team.name)), must: Player[] = [], unknown: string[] = [];
    for (const n of picks) {
      const p = pool.find((x) => norm(x.name) === norm(n)) ?? pool.find((x) => x.name === renames.get(n));
      if (!p) unknown.push(n); else if (!must.includes(p) && must.length < FIVE) must.push(p);
    }
    const five = strongestFive(pool, must, comps);
    return { team, pool: pool.map((p) => p.name), five: pool.filter((p) => five.includes(p)).map((p) => p.name), shown: must.length === FIVE || pool.length <= FIVE, picked: must.length, listed, unknown };
  });
}

/** The clubs plus the national teams, for looking a team up by code or name. A nation can't share a code or name with a club. */
export function withNations(clubs: BrandTeam[], league: League, warn: (s: string) => void = () => {}): BrandTeam[] {
  const ok = (league.nations ?? []).map((n) => n.team).filter((t) => {
    const clash = clubs.some((c) => norm(c.id) === norm(t.id) || norm(c.name) === norm(t.name));
    if (clash) warn(`${NATIONS_TAB}: ${t.name} (${t.id}) has the same code or name as a club; it was left out.`);
    return !clash;
  });
  return [...clubs, ...ok];
}

export function nationStatus(n: Nation, clubs: BrandTeam[]): string {
  const out: string[] = [], c = n.pool.length, m = n.team.manager ?? "";
  if (clubs.some((t) => norm(t.id) === norm(n.team.id) || norm(t.name) === norm(n.team.name))) return "Problem: a club already has this code or name";
  out.push(`${c} player${c === 1 ? "" : "s"}`);
  if (c < FIVE) out.push(`needs ${FIVE - c} more to play`);
  else out.push(n.picked === FIVE ? "five picked" : n.picked ? `${n.picked} picked, the rest automatic` : m && norm(m) !== "npc" ? "no five picked yet" : "automatic five");
  if (m && norm(m) !== "npc" && !clubs.some((t) => norm(t.manager) === norm(m))) out.push(`Problem: no club on the Teams tab has the manager "${m}"`);
  if (n.unknown.length) out.push(`Problem: not ${n.team.name} players: ${n.unknown.join(", ")}`);
  return out.join(" · ");
}

/** Fills in the tab's Status column, writing only when something changed. Also writes a pick saved under a player's
 *  old name (`renames`: old name -> current name) back as the current name, since My Team's script only knows current
 *  names (Peridot 12/30). */
export async function checkNations(sheet: SheetsApi, league: League, clubs: BrandTeam[], renames: Map<string, string> = new Map()): Promise<boolean> {
  if (!league.nations) return false;
  const rows = await sheet.getValues(`'${NATIONS_TAB}'!A1:Z200`), h = (rows[0] ?? []).map(norm), cS = h.indexOf("status"), cC = h.indexOf("code");
  if (cS < 0 || cC < 0 || cS > 25) return false;
  const cPicks = h.map((x, i) => (/^player \d+$/.test(x) && i <= 25 ? i : -1)).filter((i) => i >= 0);
  for (let r = 1; r < rows.length; r++) {
    const n = league.nations.find((x) => x.team.id === (rows[r]![cC] ?? "").trim());
    if (!n) continue;
    for (const c of cPicks) {
      const v = (rows[r]![c] ?? "").trim(), cur = renames.get(v);
      if (v && cur && !n.pool.some((p) => norm(p) === norm(v)) && n.pool.includes(cur)) {
        await sheet.setValues(`'${NATIONS_TAB}'!${String.fromCharCode(65 + c)}${r + 1}`, [[cur]]);
        rows[r]![c] = cur;
      }
    }
  }
  const want = rows.slice(1).map((r) => { const n = league.nations!.find((x) => x.team.id === (r[cC] ?? "").trim()); return n ? nationStatus(n, clubs) : (r[cC] ?? "").trim() ? "Problem: this row needs a nation, and a code and name no other row has" : ""; });
  if (!want.length || want.every((s, i) => (rows[i + 1]![cS] ?? "") === s)) return false;
  await sheet.setValues(`'${NATIONS_TAB}'!${String.fromCharCode(65 + cS)}2`, want.map((s) => [s]));
  return true;
}
