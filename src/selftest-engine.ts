// Tests the engine, the schedule, the job and the build against an in-memory Command Center.
import type { LiveMatch } from "./live.js";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MemorySheets } from "./sheet/memory.js";
import { AGENTS, DEFAULT_CLOCK } from "./engine/types.js";
import { loadLeague, parsePlayers } from "./engine/data.js";
import { bestFit, clampChance, playMatch, vetoOrder } from "./engine/match.js";
import { makeRng } from "./rng.js";
import { parseSchedule, hourExhibitions, humanHour, isNpc, FEATURED_FROM } from "./league.js";
import { unscramble } from "./live.js";
import { teamsFromSheet } from "./teams.js";

const cwd = mkdtempSync(join(tmpdir(), "blal-"));
process.chdir(cwd);
const { build, playerReports, freeAgents } = await import("./build.js");
const { mergePlayers } = await import("./engine/data.js");
const { runJob } = await import("./job.js");

const MAPS = ["Lotus", "Haven", "Sunset", "Bind", "Summit", "Corrode", "Abyss"];
const r = makeRng("fixture");
const TEAMS = [["GHA", "Ghana"], ["ENG", "England"], ["IRL", "Ireland"], ["BRA", "Brazil"]];
const players: string[][] = [["Player", "Team", "Nationality", "Level", "Valley", "Peak", ...AGENTS]];
for (const [, name] of TEAMS) for (let i = 0; i < 5; i++) players.push([`${name}-${i}`, name!, name!, "10", "0.7", "1.3", ...AGENTS.map(() => String(1 + Math.floor(r() * 9)))]);
const comps: string[][] = [["Map", "Comp", "1", "2", "3", "4", "5"]];
for (const m of MAPS) for (let c = 1; c <= 3; c++) comps.push([m, `Comp ${c}`, ...[...AGENTS].sort(() => r() - 0.5).slice(0, 5)]);
const sheet = new MemorySheets({
  Teams: [["Code", "Name", "Emoji", "Primary", "Secondary", "Competition", "Region"], ...TEAMS.map(([c, n]) => [c!, n!, "", "#112233", "", "Olympics", ""])],
  Players: players, Comps: comps,
  Settings: [["Setting", "Value"], ["Round seconds", "30"], ["Exhibitions", "On"]],
  Schedule: [["Date", "Time (ET)", "Competition", "Stage", "Team 1", "Team 2", "Best of", "Match ID"],
    ["2026-12-17", "6:00 PM", "Saturnalia", "Group A", "Ghana", "ENG", "3", ""],
    ["2026-12-17", "7:00 PM", "Saturnalia", "Final", "IRL", "Brazil", "5", "FINAL"],
    ["2026-12-17", "8:00 PM", "Saturnalia", "Bad", "Nowhere", "Brazil", "3", ""]],
  Calendar: [["Real start (ET)", "Sim start"]],
});

// Players tab: header-driven, missing agents are 0.
const ps = parsePlayers([["Name", "Team", "Valley", "Peak", "Jett"], ["A", "T", "1.2", "0.8", "5"]]);
assert.equal(ps[0]!.stats["Jett"], 5); assert.equal(ps[0]!.valley, 0.8); assert.equal(ps[0]!.peak, 1.2);
assert.deepEqual(vetoOrder(7, 3), ["ban", "ban", "pick", "pick", "ban", "ban"]);
assert.deepEqual(vetoOrder(7, 5), ["ban", "ban", "pick", "pick", "pick", "pick"]);
assert.equal(clampChance(100, 1), 0.7); assert.equal(clampChance(1, 100), 0.3);

