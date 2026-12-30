// A live group draw posted to Discord by the match report webhook (Peridot 12/30, Olympics): one message per ball showing
// that group's list ("???" for places not drawn yet), a "Groups so far" table at each "|" in the input (if any), then the
// final groups. Dry and plain, no pings, pots never mentioned.
//
// The draw itself (which nation, in which order, to which group) is NOT kept in this public repo: it is passed in when the
// "Group draw" workflow is started, so nobody can read the groups early. Input format, in draw order, "|" where a table goes:
//   Japan>A, China>B, Egypt>C | Colombia>C, Taiwan>A, Spain>D | France>A, Netherlands>D, ...
// Each nation's emoji comes from the National Teams tab (matched by name); a nation not found there is posted without one.
//
//   npm run draw -- --dry-run     print the posts (DRAW, DRAW_TITLE from the environment); sends nothing
//   npm run draw                  post them, DRAW_GAP_SECONDS apart (default 60), from DRAW_START if given
// The webhook address comes only from the DISCORD_WEBHOOK_URL secret. It is never printed, logged or written to a file.
import { webhookSender } from "./discord.js";
import { NATIONS_TAB, parseNations } from "./nationals.js";
import { GoogleSheetsApi, parseServiceAccountKey, sheetIdFrom } from "./sheet/api.js";

export interface Ball { team: string; group: string }

export function parseDraw(text: string): Ball[][] {
  const pots = text.split("|").map((p) => p.split(",").map((x) => x.trim()).filter(Boolean).map((x) => {
    const m = /^(.+?)\s*>\s*([A-Za-z0-9]+)$/.exec(x);
    if (!m) throw new Error(`Can't read "${x}"; write it as Nation>Group`);
    return { team: m[1]!.trim(), group: m[2]!.toUpperCase() };
  })).filter((p) => p.length);
  const all = pots.flat();
  if (!all.length) throw new Error("The draw is empty");
  const dup = all.find((b, i) => all.findIndex((x) => x.team.toLowerCase() === b.team.toLowerCase()) !== i);
  if (dup) throw new Error(`${dup.team} is in the draw twice`);
  return pots;
}

/** A group's letter as Discord's letter emoji (Peridot 12/30), e.g. A -> 🇦. A zero-width space follows, so two letters
 *  side by side never join into a flag. Anything not a single letter stays as typed. */
export const groupLabel = (g: string) => /^[A-Z]$/.test(g) ? String.fromCodePoint(0x1f1e6 + g.charCodeAt(0) - 65) + "\u200B" : g;

/** Manager names (Peridot 12/30) follow each nation in brackets, e.g. "🇯🇵 Japan (TheCatsMeow)"; NPC nations show "(NPC)". */
export function drawPosts(title: string, pots: Ball[][], emoji: (team: string) => string = () => "", manager: (team: string) => string = () => ""): string[] {
  const lbl = (t: string) => (emoji(t) ? `${emoji(t)} ${t}` : t) + (manager(t) ? ` (${manager(t)})` : "");
  const all = pots.flat(), groups = [...new Set(all.map((b) => b.group))].sort();
  const size = (g: string) => all.filter((b) => b.group === g).length;
  const sizes = [...new Set(groups.map(size))];
  const shape = sizes.length === 1 ? `${groups.length} groups of ${sizes[0]}` : `${groups.length} groups`;
  // Peridot 12/30: never mention pots. The input's "|" only marks where a "Groups so far" table goes.
  const posts = [
    `🏅 **${title} group draw**\n${all.length} nations, ${shape}.\n` + [...all].map((b) => b.team).sort((a, b) => a.localeCompare(b)).map(lbl).join(", "),
  ];
  const filled = new Map(groups.map((g) => [g, [] as string[]]));
  pots.forEach((pot, pi) => {
    for (const b of pot) {
      const g = filled.get(b.group)!; g.push(b.team);
      // Peridot 12/30: each ball posts that group's list, "???" for places not drawn yet.
      posts.push(`__Group ${groupLabel(b.group)}__\n` + Array.from({ length: size(b.group) }, (_, i) => `-${g[i] ? lbl(g[i]!) : "???"}`).join("\n"));
    }
    if (pi < pots.length - 1) posts.push(`__Groups so far__\n` + groups.map((g) => `**${groupLabel(g)}:** ${filled.get(g)!.map(lbl).join(", ") || "—"}`).join("\n"));
  });
  posts.push(`🏅 **${title} groups are set**\n` + groups.map((g) => `**Group ${groupLabel(g)}:** ${filled.get(g)!.map(lbl).join(", ")}`).join("\n"));
  return posts;
}

async function nationsFromSheet(): Promise<{ emoji: (team: string) => string; manager: (team: string) => string }> {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON ?? "";
  if (!raw) { console.log("::warning::No sheet access; posting without flags or managers."); return { emoji: () => "", manager: () => "" }; }
  const sheet = new GoogleSheetsApi(sheetIdFrom(process.env.COMMAND_CENTER_SHEET_ID ?? ""), parseServiceAccountKey(raw));
  const rows = parseNations(await sheet.getValues(`'${NATIONS_TAB}'!A1:Z200`));
  const by = new Map(rows.map((n) => [n.team.name.trim().toLowerCase(), n.team]));
  const get = (t: string) => by.get(t.trim().toLowerCase());
  return { emoji: (t) => get(t)?.emoji ?? "", manager: (t) => { const m = get(t)?.manager?.trim() ?? ""; return /^npc$/i.test(m) ? "NPC" : m; } };
}

async function main(): Promise<void> {
  const dry = process.argv.includes("--dry-run");
  const pots = parseDraw(process.env.DRAW ?? "");
  const { emoji, manager } = await nationsFromSheet();
  const missing = pots.flat().filter((b) => !emoji(b.team)).map((b) => b.team);
  if (missing.length) console.log(`::warning::No emoji on the ${NATIONS_TAB} tab for: ${missing.join(", ")}`);
  const posts = drawPosts((process.env.DRAW_TITLE ?? "").trim() || "Olympics", pots, emoji, manager);
  if (dry) { console.log(posts.join("\n\n-----\n")); console.log(`\n${posts.length} posts; nothing sent.`); return; }
  const url = process.env.DISCORD_WEBHOOK_URL ?? "";
  if (!url) throw new Error("DISCORD_WEBHOOK_URL is not set; nothing was posted.");
  const gap = Math.max(5, Number(process.env.DRAW_GAP_SECONDS) || 60) * 1000, send = webhookSender(url);
  // DRAW_START (an ISO time, e.g. 2026-12-30T17:00:00Z): wait for it before the first post, at most 5 hours.
  const start = Date.parse(process.env.DRAW_START ?? ""), wait = start - Date.now();
  if (Number.isFinite(start) && wait > 0) {
    if (wait > 5 * 3600_000) throw new Error("DRAW_START is more than 5 hours away; start the workflow closer to it.");
    console.log(`Waiting until ${new Date(start).toISOString()}`); await new Promise((r) => setTimeout(r, wait));
  }
  for (const [i, text] of posts.entries()) {
    if (i) await new Promise((r) => setTimeout(r, gap));
    const s = await send([], text);
    if (s < 200 || s >= 300) throw new Error(`Discord answered ${s} for post ${i + 1} of ${posts.length}; stopped there.`);
    console.log(`Posted ${i + 1} of ${posts.length}`);
  }
}

if (process.argv[1]?.endsWith("draw.ts")) main().catch((e: unknown) => { console.error(`::error::${e instanceof Error ? e.message : String(e)}`); process.exit(1); });
