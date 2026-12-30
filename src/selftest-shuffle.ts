// Checks src/shuffle.ts: the meta shuffle's rolls, its odds over many runs, and the job step (Comps tab, backup, post).
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadAnnounce } from "./discord.js";
import { parseComps } from "./engine/data.js";
import { makeRng } from "./rng.js";
import { MemorySheets } from "./sheet/memory.js";
import { OFFICIAL_MAPS, patch, ROLE, rollShuffle, runShuffles, shuffleText } from "./shuffle.js";
import { VCT_START } from "./vct-data.js";

process.chdir(mkdtempSync(join(tmpdir(), "shuffle-")));
mkdirSync("data");

// The Comps tab on 12/29/2026.
const raw = `Lotus Chamber Fade Neon Omen Viper|Lotus Chamber Fade Neon Omen Raze|Lotus Fade Hush Neon Omen Vyse|Haven Cypher Neon Omen Phoenix Sova|Haven Chamber Hush Neon Omen Sova|Haven Cypher Neon Omen Sova Yoru|Sunset Chamber Neon Omen Sage Sova|Sunset Chamber Fade Neon Omen Sage|Sunset Cypher Hush Neon Omen Sova|Bind Brimstone Fade Raze Viper Yoru|Bind Brimstone Chamber Raze Skye Viper|Bind Brimstone Fade Hush Neon Viper|Summit Chamber Fade Neon Omen Sage|Summit Chamber Fade Harbor Neon Sage|Summit Cypher Fade Hush Neon Omen|Corrode Fade Hush Neon Omen Viper|Corrode Chamber Fade Neon Omen Sage|Corrode Fade Neon Omen Vyse Waylay|Abyss Astra Harbor Sova Waylay Yoru|Abyss Harbor Omen Sova Waylay Yoru|Abyss Astra Omen Sova Waylay Yoru`;
const tab = [["Map", "Comp", "1", "2", "3", "4", "5"], ...raw.split("|").map((l, i) => { const [m, ...a] = l.split(" "); return [m!, `Comp ${(i % 3) + 1}`, ...a]; })];
const comps = parseComps(tab);
assert.equal(Object.keys(ROLE).length, 30, "every agent has a role");

// One roll: the same size, 2 maps out and 2 official maps in, five different agents per comp, nerfed agents gone.
for (let i = 0; i < 300; i++) {
  const s = rollShuffle(comps, VCT_START, makeRng(`t${i}`));
  assert.equal(s.comps.length, 21);
  assert.equal(s.out.length, 2); assert.equal(s.in.length, 2);
  for (const m of s.in) { assert.ok(OFFICIAL_MAPS.includes(m)); assert.ok(!comps.some((c) => c.map === m)); }
  assert.equal(new Set(s.comps.map((c) => c.map)).size, 7);
  for (const c of s.comps) assert.equal(new Set(c.agents).size, 5);
  for (const a of Object.keys(s.next)) assert.ok(s.next[a]! >= 0 && s.next[a]! <= 100);
}

// The odds over many runs (12/29 comps, VCT starting strengths): some agents sit out, about 1 comp in 4 misses a role.
const N = 3000; let unused = 0, missing = 0, omenDrop = 0;
for (let i = 0; i < N; i++) {
  const s = rollShuffle(comps, VCT_START, makeRng(`odds${i}`));
  unused += Object.values(s.after).filter((v) => v === 0).length;
  missing += s.comps.filter((c) => new Set(c.agents.map((a) => ROLE[a])).size < 4).length;
  if (s.next.Omen! < VCT_START.Omen! - 25) omenDrop++;
}
console.log(`${(unused / N).toFixed(1)} of 30 agents in no comp; ${(missing / N).toFixed(1)} of 21 comps miss a role; Omen loses 25+ strength in ${(100 * omenDrop / N).toFixed(1)}%`);
assert.ok(unused / N > 3, "not every agent is in every meta");
assert.ok(missing / N > 3 && missing / N < 7, "about 1 comp in 4 misses a role, as in VCT (24%)");
// Strength: strong agents mostly fall, weak ones mostly hold.
let omen = 0, reyna = 0; for (let i = 0; i < N; i++) { const p = patch(VCT_START, makeRng(`p${i}`)); omen += p.Omen!; reyna += p.Reyna!; }
assert.ok(omen / N < VCT_START.Omen!, "the strongest agent falls on average"); assert.ok(reyna / N < 5, "the weakest mostly stay weak");

// The teaser names maps, never comps.
const s0 = rollShuffle(comps, VCT_START, makeRng("post"));
const text = shuffleText(s0, "Meta #02");
assert.match(text, /Meta #02/); for (const m of [...s0.in, ...s0.out]) assert.ok(text.includes(m));
assert.ok(!/Comp \d/.test(text));

// The job step: not due yet -> nothing; due -> Comps rewritten, old comps backed up, Done, metas.json and one post.
const T = Date.UTC(2027, 0, 4, 11, 0);
const sheet = new MemorySheets({ Comps: tab, "Meta Shuffles": [["When (ET)", "Meta", "Status"], ["2027-01-04 6:00 AM", "", ""]] });
assert.equal(await runShuffles(sheet, T - 60_000, []), false);
assert.deepEqual((await sheet.getValues("Comps!A1:G200")), tab);
assert.equal(await runShuffles(sheet, T, [], () => "seed"), true);
const after = parseComps(await sheet.getValues("Comps!A1:G200"));
assert.equal(after.length, 21); assert.notDeepEqual(after, comps);
assert.deepEqual(await sheet.getValues("'Comps before Meta #02'!A1:G200"), tab);
assert.equal(sheet.isHidden("Comps before Meta #02"), true);
const str = await sheet.getValues("'Agent Strength'!A1:D40");
assert.equal(sheet.isHidden("Agent Strength"), true);
assert.deepEqual(str[0], ["Agent", "Role", "Meta #01", "Meta #02"]);
assert.equal(str.length, 31); assert.equal(Number(str.find((r) => r[0] === "Omen")![2]), VCT_START.Omen);
assert.match((await sheet.getValues("'Meta Shuffles'!C2"))[0]![0]!, /^Done/);
assert.deepEqual(JSON.parse(readFileSync("data/metas.json", "utf8")), [["Meta #02", T + 6 * 60_000]]);
assert.equal(loadAnnounce().notices.length, 1);
// Done rows never run again.
assert.equal(await runShuffles(sheet, T + 3600_000, []), false);
assert.equal(loadAnnounce().notices.length, 1);
assert.ok(existsSync("data/metas.json"));
console.log("Meta shuffle: all tests passed");