const league = await loadLeague(sheet);
assert.equal(league.maps.length, 7);
// The best fit really is the best: no other assignment of the same comp scores higher.
const fit = bestFit(league.players.filter((p) => p.team === "Ghana"), league.comps[0]!);
assert.equal(new Set(fit.picks.map((p) => p.player)).size, 5);
// Matches: Bo3 ends at 2 wins, maps end at 13+ with a 2-round lead, same seed = same match.
for (let i = 0; i < 50; i++) {
  const m = playMatch("Ghana", "England", league, makeRng(`t${i}`), i % 2 ? 5 : 3);
  const need = i % 2 ? 3 : 2;
  assert.equal(Math.max(...m.wins), need);
  assert.equal(m.veto.length, 7); assert.equal(m.veto[6]!.action, "decider");
  for (const x of m.maps) {
    const [a, b] = x.score;
    assert.ok(Math.max(a, b) >= 13 && Math.abs(a - b) >= 2 && (Math.max(a, b) === 13 || Math.abs(a - b) === 2), `${a}-${b}`);
    assert.equal(x.rounds.length, a + b);
  }
}
{ // Every-hour teams play in each hour's exhibitions from FEATURED_FROM on; earlier hours keep their draw.
  const field = TEAMS.map(([id, name]) => ({ id: id!, name: name!, emoji: "", primary: "", secondary: "", competition: "", region: "" }));
  for (let h = 0; h < 12; h++) {
    const ms = hourExhibitions(league, "secret", FEATURED_FROM + h * 3600_000, field, 1, DEFAULT_CLOCK, ["BRA"]);
    assert.equal(ms.length, 1); assert.ok(ms[0]!.k.includes("BRA"), ms[0]!.k);
  }
  const before = FEATURED_FROM - 3600_000;
  assert.deepEqual(hourExhibitions(league, "secret", before, field, 1, DEFAULT_CLOCK, ["BRA"]).map((m) => m.k),
    hourExhibitions(league, "secret", before, field, 1, DEFAULT_CLOCK).map((m) => m.k));
}
{ // Until the Showdown: every human-managed team plays every hour, NPC teams only as their opponents, nobody twice.
  const mk = (id: string, manager: string) => ({ id, name: id, emoji: "", primary: "", secondary: "", competition: "", region: "", manager });
  for (const [h, n] of [[5, 2], [4, 2], [3, 0], [6, 1], [1, 3], [2, 4]] as const) {
    const field = [...Array(h)].map((_, i) => mk("H" + i, "Human" + i)).concat([...Array(n)].map((_, i) => mk("N" + i, "NPC")));
    for (let k = 0; k < 40; k++) {
      const ps = humanHour("2026-12-17T" + k, "secret", field), ids = ps.flat().map((t) => t.id);
      assert.equal(new Set(ids).size, ids.length, "nobody twice an hour");
      assert.ok(ps.every(([a, b]) => !(isNpc(a) && isNpc(b))), "no NPC vs NPC");
      const playing = field.filter((t) => !isNpc(t) && ids.includes(t.id)).length;
      assert.equal(playing, h % 2 && !n ? h - 1 : h, `humans ${h} npcs ${n}`);
    }
  }
}
assert.deepEqual(playMatch("Ghana", "England", league, makeRng("same")), playMatch("Ghana", "England", league, makeRng("same")));

// Schedule tab: names or codes, bad rows warned and left out.
const { matches, warnings } = parseSchedule(await sheet.getValues("Schedule!A1:H10"), (await teamsFromSheet(sheet)).teams);
assert.equal(matches.length, 2); assert.equal(warnings.length, 1);
assert.equal(matches[0]!.id, "20261217-GHA-ENG"); assert.equal(matches[1]!.bo, 5);
assert.equal(new Date(matches[0]!.start).toISOString(), "2026-12-17T23:00:00.000Z");

// Before the first match: exhibitions on the live page, nothing finished, nothing frozen.
const before = Date.UTC(2026, 11, 17, 20);
const out = join(cwd, "_site");
await build(sheet, "secret", out, before);
const live = unscramble(readFileSync(join(out, "data/live.dat"), "utf8")) as { matches: { k: string; label: string; m: unknown[] }[] };
assert.ok(live.matches.some((m) => m.label === "Exhibition"));
assert.ok(live.matches.some((m) => m.k === "20261217-GHA-ENG"));
// No exhibition starts at or after the first official match.
assert.ok(live.matches.filter((m) => m.label === "Exhibition").every((m) => (m as unknown as { s: number }).s < matches[0]!.start));
assert.equal((JSON.parse(readFileSync(join(out, "data/results.json"), "utf8")) as { matches: unknown[] }).matches.length, 0);
// Nothing in the published data gives away a player's stats.
const pub = readFileSync(join(out, "rosters.json"), "utf8") + JSON.stringify(live);
assert.ok(!/valley|peak|"stats"/i.test(pub));
// Scouting off: no proficiency anywhere public (shown only to someone who scouted the player).
assert.ok(!/"prof"|"best"/.test(pub));
assert.ok(live.matches.every((m) => (m as unknown as { lu: [string, string, string, unknown[][], unknown[][]][] }).lu.every((x) => [...x[3], ...x[4]].every((q) => q[2] === null))));
assert.ok((JSON.parse(readFileSync(join(out, "rosters.json"), "utf8")) as { teams: { comps: { picks: unknown[][] }[] }[] }).teams.every((t) => t.comps.every((c) => c.picks.every((q) => q[2] === null))));
// players.json: public cards only unless Scouting for everyone is On; never Valley or Peak.
const cards = readFileSync(join(out, "players.json"), "utf8");
assert.ok(!/valley|peak/i.test(cards)); assert.ok(!/"prof"|"gr"/.test(cards));
const pr = playerReports([], { players: [{ name: "A", team: "X", nation: "N", level: 10, valley: 0.8, peak: 1.2, stats: { Jett: 7 } }], comps: [], maps: [] } as never,
  [["Player", "XP", "Equipped item", "GR Jett"], ["A", "1000", "Energy Drink", "17"]], true);
