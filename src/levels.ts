// Level-ups (Peridot 12/24). The Command Center's Level Ups tab lists them; the match job carries each one out at its time:
//   When (ET) | Who | To level | Post at (ET) | Discord post | Status
// Who: All (every player, free agents included), Free agents, a team (name or code) or a player; several with commas.
// The job fills in Status. A row whose Status starts with "Done" is never run again; clear nothing, add a new row instead.
//
// The roll is the ODL sheet's LevelUp.gs: for each level gained, every agent gets one roll, with the player's growth rate
// on that agent as the % chance of +1, and proficiency can't rise above the level being reached. The growth rate includes
// the bonus of the item the player has equipped at that moment, while items are on.
//
// Every player's numbers before and after go on the hidden Level Up Log tab first. Then the new levels, XP, proficiency and
// the row's Status are written in one single request, so a run that breaks off can never level anyone twice.
import { parseWhen, easternToMs } from "./calendar.js";
import { AGENTS } from "./engine/types.js";
import { columnLetter, itemOf, loadItems, type ItemBook } from "./items.js";
import { loadAnnounce, saveAnnounce } from "./discord.js";
import { makeRng, type Rng } from "./rng.js";
import type { SheetsApi } from "./sheet/api.js";
import type { BrandTeam } from "./teams.js";

export const LEVELS_TAB = "Level Ups", LOG_TAB = "Level Up Log";
export const XP_PER_LEVEL = 100;
const MAX_LEVEL = 200, HOUR = 3600_000;

/** One player from level `from` to level `to`: the new proficiency on each agent (the order of `stats`). */
export function levelStats(stats: number[], rates: number[], from: number, to: number, rng: Rng): number[] {
  const out = stats.slice();
  for (let level = from + 1; level <= to; level++) {
    for (let i = 0; i < out.length; i++) {
      const hit = rng() * 100 < rates[i]!; // always draw, so one agent's cap never changes another agent's roll
      if (hit && out[i]! < level) out[i]!++;
    }
  }
  return out;
}

export interface LevelEvent { row: number; id: string; at: number | null; who: string; to: number; postAt: number | null; text: string; status: string }

const when = (s: string): number | null => { const w = parseWhen(s); return w ? easternToMs(...w) : null; };

export function parseLevelEvents(rows: string[][]): LevelEvent[] {
  const h = (rows[0] ?? []).map((x) => x.trim().toLowerCase()), col = (n: string) => h.findIndex((x) => x.startsWith(n));
  const c = { at: col("when"), who: col("who"), to: col("to level"), postAt: col("post at"), text: col("discord post"), status: col("status") };
  if (Object.values(c).some((i) => i < 0)) return [];
  return rows.slice(1).flatMap((r, i) => {
    const v = (k: keyof typeof c) => (r[c[k]] ?? "").trim();
    if (!v("at") && !v("who") && !v("to")) return [];
    const at = when(v("at"));
    return [{ row: i + 2, id: `level-${v("at")}-${v("who")}-${v("to")}`.replace(/[^A-Za-z0-9]+/g, "-").toLowerCase(), at, who: v("who"), to: Number(v("to")), postAt: v("postAt") ? when(v("postAt")) : at, text: v("text"), status: v("status") }];
  });
}

const statusCell = (rows: string[][], row: number) => `'${LEVELS_TAB}'!${columnLetter(rows[0]!.findIndex((x) => x.trim().toLowerCase().startsWith("status")))}${row}`;
const isDone = (e: LevelEvent) => /^done/i.test(e.status);

/** Which Pack Players rows an event is for, or a plain-English problem. */
function chosen(who: string, players: { row: number; name: string; team: string }[], teams: BrandTeam[]): { rows: Set<number>; problem?: string } {
  const rows = new Set<number>(), n = (s: string) => s.trim().toLowerCase();
  const add = (f: (p: { name: string; team: string }) => boolean) => { const hit = players.filter(f); hit.forEach((p) => rows.add(p.row)); return hit.length > 0; };
  // A whole-cell match first, so a team or player whose name has a comma still works.
  const one = (w: string): boolean => {
    if (/^(all|everyone|all players)$/i.test(w)) return add(() => true);
    if (/^free agents?$/i.test(w)) { add((p) => /^free\s*agents?$/i.test(p.team)); return true; }
    const t = teams.find((x) => n(x.id) === n(w) || n(x.name) === n(w));
    return t ? add((p) => p.team === t.name) : add((p) => n(p.name) === n(w));
  };
  if (one(who.trim())) return { rows };
  for (const w of who.split(",").map((x) => x.trim()).filter(Boolean)) if (!one(w)) return { rows, problem: `no team or player called "${w}"` };
  return rows.size ? { rows } : { rows, problem: "Who is empty" };
}

interface Plan { data: { range: string; values: (string | number)[][] }[]; log: (string | number)[][]; count: number }

