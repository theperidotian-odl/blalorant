// The Olympics standings post on Discord (Peridot 12/31): at 4:20 PM Eastern on every Olympics match day, once all of that
// day's matches are finished. Group days show the four group tables, quarterfinal and semifinal days the results and who
// plays next, the last day the medals. It waits in data/announce.json like any timed notice and the announce job sends it.
// Everything here comes from finished (frozen) results only.
import { easternToMs } from "./calendar.js";
import { loadAnnounce, saveAnnounce, SITE_URL, ANNOUNCE_FILE, type Embed } from "./discord.js";
import type { Official } from "./league.js";
import type { LiveMatch } from "./live.js";
import { olympics, type KoMatch, type Olympics, type Place } from "./olympics.js";
import type { BrandTeam } from "./teams.js";

const HOUR = 3600_000;
/** Queued this long before 4:20, so the announce job of that run can wait for the exact time (announce.ts NOTICE_WAIT). */
const EARLY = 6 * 60_000;
/** A day whose post could not be made by then (e.g. a match still not finished) is skipped. */
const LATE = 7 * HOUR;

const DATE = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
/** The Eastern date of a moment, YYYY-MM-DD. */
const etDate = (ms: number) => DATE.format(new Date(ms));
export const postTime = (date: string) => { const [y, m, d] = date.split("-").map(Number); return easternToMs(y!, m!, d!, 16, 20); };

function label(teams: BrandTeam[], id: string): string {
  const t = teams.find((x) => x.id === id);
  if (!t) return id;
  return `${t.emoji ? t.emoji + " " : ""}${t.name}`;
}
/** The nation with its manager in brackets, as in the draw posts; NPC nations show (NPC). */
function full(teams: BrandTeam[], id: string): string {
  const m = teams.find((x) => x.id === id)?.manager?.trim() ?? "";
  return label(teams, id) + (m ? ` (${/^npc$/i.test(m) ? "NPC" : m})` : "");
}
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");

function groupLines(o: Olympics, teams: BrandTeam[]): string {
  return o.groups.map((g) => `__**Group ${g.g}**__\n` + g.rows.map((r) =>
    `${r.pos}. ${r.pos <= 2 ? `**${full(teams, r.id)}**` : full(teams, r.id)} · ${r.w}–${r.l} · maps ${r.mw}–${r.ml} · rounds ${signed(r.rw - r.rl)}`).join("\n")).join("\n\n");
}
// Discord shows <t:...> in each reader's own time zone.
const when = (ms: number) => `<t:${Math.round(ms / 1000)}:f>`;
const side = (teams: BrandTeam[], p: Place) => (p.id ? label(teams, p.id) : p.ph);
const medal = (m: KoMatch) => (m.medal === "gold" ? "🥇 Gold: " : m.medal === "bronze" ? "🥉 Bronze: " : "");
const resultLine = (teams: BrandTeam[], m: KoMatch) => {
  const a = side(teams, m.a), b = side(teams, m.b);
  return `${medal(m)}${m.w === 1 ? `**${a}**` : a} ${m.wins![0]}–${m.wins![1]} ${m.w === 2 ? `**${b}**` : b}`;
};
const nextLine = (teams: BrandTeam[], m: KoMatch) => `${medal(m)}${side(teams, m.a)} vs ${side(teams, m.b)} · ${when(m.s)}`;

/** The post for one match day, or null when that day has no Olympics match or one of them isn't finished. */
export function standingsPost(date: string, sched: Official[], results: Map<string, LiveMatch>, teams: BrandTeam[], secret: string, siteUrl = SITE_URL): Embed | null {
  const o = olympics(sched, results, secret);
  if (!o) return null;
  const embed = (title: string, description: string): Embed => ({ author: { name: "Olympics" }, title, url: `${siteUrl}schedule.html?view=off`, description });
  const games = sched.filter((x) => x.comp === "Olympics" && /^group [a-d]\b/i.test(x.stage) && etDate(x.start) === date);
  if (games.length) {
    if (games.some((x) => !results.has(x.id))) return null;
    const n = /game (\d+)/i.exec(games[0]!.stage)?.[1];
    const done = o.groups.every((g) => g.done);
    let text = groupLines(o, teams);
    if (done) text += `\n\n__**Quarterfinals**__\n` + o.rounds[0]!.matches.map((m) => nextLine(teams, m)).join("\n");
    else text += "\n\nTop two in each group go through.";
    return embed(done ? "Final group standings" : n ? `Group standings after game ${n}` : "Group standings", text);
  }
  const i = o.rounds.findIndex((r) => r.matches.some((m) => etDate(m.s) === date));
  if (i < 0) return null;
  const round = o.rounds[i]!, next = o.rounds[i + 1];
  if (round.matches.some((m) => !m.w)) return null;
  if (next) {
    return embed(`${round.name} results`, round.matches.map((m) => resultLine(teams, m)).join("\n") +
      `\n\n__**${next.name}**__\n` + next.matches.map((m) => nextLine(teams, m)).join("\n"));
  }
  const gold = round.matches.find((m) => m.medal === "gold")!, bronze = round.matches.find((m) => m.medal === "bronze")!;
  const won = (m: KoMatch) => (m.w === 1 ? m.a : m.b).id!, lost = (m: KoMatch) => (m.w === 1 ? m.b : m.a).id!;
  return embed("Final standings", [`🥇 ${full(teams, won(gold))}`, `🥈 ${full(teams, lost(gold))}`, `🥉 ${full(teams, won(bronze))}`, `4. ${full(teams, lost(bronze))}`].join("\n") +
    "\n\n" + [gold, bronze].map((m) => resultLine(teams, m)).join("\n"));
}

/** Puts today's standings post in the queue once it is (nearly) 4:20 PM Eastern. True if it was added. */
export function queueStandings(now: number, sched: Official[], results: Map<string, LiveMatch>, teams: BrandTeam[], secret: string, file = ANNOUNCE_FILE): boolean {
  const date = etDate(now), at = postTime(date);
  if (now < at - EARLY || now >= at + LATE) return false;
  const id = `olympics-standings-${date}`, a = loadAnnounce(file);
  if (a.posted.includes(id) || a.notices.some((n) => n.id === id)) return false;
  const embed = standingsPost(date, sched, results, teams, secret);
  if (!embed) return false;
  a.notices.push({ id, at, text: "", embed });
  saveAnnounce(a, file);
  return true;
}