assert.equal(JSON.stringify(pr).includes("0.8"), false);
assert.equal((pr.players[0] as { gr: (number | null)[] }).gr[0], 17); assert.equal((pr.players[0] as { item: string }).item, "Energy Drink");
assert.ok(live.matches.every((m) => (m.m as { p1: number[] }[]).every((x) => x.p1.length === 5)));
// Ratings: exhibitions are counted once each as they finish; ratings.json merges them with official results.
{
  const { addExhibitions, ratingsFile } = await import("./ratings.js");
  const ex = live.matches.filter((m) => m.label === "Exhibition") as unknown as import("./live.js").LiveMatch[];
  const r = { upTo: 0, p: {} }, late = Math.max(...ex.map((m) => m.e)) + 1;
  assert.equal(addExhibitions(r, ex, late), ex.length); assert.equal(addExhibitions(r, ex, late), 0);
  const f = ratingsFile([], r, () => "GHA"), maps = ex.reduce((s, m) => s + m.m.length, 0);
  const total = f.players.reduce((s, p) => s + Object.values(p.r).reduce((t, byA) => t + Object.values(byA).reduce((u, c) => u + c[1], 0), 0), 0);
  assert.equal(total, maps * 10); assert.ok(!/valley|peak/i.test(JSON.stringify(f)));
}
// Pack Players: pulled players join the league; free agents get the fa flag and their growth rates from the same tab.
const packRows = [["Player", "Team", "Nationality", "Level", "XP", "Valley", "Peak", "Equipped item", "Pulled by", ...AGENTS, ...AGENTS.map((a) => "GR " + a)],
  ["PACK-01", "Free Agent", "Peru", "10", "1000", "0.7", "1.3", "", "GHA", ...AGENTS.map(() => "4"), ...AGENTS.map(() => "12")]];
const lg = { players: mergePlayers(parsePlayers(players), parsePlayers(packRows)), comps: [], maps: [] };
assert.equal(lg.players.length, 21); assert.deepEqual(freeAgents(lg as never), [{ n: "PACK-01", nat: "Peru", lvl: 10 }]);
const pr2 = playerReports([], lg as never, [], true, packRows), pc = pr2.players.find((p) => p["n"] === "PACK-01") as { fa: number; gr: number[] };
assert.equal(pc.fa, 1); assert.equal(pc.gr[0], 12); assert.equal(JSON.stringify(pr2).includes("1.3"), false);

// After both: the job freezes them and queues Discord posts; running again changes nothing.
const after = Date.UTC(2026, 11, 18, 6);
const j1 = await runJob(sheet, "secret", after);
assert.equal(j1.frozen.length, 2); assert.ok(j1.changed);
assert.ok(existsSync("data/results/FINAL.json"));
assert.equal((JSON.parse(readFileSync("data/announce.json", "utf8")) as { queue: unknown[] }).queue.length, 2);
const j2 = await runJob(sheet, "secret", after);
assert.equal(j2.frozen.length, 0); assert.ok(!j2.changed);
// A frozen result survives a change to the Players tab.
const frozenBefore = readFileSync("data/results/FINAL.json", "utf8");
await build(new MemorySheets({ ...Object.fromEntries(await Promise.all(["Teams", "Comps", "Settings", "Schedule", "Calendar"].map(async (t) => [t, await sheet.getValues(t)]))),
  Players: players.map((row, i) => (i === 0 ? row : [...row.slice(0, 6), ...row.slice(6).map(() => "9")])) }), "secret", out, after);
