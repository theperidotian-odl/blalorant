// Discord posts, as on IDAHO: one post per finished OFFICIAL match (never exhibitions).
//
// When the match job freezes a finished match it queues a ResultPost (queueResult): only what is public by then (teams, the
// maps and their round scores). Posts wait in data/announce.json until the announce job (src/announce.ts) has sent them,
// oldest first; each moves to "posted" only once Discord has accepted it, so nothing is posted twice.
// The webhook address is read only from DISCORD_WEBHOOK_URL and is never printed, logged or written anywhere.
//
// The post: top line "Competition · Stage", title "🇬🇭 Ghana 2–1 England 🏴" (team 1 first) linked to the match's recap page,
// one line per map ("1️⃣ Haven: GHA 13–9"), then the MVP (winning team, best average R rating), the edge in the winner's colour.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { Official } from "./league.js";
import type { LiveMatch } from "./live.js";
import { rRatings } from "./ratings.js";
import type { BrandTeam } from "./teams.js";

export const ANNOUNCE_FILE = "data/announce.json";
export const SITE_URL = "https://theperidotian-odl.github.io/blalorant/";

export interface PostTeam { id: string; name: string; emoji: string; colour?: string }
export interface ResultPost {
  id: string; endMs: number; competition: string; stage: string;
  t1: PostTeam; t2: PostTeam; w: 1 | 2; wins: [number, number];
  maps: { map: string; w: 1 | 2; sc: [number, number] }[];
  /** MVP (Peridot 12/21): the winning team's player with the highest average R rating over the maps they played. */
  mvp?: { name: string; agents: string[]; r: number; maps: number };
  /** Every player's R rating on each map played (null = didn't play it) and their average, per team, best first. */
  ratings?: [PostRating[], PostRating[]];
  /** Pick/ban in veto order: [team 1|2 (0 = decider), action, map]. */
  veto?: [number, string, string][];
  /** Role IDs to mention on this result (src/pings.ts). */
  pings?: string[];
}
/** Map emoji (Peridot 12/22). */
export const MAP_EMOJI: Record<string, string> = { Lotus: "🪷", Haven: "🛕", Sunset: "🌇", Bind: "🏜\uFE0F", Summit: "🏔\uFE0F", Corrode: "🧂", Abyss: "🕳\uFE0F",
  // Claude's picks for maps not yet in the pool (12/29, open question for Peridot).
  Ascent: "🏛\uFE0F", Split: "🏙\uFE0F", Icebox: "🧊", Breeze: "🏝\uFE0F", Fracture: "⚡", Pearl: "🦪" };
const mapLbl = (m: string) => (MAP_EMOJI[m] ? MAP_EMOJI[m] + " " : "") + m;
export interface PostRating { name: string; avg: number; maps: (number | null)[] }
/** A plain message with a time, e.g. the text of a level-up. */
export interface Notice { id: string; at: number; text: string; /** A card instead of (or with) the text. */ embed?: Embed; roles?: string[] }
export interface AnnounceFile { queue: ResultPost[]; posted: string[]; notices: Notice[] }

export function loadAnnounce(file = ANNOUNCE_FILE): AnnounceFile {
  if (!existsSync(file)) return { queue: [], posted: [], notices: [] };
  const j = JSON.parse(readFileSync(file, "utf8")) as Partial<AnnounceFile>;
  return { queue: j.queue ?? [], posted: j.posted ?? [], notices: j.notices ?? [] };
}
export function saveAnnounce(a: AnnounceFile, file = ANNOUNCE_FILE): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, JSON.stringify(a, null, 1) + "\n");
  renameSync(`${file}.tmp`, file);
}

export function postTeam(t: BrandTeam | undefined, id: string, name: string): PostTeam {
  return { id, name: t?.name ?? name, emoji: t?.emoji ?? "", ...(t?.primary ? { colour: t.primary } : {}) };
}

/** MVP: on the winning team, the highest average R rating (see rRatings) over the maps
 *  played; a tie goes to the higher best-map R rating, then the name. */
