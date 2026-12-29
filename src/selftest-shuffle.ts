// Checks src/shuffle.ts: the meta shuffle's rolls, its odds over many runs, and the job step (Comps tab, backup, post).
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadAnnounce } from "./discord.js";
import { parseComps } from "./engine/data.js";
import { makeRng } from "./rng.js";
import { MemorySheets } from "./sheet/memory.js";
import { OFFICIAL_MAPS, ROLE, rollShuffle, runShuffles, shuffleText } from "./shuffle.js";

process.chdir(mkdtempSync(join(tmpdir(), "shuffle-")));
mkdirSync("data");

// The Comps tab on 12/29/2026.
const raw = `Lotus Chamber Fade Neon Omen Viper|Lotus Chamber Fade Neon Omen Raze|Lotus Fade Hush Neon Omen Vyse|Haven Cypher Neon Omen Phoenix Sova|Haven Chamber Hush Neon Omen Sova|Haven Cypher Neon Omen Sova Yoru|Sunset Chamber Neon Omen Sage Sova|Sunset Chamber Fade Neon Omen Sage|Sunset Cypher Hush Neon Omen Sova|Bind Brimstone Fade Raze Viper Yoru|Bind Brimstone Chamber Raze Skye Viper|Bind Brimstone Fade Hush Neon Viper|Summit Chamber Fade Neon Omen Sage|Summit Chamber Fade Harbor Neon Sage|Summit Cypher Fade Hush Neon Omen|Corrode Fade Hush Neon Omen Viper|Corrode Chamber Fade Neon Omen Sage|Corrode Fade Neon Omen Vyse Waylay|Abyss Astra Harbor Sova Waylay Yoru|Abyss Harbor Omen Sova Waylay Yoru|Abyss Astra Omen Sova Waylay Yoru`;
const tab = [["Map", "Comp", "1", "2", "3", "4", "5"], ...raw.split("|").map((l, i) => { const [m, ...a] = l.split(" "); return [m!, `Comp ${(i % 3) + 1}`, ...a]; })];
const comps = parseComps(tab);
assert.equal(Object.keys(ROLE).length, 30, "every agent has a role");

// One roll: the same size, 2 maps out and 2 official maps in, five different agents per comp, nerfed agents gone.
for (let i = 0; i < 300; i++) {
  const s = rollShuffle(comps, makeRng(`t${i}`));
  assert.equal(s.comps.length, 21);
  assert.equal(s.out.length, 2); assert.equal(s.in.length, 2);
  for (const m of s.in) { assert.ok(OFFICIAL_MAPS.includes(m)); assert.ok(!comps.some((c) => c.map === m)); }
  assert.equal(new Set(s.comps.map((c) => c.map)).size, 7);
  for (const c of s.comps) { assert.equal(new Set(c.agents).size, 5); for (const a of s.nerfed) assert.ok(!c.agents.includes(a)); }
  for (const a of s.nerfed) assert.ok(s.before[a]! > 10.5, "only agents in more than half the comps can be nerfed");
}

// The odds over many runs (12/29 comps): Neon usually stays, a nerf now and then, most comps have all four roles.
const N = 3000; let neonGone = 0, neonSum = 0, missing = 0;
for (let i = 0; i < N; i++) {
  const s = rollShuffle(comps, makeRng(`odds${i}`));
  if (!s.after.Neon) neonGone++; neonSum += s.after.Neon!;
  missing += s.comps.filter((c) => new Set(c.agents.map((a) => ROLE[a])).size < 4).length;
}
console.log(`Neon out of the meta in ${(100 * neonGone / N).toFixed(1)}% of shuffles, ${(neonSum / N).toFixed(1)} comps on average; ${(missing / N).toFixed(1)} of 21 comps miss a role`);
assert.ok(neonGone / N > 0.05 && neonGone / N < 0.15, "Neon drops out about 1 shuffle in 10 (the nerf)");
assert.ok(missing / N > 3 && missing / N < 7, "about 1 comp in 4 misses a role, as in VCT (24%)");

// The teaser names maps, never comps.
const s0 = rollShuffle(comps, makeRng("post"));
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
assert.match((await sheet.getValues("'Meta Shuffles'!C2"))[0]![0]!, /^Done/);
assert.deepEqual(JSON.parse(readFileSync("data/metas.json", "utf8")), [["Meta #02", T + 6 * 60_000]]);
assert.equal(loadAnnounce().notices.length, 1);
// Done rows never run again.
assert.equal(await runShuffles(sheet, T + 3600_000, []), false);
assert.equal(loadAnnounce().notices.length, 1);
assert.ok(existsSync("data/metas.json"));
console.log("Meta shuffle: all tests passed");