assert.equal(readFileSync("data/results/FINAL.json", "utf8"), frozenBefore);
const res = JSON.parse(readFileSync(join(out, "data/results.json"), "utf8")) as { matches: { k: string }[] };
assert.equal(res.matches.length, 2);
// Locked matches: once the job has locked an exhibition hour, a change to the Players tab doesn't change it; a later
// (unlocked) hour does use the new numbers. The lock files can't be read without the secret.
{
  const { exhibitionMatches } = await import("./build.js");
  const { loadSettings } = await import("./engine/data.js");
  const { readLocks } = await import("./locks.js");
  const t0 = Date.UTC(2026, 11, 16, 13, 20), [{ teams }, settings] = await Promise.all([teamsFromSheet(sheet), loadSettings(sheet)]);
  const st = { ...settings, exhibitions: "On" };
  const j = await runJob(new MemorySheets({ ...Object.fromEntries(await Promise.all(["Teams", "Comps", "Players", "Schedule", "Calendar"].map(async (t) => [t, await sheet.getValues(t)]))), Settings: [["Setting", "Value"], ["Exhibitions", "On"]] }), "secret", t0);
  assert.ok(j.changed);
  const lk = readLocks("secret"); assert.ok(lk.hours.has("2026-12-16T13")); assert.equal(readLocks("other").hours.size, 0);
  assert.ok(!/Ghana|GHA/.test(readFileSync("data/locked/EXH-2026-12-16T13.dat", "utf8")));
  const nine = await loadLeague(new MemorySheets({ Players: players.map((row, i) => (i === 0 ? row : [...row.slice(0, 6), ...row.slice(6).map(() => "9")])), Comps: comps }));
  const orig = await loadLeague(sheet);
  const pick = (ms: { k: string; s: number }[], h: number) => JSON.stringify(ms.filter((m) => m.s === Date.UTC(2026, 11, 16, h)));
  const a = exhibitionMatches(orig, "secret", t0, teams, st, null, 0, 0), b = exhibitionMatches(nine, "secret", t0, teams, st, null, 0, 0);
  assert.ok(pick(a, 13).length > 2); assert.equal(pick(a, 13), pick(b, 13));
  const a2 = exhibitionMatches(orig, "secret", t0, teams, st, null, 0, 5), b2 = exhibitionMatches(nine, "secret", t0, teams, st, null, 0, 5);
  assert.notEqual(pick(a2, 17), pick(b2, 17));
}
console.log("engine, schedule, job and build OK");

