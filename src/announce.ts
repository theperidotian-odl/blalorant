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
};

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const a = loadAnnounce();
  if (args.includes("--baseline")) { const n = baseline(a); saveAnnounce(a); console.log(`Marked ${n} waiting posts as posted; sent nothing.`); return; }
  if (args.includes("--dry-run")) {
    for (const p of a.queue.filter((x) => x.endMs <= Date.now())) console.log(JSON.stringify(matchEmbed(p)));
    console.log(`${a.queue.length} waiting.`); return;
  }
  const url = process.env.DISCORD_WEBHOOK_URL ?? "";
  if (!url) { console.log("::warning::DISCORD_WEBHOOK_URL is not set; nothing was posted."); return; }
  const send = webhookSender(url);
  // A plain text test message (Actions > Discord test post, "Text" box): proves the webhook works without a sample match.
  const text = (process.env.TEST_TEXT ?? "").trim();
  if (args.includes("--test") && text) {
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ content: text.slice(0, 2000), allowed_mentions: { parse: [] } }) });
    console.log(`Test post: Discord answered ${r.status}`); return;
  }
  if (args.includes("--test")) { const s = await send([matchEmbed(SAMPLE, undefined, true)]); console.log(`Test post: Discord answered ${s}`); return; }
  const r = await announce(a, send, Date.now());
  saveAnnounce(a);
  console.log(`Posted ${r.sent.length}${r.sent.length ? ": " + r.sent.join(", ") : ""}`);
  if (r.failed) console.log(`::warning::${r.failed}; it will be tried again next run.`);
}

main().catch((e: unknown) => { console.error(`::error::${e instanceof Error ? e.message : String(e)}`); process.exit(1); });