/** Works out one event against the Pack Players tab. Nothing is written here. */
export function planEvent(e: LevelEvent, packs: string[][], teams: BrandTeam[], book: ItemBook | null, secret: string): Plan {
  const h = (packs[0] ?? []).map((x) => x.trim().toLowerCase()), col = (n: string) => {
    const i = h.indexOf(n.toLowerCase()); if (i < 0) throw new Error(`the Pack Players tab has no "${n}" column`); return i;
  };
  const cP = col("Player"), cT = col("Team"), cL = col("Level"), cX = col("XP"), cI = col("Equipped item");
  const cA = AGENTS.map((a) => col(a)), cG = AGENTS.map((a) => col(`GR ${a}`));
  if (cX !== cL + 1 || cA.some((c, i) => c !== cA[0]! + i)) throw new Error("the Pack Players columns have moved (XP must follow Level, and the agents must stay in order)");
  const players = packs.slice(1).map((r, i) => ({ row: i + 2, name: (r[cP] ?? "").trim(), team: (r[cT] ?? "").trim(), r })).filter((p) => p.name);
  const { rows, problem } = chosen(e.who, players, teams);
  if (problem) throw new Error(problem);
  const num = (r: string[], c: number, what: string, name: string) => {
    const t = (r[c] ?? "").trim().replace(/,/g, ""), n = Number(t);
    if (!t || !Number.isFinite(n)) throw new Error(`${name} has no number under ${what} on Pack Players`);
    return n;
  };
  const plan: Plan = { data: [], log: [], count: 0 };
  for (const p of players.filter((x) => rows.has(x.row))) {
    const from = num(p.r, cL, "Level", p.name), xp = num(p.r, cX, "XP", p.name);
    if (from >= e.to) continue;
    const stats = cA.map((c, i) => num(p.r, c, AGENTS[i]!, p.name)), extra = itemOf(p.r[cI], book)?.growth ?? {};
    const rates = cG.map((c, i) => num(p.r, c, `GR ${AGENTS[i]}`, p.name) + (extra[AGENTS[i]!] ?? 0));
    const next = levelStats(stats, rates, from, e.to, makeRng(`${secret}|${e.id}|${p.name}`));
    plan.data.push({ range: `'Pack Players'!${columnLetter(cL)}${p.row}:${columnLetter(cX)}${p.row}`, values: [[e.to, Math.max(xp, e.to * XP_PER_LEVEL)]] },
      { range: `'Pack Players'!${columnLetter(cA[0]!)}${p.row}:${columnLetter(cA[cA.length - 1]!)}${p.row}`, values: [next] });
    plan.log.push([e.id, p.name, p.team, from, e.to, ...stats, ...next]);
    plan.count++;
  }
  return plan;
}

/** Carries out every level-up that is due. Returns true if the announcement ledger changed. */
export async function runLevelUps(sheet: SheetsApi, teams: BrandTeam[], settings: Record<string, string>, secret: string, now: number, warnings: string[]): Promise<boolean> {
  const tabs = await sheet.tabs();
  if (!tabs.includes(LEVELS_TAB)) return false;
  const rows = await sheet.getValues(`'${LEVELS_TAB}'!A1:Z500`), events = parseLevelEvents(rows);
  for (const e of events.filter((x) => !isDone(x)).sort((a, b) => (a.at ?? 0) - (b.at ?? 0))) {
    if (e.at !== null && e.at > now) continue;
    try {
      if (e.at === null) throw new Error("When is not a date and time, e.g. 2026-12-25 5:45 AM");
      if (!Number.isInteger(e.to) || e.to < 1 || e.to > MAX_LEVEL) throw new Error(`To level must be a whole number from 1 to ${MAX_LEVEL}`);
      // Read again for each event: the one before may have changed the same players.
      const plan = planEvent(e, await sheet.getValues("'Pack Players'!A1:CZ3000"), teams, await loadItems(sheet, settings), secret);
      if (plan.count) await writeLog(sheet, tabs, e.id, plan.log);
      const status = `Done: ${plan.count} player${plan.count === 1 ? "" : "s"} leveled up`;
      await sheet.setMany([...plan.data, { range: statusCell(rows, e.row), values: [[status]] }]);
      e.status = status;
    } catch (err) {
      const status = `Problem: ${err instanceof Error ? err.message : String(err)}`;
      // The Actions log is public, so it only says where to look.
      warnings.push(`Level Ups row ${e.row} could not be carried out; see its Status on the Command Center.`);
      if (e.status !== status) await sheet.setValues(statusCell(rows, e.row), [[status.slice(0, 300)]]).catch(() => {});
    }
  }
  return queueNotices(events, now);
}

async function writeLog(sheet: SheetsApi, tabs: string[], id: string, log: (string | number)[][]): Promise<void> {
  if (!tabs.includes(LOG_TAB)) {
    await sheet.addTab(LOG_TAB, true, 5000, 5 + 2 * AGENTS.length);
    await sheet.setValues(`'${LOG_TAB}'!A1`, [["Level-up", "Player", "Team", "From level", "To level", ...AGENTS.map((a) => `${a} before`), ...AGENTS.map((a) => `${a} after`)]]);
    tabs.push(LOG_TAB);
  }
  // A run that broke off before the players were written left its rows here: write over them.
  const have = await sheet.getValues(`'${LOG_TAB}'!A1:A5000`), first = have.findIndex((r) => r[0] === id);
  await sheet.setValues(`'${LOG_TAB}'!A${(first > 0 ? first : have.length) + 1}`, log);
}

/** Queues the Discord post of every level-up that is done, once. Worked out from the sheet on each run, so a post isn't
 *  lost if a run breaks off after the level-up. Posts more than a day late are dropped. */
function queueNotices(events: LevelEvent[], now: number): boolean {
  const a = loadAnnounce();
  let added = false;
  for (const e of events) {
    if (!isDone(e) || !e.text || e.postAt === null || e.postAt < now - 24 * HOUR) continue;
    if (a.posted.includes(e.id) || a.notices.some((n) => n.id === e.id)) continue;
    a.notices.push({ id: e.id, at: e.postAt, text: e.text }); added = true;
  }
  if (added) saveAnnounce(a);
  return added;
}