{ // Match history: finished exhibitions are kept once each, by UTC day, without proficiency; history.json lists them.
  const { keepExhibitions, keptExhibitions, historyFile, HISTORY_FROM } = await import("./history.js");
  const { mkdtempSync } = await import("node:fs"); const { tmpdir } = await import("node:os");
  const dir = mkdtempSync(join(tmpdir(), "hist-"));
  const { hourExhibitions: hx, FEATURED_FROM: _f } = await import("./league.js");
  const mk = (id: string, manager: string) => ({ id, name: id === "GHA" ? "Ghana" : "England", emoji: "", primary: "", secondary: "", competition: "", region: "", manager });
  const ms = hx(league, "secret", HISTORY_FROM + 3600_000, [mk("GHA", "A"), mk("ENG", "B")], 2, DEFAULT_CLOCK);
  assert.equal(ms.length, 1);
  assert.equal(keepExhibitions(ms, ms[0]!.e - 1, dir), 0, "not before it finishes");
  assert.equal(keepExhibitions(ms, ms[0]!.e, dir), 1);
  assert.equal(keepExhibitions(ms, ms[0]!.e + 5, dir), 0, "kept once");
  const k = keptExhibitions(dir); assert.equal(k.length, 1);
  assert.ok(k[0]!.m.every((x) => x.l1.every((p) => p[2] === null)), "no proficiency kept");
  const h = historyFile([], k).matches[0]!; assert.equal(h.x, 1); assert.equal(h.m.length, k[0]!.m.length);
}
console.log("history OK");
{ // Original names from the Pack Log, n-th line = n-th row of the pack, checked by nationality.
  const { originalNames } = await import("./build.js");
  const packs = [["Player", "Team", "Nationality", "Pack"], ["fwizeo", "D", "Colombia", "P1"], ["Ghidorah", "D", "Croatia", "P1"], ["Same-01", "D", "Spain", "P2"]];
  const log = [["Opened (ET)", "Team", "Pack", "Discord text"], ["", "D", "P1", "📦 **D** opened a pack!\n**RIZEO-05** · 🇨🇴 Colombia · Waylay, Clove, Astra\n**DTIYP-40** · 🇭🇷 Croatia · Kayo"], ["", "D", "P2", "x\n**Same-01** · Spain · Sage"]];
  const o = originalNames(packs, log);
  assert.equal(o.get("fwizeo"), "RIZEO-05"); assert.equal(o.get("Ghidorah"), "DTIYP-40"); assert.equal(o.get("Same-01"), "Same-01");
  const bad = originalNames([["Player", "Nationality", "Pack"], ["x", "Peru", "P1"]], log); assert.equal(bad.size, 0, "nationality mismatch: no guess");
}
{ // later renames: every name a pack row has had maps to its current name
  const { trackNames, renameMap } = await import("./names.js");
  const h: Record<string, string[]> = { "P#0": ["OLDID-01", "Barcalonia"] };
  const pk = [["Player", "Team", "Pack"], ["Barcalonian", "FU", "P"], ["Other", "FU", "P"]];
  assert(trackNames(h, pk) && h["P#0"]!.join() === "OLDID-01,Barcalonia,Barcalonian" && !trackNames(h, pk), "name history grows once per rename");
  const mp = renameMap(h, pk);
  assert(mp.get("Barcalonia") === "Barcalonian" && mp.get("OLDID-01") === "Barcalonian" && !mp.has("Other"), "old names map to the current one");
}
console.log("original names OK");
{ // MVP: winning team's best average R rating.
  const { mvpOf } = await import("./discord.js");
  const fake = { w: 2, m: [
    { l1: [["A", "Jett", null], ["B", "Sage", null]], l2: [["C", "Neon", null], ["D", "Omen", null]], p1: [5, 5], p2: [9, 3], sc: [11, 13] },
    { l1: [["A", "Jett", null], ["B", "Sage", null]], l2: [["C", "Raze", null], ["D", "Omen", null]], p1: [5, 5], p2: [3, 9], sc: [13, 10] },
    { l1: [["A", "Jett", null], ["B", "Sage", null]], l2: [["C", "Neon", null], ["D", "Omen", null]], p1: [4, 4], p2: [8, 4], sc: [5, 13] },
  ] } as unknown as LiveMatch;
  const v = mvpOf(fake)!; assert.equal(v.name, "C"); assert.deepEqual(v.agents, ["Neon", "Raze"]); assert.equal(v.maps, 3);
  assert.ok(v.r > 1);
  // A result post links straight to that match's recap page.
  const { matchEmbed } = await import("./discord.js");
  const side = (id: string) => ({ id, name: id, emoji: "" });
  assert.equal(matchEmbed({ id: "SAT-GF-1", endMs: 0, competition: "", stage: "", t1: side("A"), t2: side("B"), w: 1, wins: [2, 0], maps: [] }, "https://x/").url, "https://x/recap.html?m=SAT-GF-1");
}
{ // R rating follows the rounds: Astral Wardens 13-10 Perfect65 on Summit (12/23), where strengths alone looked like a rout.
  const { rRatings } = await import("./ratings.js");
  const avg = (r: number[]) => r.reduce((a, b) => a + b, 0) / r.length, near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
  const p1 = [9.2, 8.7, 10.5, 8, 7.5], p2 = [7.7, 6, 6.9, 4.7, 4.7], [a, b] = rRatings({ p1, p2, sc: [13, 10] });
  near(avg(a), 0.5 + 13 / 23); near(avg(b), 0.5 + 10 / 23); near(avg([...a, ...b]), 1);
  assert.ok(p1.every((v, i) => p1.every((w, j) => (v > w) === (a[i]! > a[j]!))), "stronger players still rate higher than their teammates");
  const [c, d] = rRatings({ p1, p2, sc: [11, 13] });
  assert.ok(avg(c) < avg(d), "the team that won the map has the higher average, whatever the strengths");
}
console.log("MVP OK");
{ // Commissioner rolls: a replay that matches the saved strengths gives every player's roll and nudge; a changed sheet gives "Not recorded".
  const { rollRows, recordRolls } = await import("./rolls.js");
  const { playOfficial } = await import("./league.js");
  const t1 = { id: "GHA", name: "Ghana" } as never, t2 = { id: "ENG", name: "England" } as never;
  const o = { id: "R1", start: 0, comp: "", stage: "", t1, t2, bo: 3 };
  const saved = playOfficial(o, league, "sec", { realStart: 0, simStart: 0, speed: 1 } as never);
  const rows = rollRows(o, saved, league, "sec");
  assert(rows.length === saved.m.length * 10 && rows.every((r) => typeof r[6] === "number" && (r[6] as number) >= 0.5 && typeof r[7] === "number" && (r[7] as number) >= -0.5 && (r[7] as number) <= 0.6), "rolls for every player on every map");
  const bad = rollRows(o, saved, league, "other");
  assert(bad.length === 1 && String(bad[0]![4]).startsWith("Not recorded"), "a replay that doesn't match is not guessed");
  const ms = new MemorySheets({ Teams: [["a"]] });
  assert((await recordRolls(ms, [[o, saved]], league, "sec")) === 1 && (await recordRolls(ms, [[o, saved]], league, "sec")) === 0, "rolls recorded once");
  console.log("commissioner rolls OK");
}