export function mvpOf(m: LiveMatch): ResultPost["mvp"] {
  const by = new Map<string, { sum: number; n: number; best: number; agents: string[] }>();
  for (const x of m.m) {
    const [r1, r2] = rRatings(x), r = m.w === 1 ? r1 : r2, l = m.w === 1 ? x.l1 : x.l2;
    l.forEach(([name, agent], i) => {
      const v = r[i]; if (typeof v !== "number" || !Number.isFinite(v)) return;
      const e = by.get(name) ?? { sum: 0, n: 0, best: 0, agents: [] };
      e.sum += v; e.n++; e.best = Math.max(e.best, v); if (!e.agents.includes(agent)) e.agents.push(agent);
      by.set(name, e);
    });
  }
  const list = [...by].map(([name, e]) => ({ name, avg: e.sum / e.n, best: e.best, e }));
  list.sort((a, b) => b.avg - a.avg || b.best - a.best || a.name.localeCompare(b.name));
  const top = list[0];
  return top ? { name: top.name, agents: top.e.agents, r: Math.round(top.avg * 100) / 100, maps: top.e.n } : undefined;
}

/** R ratings for all ten players: one per map played (same as the site) plus each player's average over their maps. */
export function ratingsOf(m: LiveMatch): [PostRating[], PostRating[]] {
  const side = (k: 1 | 2): PostRating[] => {
    const by = new Map<string, (number | null)[]>();
    m.m.forEach((x, mi) => {
      const r = rRatings(x)[k - 1]!, l = k === 1 ? x.l1 : x.l2;
      l.forEach(([name], i) => {
        const v = r[i]; if (typeof v !== "number" || !Number.isFinite(v)) return;
        const row = by.get(name) ?? m.m.map(() => null); row[mi] = Math.round(v * 100) / 100; by.set(name, row);
      });
    });
    return [...by].map(([name, maps]) => { const ok = maps.filter((v): v is number => v !== null);
      return { name, maps, avg: Math.round((ok.reduce((a, b) => a + b, 0) / (ok.length || 1)) * 100) / 100 }; })
      .sort((a, b) => b.avg - a.avg || a.name.localeCompare(b.name));
  };
  return [side(1), side(2)];
}

export function resultPost(m: LiveMatch, o: Pick<Official, "comp" | "stage">, teams: BrandTeam[]): ResultPost {
  const find = (id: string) => teams.find((t) => t.id === id);
  return {
    id: m.k, endMs: m.e, competition: o.comp, stage: o.stage,
    t1: postTeam(find(m.t1.id), m.t1.id, m.t1.n), t2: postTeam(find(m.t2.id), m.t2.id, m.t2.n), w: m.w, wins: m.wins,
    maps: m.m.map((x) => ({ map: x.map, w: x.w, sc: x.sc })),
    ...(mvpOf(m) ? { mvp: mvpOf(m) } : {}),
    ratings: ratingsOf(m),
    ...(m.veto?.length ? { veto: m.veto.map(([t, a, map]) => [t, a, map] as [number, string, string]) } : {}),
  };
}

/** Adds a finished match to the queue (once). */
export function queueResult(m: LiveMatch, o: Pick<Official, "comp" | "stage">, teams: BrandTeam[], file = ANNOUNCE_FILE, pings: string[] = []): void {
  const a = loadAnnounce(file);
  if (a.posted.includes(m.k) || a.queue.some((p) => p.id === m.k)) return;
  a.queue.push({ ...resultPost(m, o, teams), ...(pings.length ? { pings } : {}) });
  saveAnnounce(a, file);
}

const NUM = ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣"];
export interface Embed { title: string; url?: string; description: string; color?: number; author?: { name: string } }

