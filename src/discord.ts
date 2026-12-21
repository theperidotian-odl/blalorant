// Discord posts, as on IDAHO: one post per finished OFFICIAL match (never exhibitions).
//
// When the match job freezes a finished match it queues a ResultPost (queueResult): only what is public by then (teams, the
// maps and their round scores). Posts wait in data/announce.json until the announce job (src/announce.ts) has sent them,
// oldest first; each moves to "posted" only once Discord has accepted it, so nothing is posted twice.
// The webhook address is read only from DISCORD_WEBHOOK_URL and is never printed, logged or written anywhere.
//
// The post: top line "Competition · Stage", title "🇬🇭 Ghana 2–1 England 🏴" (team 1 first) linked to the Schedule page,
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
}
export interface AnnounceFile { queue: ResultPost[]; posted: string[] }

export function loadAnnounce(file = ANNOUNCE_FILE): AnnounceFile {
  if (!existsSync(file)) return { queue: [], posted: [] };
  const j = JSON.parse(readFileSync(file, "utf8")) as Partial<AnnounceFile>;
  return { queue: j.queue ?? [], posted: j.posted ?? [] };
}
export function saveAnnounce(a: AnnounceFile, file = ANNOUNCE_FILE): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, JSON.stringify(a, null, 1) + "\n");
  renameSync(`${file}.tmp`, file);
}

export function postTeam(t: BrandTeam | undefined, id: string, name: string): PostTeam {
  return { id, name: t?.name ?? name, emoji: t?.emoji ?? "", ...(t?.primary ? { colour: t.primary } : {}) };
}

/** MVP: on the winning team, the highest average R rating (map rating / that map's average of all ten) over the maps
 *  played; a tie goes to the higher best-map R rating, then the name. */
export function mvpOf(m: LiveMatch): ResultPost["mvp"] {
  const by = new Map<string, { sum: number; n: number; best: number; agents: string[] }>();
  for (const x of m.m) {
    const [r1, r2] = rRatings(x.p1 ?? [], x.p2 ?? []), r = m.w === 1 ? r1 : r2, l = m.w === 1 ? x.l1 : x.l2;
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

export function resultPost(m: LiveMatch, o: Pick<Official, "comp" | "stage">, teams: BrandTeam[]): ResultPost {
  const find = (id: string) => teams.find((t) => t.id === id);
  return {
    id: m.k, endMs: m.e, competition: o.comp, stage: o.stage,
    t1: postTeam(find(m.t1.id), m.t1.id, m.t1.n), t2: postTeam(find(m.t2.id), m.t2.id, m.t2.n), w: m.w, wins: m.wins,
    maps: m.m.map((x) => ({ map: x.map, w: x.w, sc: x.sc })),
    ...(mvpOf(m) ? { mvp: mvpOf(m) } : {}),
  };
}

/** Adds a finished match to the queue (once). */
export function queueResult(m: LiveMatch, o: Pick<Official, "comp" | "stage">, teams: BrandTeam[], file = ANNOUNCE_FILE): void {
  const a = loadAnnounce(file);
  if (a.posted.includes(m.k) || a.queue.some((p) => p.id === m.k)) return;
  a.queue.push(resultPost(m, o, teams));
  saveAnnounce(a, file);
}

const NUM = ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣"];
export interface Embed { title: string; url?: string; description: string; color?: number; author?: { name: string } }

export function matchEmbed(p: ResultPost, siteUrl = SITE_URL, test = false): Embed {
  const lbl = (t: PostTeam) => `${t.emoji ? t.emoji + " " : ""}${t.name}`;
  const lines = p.maps.map((x, i) => `${NUM[i] ?? `${i + 1}.`} ${x.map}: ${(x.w === 1 ? p.t1 : p.t2).id} ${Math.max(...x.sc)}–${Math.min(...x.sc)}`);
  const winner = p.w === 1 ? p.t1 : p.t2;
  const colour = winner.colour && /^#[0-9a-f]{6}$/i.test(winner.colour) ? parseInt(winner.colour.slice(1), 16) : undefined;
  const top = [p.competition, p.stage].filter(Boolean).join(" · ");
  if (p.mvp) lines.push("", `⭐ **MVP:** ${winner.emoji ? winner.emoji + " " : ""}${p.mvp.name} (${p.mvp.agents.join(", ")}) · ${p.mvp.r.toFixed(2)} R`);
  return {
    ...(top || test ? { author: { name: `${test ? "Test post · " : ""}${top}` } } : {}),
    title: `${lbl(p.t1)} ${p.wins[0]}–${p.wins[1]} ${p.t2.name}${p.t2.emoji ? " " + p.t2.emoji : ""}`,
    url: `${siteUrl}schedule.html`, description: lines.join("\n"), ...(colour !== undefined ? { color: colour } : {}),
  };
}

export type Send = (embeds: Embed[]) => Promise<number>;

/** Sends one message; returns the HTTP status. A 429 waits for Discord's retry_after and tries again (a few times). */
export function webhookSender(url: string, fetchFn: typeof fetch = fetch, wait = (ms: number) => new Promise((r) => setTimeout(r, ms))): Send {
  return async (embeds) => {
    const body = JSON.stringify({ embeds, allowed_mentions: { parse: [] } });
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
    const status = await send([matchEmbed(p, siteUrl)]);
    if (status < 200 || status >= 300) return { sent, failed: `Discord answered ${status} for ${p.id}` };
    a.queue = a.queue.filter((x) => x.id !== p.id); a.posted.push(p.id); sent.push(p.id);
  }
  return { sent, failed: null };
}

/** Marks everything waiting as posted without sending anything. */
export function baseline(a: AnnounceFile): number {
  const n = a.queue.length;
  a.posted.push(...a.queue.map((p) => p.id)); a.queue = [];
  return n;
}
