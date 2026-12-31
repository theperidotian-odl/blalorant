// Discord match pings (Peridot 12/31). Each team has its own Discord role, and a manager's nation uses the same one.
//   - Role IDs: the "Discord role ID" column (plain text) on the Teams tab; on National Teams it follows the manager.
//   - Who wants them: the "Misc Survey" tab (latest answer per manager). No answer = no ping.
//   - Official matches only. 15 minutes before: one post per start time. After: mentions on the result post.
// Club match:   ⏰ @Dualarity vs @Elysium starts in 15 minutes · Competition, Stage
// Nation match: ⏰ Japan vs Spain starts in 15 minutes · Olympics, Group A (@TeamEsports @Elysium)
import { ANNOUNCE_FILE, loadAnnounce, saveAnnounce } from "./discord.js";
import type { Official } from "./league.js";
import { NATIONS_TAB } from "./nationals.js";
import type { SheetsApi } from "./sheet/api.js";
import type { BrandTeam } from "./teams.js";

export const SURVEY_TAB = "Misc Survey";
const LEAD = 15 * 60_000;
/** A reminder is queued this long before it is due; the job runs every 5 minutes, so one run always falls inside. */
const EARLY = 10 * 60_000;

export interface Pings {
  /** Role to mention for this team before its match / on its result, if its manager asked for that. */
  before(t: BrandTeam): string | undefined;
  after(t: BrandTeam): string | undefined;
}
export const NO_PINGS: Pings = { before: () => undefined, after: () => undefined };

const norm = (s: string | undefined) => (s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

/** Survey answers by manager (normalised name). A typed name may be a shortening ("Ginger" = GingerSmores) if only one
 *  manager starts with it. Later rows replace earlier ones. */
export function parseSurvey(rows: string[][], managers: string[], warn: (s: string) => void = () => {}) {
  const h = (rows[0] ?? []).map((x) => x.toLowerCase()), cName = h.findIndex((x) => x.trim() === "name"), cPing = h.findIndex((x) => x.includes("pinged"));
  const known = [...new Set(managers.map(norm).filter((m) => m && m !== "npc"))], out = new Map<string, { before: boolean; after: boolean }>();
  if (cName < 0 || cPing < 0) return out;
  for (const r of rows.slice(1)) {
    const typed = norm(r[cName]);
    if (!typed) continue;
    const starts = known.filter((m) => m.startsWith(typed)), who = known.includes(typed) ? typed : starts.length === 1 ? starts[0]! : "";
    if (!who) { warn(`${SURVEY_TAB}: no manager matches "${r[cName]}"; no pings for that answer.`); continue; }
    const a = r[cPing] ?? "";
    out.set(who, { before: /before/i.test(a), after: /ends/i.test(a) });
  }
  return out;
}

/** Team code -> role ID, from a tab with "Code" and "Discord role ID" columns. */
export function parseRoles(rows: string[][]): Map<string, string> {
  const h = (rows[0] ?? []).map((x) => x.trim().toLowerCase()), cCode = h.indexOf("code"), cRole = h.indexOf("discord role id");
  const out = new Map<string, string>();
  if (cCode < 0 || cRole < 0) return out;
  for (const r of rows.slice(1)) {
    const code = (r[cCode] ?? "").trim(), role = (r[cRole] ?? "").trim();
    if (code && /^\d{17,20}$/.test(role)) out.set(code, role);
  }
  return out;
}

export async function loadPings(sheet: SheetsApi, teams: BrandTeam[], warn: (s: string) => void = () => {}): Promise<Pings> {
  const read = (range: string) => sheet.getValues(range).catch(() => [] as string[][]);
  const [clubs, nations, survey] = await Promise.all([read("Teams!A1:Z200"), read(`'${NATIONS_TAB}'!A1:Z200`), read(`'${SURVEY_TAB}'!A1:Z500`)]);
  const roles = new Map([...parseRoles(clubs), ...parseRoles(nations)]);
  const prefs = parseSurvey(survey, teams.map((t) => t.manager ?? ""), warn);
  const get = (k: "before" | "after") => (t: BrandTeam) => (prefs.get(norm(t.manager))?.[k] ? roles.get(t.id) : undefined);
  return { before: get("before"), after: get("after") };
}

const mention = (role: string) => `<@&${role}>`;

/** The post for all the official matches that start at one time. */
export function reminderText(matches: Official[], pings: Pings, minutes: number): { text: string; roles: string[] } {
  const roles = new Set<string>();
  const role = (t: BrandTeam) => { const r = pings.before(t); if (r) roles.add(r); return r; };
  const lines = matches.map((m) => {
    const nation = !!(m.t1.national || m.t2.national), ids = [m.t1, m.t2].map(role);
    const name = (t: BrandTeam, i: number) => (!nation && ids[i] ? mention(ids[i]!) : t.name);
    const tail = nation && ids.some(Boolean) ? ` (${[...new Set(ids.filter((x): x is string => !!x))].map(mention).join(" ")})` : "";
    // Peridot's wording is "Olympics, Group A": the schedule's ", game 2" is left off.
    const where = [m.comp, m.stage.replace(/,\s*game \d+$/i, "")].filter(Boolean).join(", ");
    return `⏰ ${name(m.t1, 0)} vs ${name(m.t2, 1)} starts in ${minutes} minute${minutes === 1 ? "" : "s"}${where ? ` · ${where}` : ""}${tail}`;
  });
  return { text: lines.join("\n"), roles: [...roles] };
}

/** Queues the reminder for each start time that is nearly 15 minutes away. True if one was added. */
export function queueReminders(now: number, sched: Official[], pings: Pings, file = ANNOUNCE_FILE): boolean {
  const byStart = new Map<number, Official[]>();
  for (const o of sched) if (o.start > now && o.start - LEAD <= now + EARLY) byStart.set(o.start, [...(byStart.get(o.start) ?? []), o]);
  if (!byStart.size) return false;
  const a = loadAnnounce(file);
  let added = false;
  for (const [start, matches] of byStart) {
    const id = `ping-${new Date(start).toISOString().slice(0, 16)}`, at = start - LEAD;
    if (a.posted.includes(id) || a.notices.some((n) => n.id === id)) continue;
    // Normally 15; fewer only if the match was put on the sheet (or the job ran) late.
    const minutes = Math.max(1, Math.round((start - Math.max(now, at)) / 60_000));
    a.notices.push({ id, at, ...reminderText(matches, pings, minutes) });
    added = true;
  }
  if (added) saveAnnounce(a, file);
  return added;
}