export function matchEmbed(p: ResultPost, siteUrl = SITE_URL, test = false): Embed {
  const lbl = (t: PostTeam) => `${t.emoji ? t.emoji + " " : ""}${t.name}`;
  const lines = p.maps.map((x, i) => `${NUM[i] ?? `${i + 1}.`} ${mapLbl(x.map)}: ${(x.w === 1 ? p.t1 : p.t2).id} ${Math.max(...x.sc)}–${Math.min(...x.sc)}`);
  const winner = p.w === 1 ? p.t1 : p.t2;
  const colour = winner.colour && /^#[0-9a-f]{6}$/i.test(winner.colour) ? parseInt(winner.colour.slice(1), 16) : undefined;
  const top = [p.competition, p.stage].filter(Boolean).join(" · ");
  if (p.veto?.length) {
    const who = (t: number) => (t === 1 ? p.t1.id : t === 2 ? p.t2.id : "");
    const step = ([t, a, map]: [number, string, string]) => a === "decider" ? `${mapLbl(map)} decider` : `${who(t)} ${a} ${mapLbl(map)}`;
    lines.unshift(`*${p.veto.map(step).join(" · ")}*`, "");
  }
  if (p.ratings) {
    // One line per player, no table: Discord on phones wraps code blocks, so nothing may depend on columns lining up
    // (Peridot 12/22). Average in bold, then each map played with its emoji.
    lines.push(""); // no "R rating" label (Peridot 12/22)
    [p.t1, p.t2].forEach((t, k) => {
      if (k) lines.push("");
      lines.push(`${t.emoji ? t.emoji + " " : ""}__**${t.name}**__`);
      p.ratings![k as 0 | 1].forEach((r) => {
        const per = r.maps.map((v, i) => v === null ? "" : `${MAP_EMOJI[p.maps[i]!.map] ?? p.maps[i]!.map.slice(0, 3)}${v.toFixed(2)}`).filter(Boolean).join(" ");
        lines.push(`${r.name} **${r.avg.toFixed(2)}** (${per})`);
      });
    });
  }
  if (p.mvp) lines.push("", `⭐ **MVP:** ${winner.emoji ? winner.emoji + " " : ""}${p.mvp.name} (${p.mvp.agents.join(", ")}) · ${p.mvp.r.toFixed(2)}`);
  return {
    ...(top || test ? { author: { name: `${test ? "Test post · " : ""}${top}` } } : {}),
    title: `${lbl(p.t1)} ${p.wins[0]}–${p.wins[1]} ${p.t2.name}${p.t2.emoji ? " " + p.t2.emoji : ""}`,
    url: `${siteUrl}recap.html?m=${encodeURIComponent(p.id)}`, description: lines.join("\n"), ...(colour !== undefined ? { color: colour } : {}),
  };
}

export type Send = (embeds: Embed[], content?: string, roles?: string[]) => Promise<number>;

/** Sends one message; returns the HTTP status. A 429 waits for Discord's retry_after and tries again (a few times). */
export function webhookSender(url: string, fetchFn: typeof fetch = fetch, wait = (ms: number) => new Promise((r) => setTimeout(r, ms))): Send {
  return async (embeds, content, roles) => {
    const body = JSON.stringify({ ...(content ? { content: content.slice(0, 2000) } : {}), ...(embeds.length ? { embeds } : {}), allowed_mentions: { parse: [], ...(roles?.length ? { roles } : {}) } });
    for (let attempt = 0; ; attempt++) {
      const r = await fetchFn(url, { method: "POST", headers: { "content-type": "application/json" }, body });
      if (r.status !== 429 || attempt >= 4) return r.status;
      const j = (await r.json().catch(() => ({}))) as { retry_after?: number };
      await wait(Math.ceil((j.retry_after ?? 1) * 1000) + 250);
    }
  };
}

/** Sends everything due, oldest first, and stops at the first failure (tried again next run). */
export async function announce(a: AnnounceFile, send: Send, now: number, siteUrl = SITE_URL): Promise<{ sent: string[]; failed: string | null }> {
  const sent: string[] = [];
  const due = a.queue.filter((p) => p.endMs <= now).sort((x, y) => x.endMs - y.endMs);
  for (const p of due) {
    const status = p.pings?.length
      ? await send([matchEmbed(p, siteUrl)], p.pings.map((r) => `<@&${r}>`).join(" "), p.pings)
      : await send([matchEmbed(p, siteUrl)]);
    if (status < 200 || status >= 300) return { sent, failed: `Discord answered ${status} for ${p.id}` };
    a.queue = a.queue.filter((x) => x.id !== p.id); a.posted.push(p.id); sent.push(p.id);
  }
  for (const n of a.notices.filter((x) => x.at <= now).sort((x, y) => x.at - y.at)) {
    const status = await send(n.embed ? [n.embed] : [], n.text, n.roles);
    if (status < 200 || status >= 300) return { sent, failed: `Discord answered ${status} for ${n.id}` };
    a.notices = a.notices.filter((x) => x.id !== n.id); a.posted.push(n.id); sent.push(n.id);
  }
  return { sent, failed: null };
}

/** Marks everything waiting as posted without sending anything. */
export function baseline(a: AnnounceFile): number {
  const n = a.queue.length + a.notices.length;
  a.posted.push(...a.queue.map((p) => p.id), ...a.notices.map((p) => p.id)); a.queue = []; a.notices = [];
  return n;
}
