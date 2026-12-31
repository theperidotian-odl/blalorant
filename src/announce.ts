// Posts finished official matches to Discord (see src/discord.ts). Run by the "announce" job in sim.yml after the site is
// published, so every link in a post works.
//   npm run announce                 post what is due
//   npm run announce -- --dry-run    print what would be sent; changes nothing, sends nothing
//   npm run announce -- --baseline   mark everything waiting as posted and send nothing
//   npm run announce -- --test       send one sample post, marked as a test (touches no ledger)
// The webhook address comes only from the DISCORD_WEBHOOK_URL secret. It is never printed, logged or written to a file.
import { announce, baseline, loadAnnounce, matchEmbed, saveAnnounce, webhookSender, type ResultPost } from "./discord.js";

const SAMPLE: ResultPost = {
  id: "test", endMs: 0, competition: "Saturnalia Showdown", stage: "Group stage", w: 1, wins: [2, 1],
  t1: { id: "GHA", name: "Ghana", emoji: "🇬🇭", colour: "#006B3F" }, t2: { id: "ENG", name: "England", emoji: "🏴󠁧󠁢󠁥󠁮󠁧󠁿" },
  maps: [{ map: "Haven", w: 1, sc: [13, 9] }, { map: "Abyss", w: 2, sc: [11, 13] }, { map: "Bind", w: 1, sc: [14, 12] }],
  mvp: { name: "GHA-101", agents: ["Neon", "Jett"], r: 1.31, maps: 3 },
  ratings: [
    [{ name: "GHA-101", avg: 1.31, maps: [1.42, 1.18, 1.33] }, { name: "GHA-103", avg: 1.12, maps: [1.05, 1.21, 1.1] }, { name: "GHA-100", avg: 1.01, maps: [0.97, 1.08, 0.98] },
     { name: "GHA-104", avg: 0.94, maps: [1.02, 0.81, 0.99] }, { name: "GHA-102", avg: 0.88, maps: [0.91, 0.79, 0.94] }],
    [{ name: "ENG-102", avg: 1.18, maps: [1.09, 1.35, 1.1] }, { name: "ENG-100", avg: 1.03, maps: [0.96, 1.12, 1.01] }, { name: "ENG-104", avg: 0.95, maps: [0.88, 1.04, 0.93] },
     { name: "ENG-101", avg: 0.86, maps: [0.83, 0.95, 0.8] }, { name: "ENG-103", avg: 0.79, maps: [0.74, 0.86, 0.77] }],
  ],
};

const NOTICE_WAIT = 6 * 60_000;

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const a = loadAnnounce();
  if (args.includes("--baseline")) { const n = baseline(a); saveAnnounce(a); console.log(`Marked ${n} waiting posts as posted; sent nothing.`); return; }
  if (args.includes("--dry-run")) {
    for (const p of a.queue.filter((x) => x.endMs <= Date.now())) console.log(JSON.stringify(matchEmbed(p)));
    for (const n of a.notices) console.log(`${new Date(n.at).toISOString()} ${n.embed ? JSON.stringify(n.embed) : n.text}`);
    console.log(`${a.queue.length + a.notices.length} waiting.`); return;
  }
  const url = process.env.DISCORD_WEBHOOK_URL ?? "";
  if (!url) { console.log("::warning::DISCORD_WEBHOOK_URL is not set; nothing was posted."); return; }
  const send = webhookSender(url);
  if (args.includes("--test")) { const s = await send([matchEmbed(SAMPLE, undefined, true)]); console.log(`Test post: Discord answered ${s}`); return; }
  // The sim runs every 5 minutes, so a timed notice (e.g. 6:00 AM) coming up before the next run is waited for here.
  const next = Math.min(...a.notices.map((n) => n.at).filter((t) => t > Date.now()));
  if (next - Date.now() <= NOTICE_WAIT) await new Promise((r) => setTimeout(r, next - Date.now()));
  const r = await announce(a, send, Date.now());
  saveAnnounce(a);
  console.log(`Posted ${r.sent.length}${r.sent.length ? ": " + r.sent.join(", ") : ""}`);
  if (r.failed) console.log(`::warning::${r.failed}; it will be tried again next run.`);
}

main().catch((e: unknown) => { console.error(`::error::${e instanceof Error ? e.message : String(e)}`); process.exit(1); });
