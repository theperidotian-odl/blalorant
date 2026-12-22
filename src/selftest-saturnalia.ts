// Plays the whole Saturnalia Showdown (both days, 32 teams) against an in-memory Command Center, one job and build at a time.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AGENTS } from "./engine/types.js";
import type { Official } from "./league.js";
import type { LiveMatch } from "./live.js";
import { makeRng } from "./rng.js";
import { MemorySheets } from "./sheet/memory.js";

process.chdir(mkdtempSync(join(tmpdir(), "sat-")));
const { build } = await import("./build.js");
const { runJob } = await import("./job.js");
const { exhibitionWinShare, hidesExhibition, seedOrder, showdown } = await import("./saturnalia.js");

const o32 = seedOrder(32);
assert.deepEqual(o32.slice(0, 4), [1, 32, 16, 17]); assert.equal(new Set(o32).size, 32);
for (let i = 0; i < 32; i += 2) assert.equal(o32[i]! + o32[i + 1]!, 33);
assert.ok(o32.indexOf(1) < 16 && o32.indexOf(2) >= 16, "seeds 1 and 2 can only meet in the final");

{ // Tiebreakers: series wins, map diff, round diff, then exhibition win share (human) or a draw (NPC).
  const t = (id: string) => ({ id, name: id }) as Official["t1"], sched: Official[] = [], res = new Map<string, LiveMatch>();
  const add = (a: string, b: string, maps: [number, number][]) => {
    const id = `${a}-${b}`, wins = [0, 1].map((i) => maps.filter((x) => x[i]! > x[1 - i]!).length) as [number, number];
    sched.push({ id, start: 0, comp: "Saturnalia Showdown", stage: "Human seeding round 1", t1: t(a), t2: t(b), bo: 3 });
    res.set(id, { k: id, s: 0, t1: { id: a, n: a }, t2: { id: b, n: b }, w: wins[0] > wins[1] ? 1 : 2, wins, m: maps.map((sc) => ({ sc })) } as unknown as LiveMatch);
  };
  add("A", "B", [[13, 5], [13, 5]]);            // A: 1 win, +2 maps, +16
  add("C", "D", [[13, 9], [13, 9]]);            // C: 1 win, +2 maps, +8
  add("E", "F", [[13, 0], [11, 13], [13, 0]]);  // E: 1 win, +1 map, +24
  let exh = new Map<string, number>();
  const order = () => showdown(sched, res, "x", exh)!.human.rows.map((r) => r.id).join("");
  assert.equal(order(), "ACEFDB");
  // Level on everything: human teams by exhibition win share, whatever the match between them said.
  sched.length = 0; res.clear();
  add("P", "Q", [[13, 9], [13, 9]]); add("R", "S", [[13, 9], [13, 9]]);
  exh = new Map([["P", 0.4], ["R", 0.6], ["Q", 0.55], ["S", 0.5]]);
  assert.equal(order(), "RPQS"); assert.equal(showdown(sched, res, "x", exh)!.human.rows[0]!.exh, 0.6);
  exh.delete("P"); // never played one: counts as 50%, between R (60%) and a 40% team
  assert.equal(order()[0], "R"); exh.set("R", 0.4); assert.equal(order()[0], "P"); assert.ok(showdown(sched, res, "x", exh)!.human.rows[0]!.noExh);
  // NPC teams: a random draw, the same on every build, and exhibitions play no part.
  for (const o of sched) o.stage = "NPC seeding round 1";
  sched.push({ ...sched[0]!, id: "h", stage: "Human seeding round 1" });
  const npc = (s: string, e: Map<string, number>) => showdown(sched, res, s, e)!.npc.rows.map((r) => r.id).join("");
  assert.equal(npc("x", exh), npc("x", new Map())); assert.ok(new Set([..."abcdefgh"].map((s) => npc(s, exh))).size > 1);
  assert.deepEqual([...exhibitionWinShare([...res.values()])].sort(), [["P", 1], ["Q", 0], ["R", 1], ["S", 0]]);
}

const MAPS = ["Lotus", "Haven", "Sunset", "Bind", "Summit", "Corrode", "Abyss"], r = makeRng("saturnalia fixture");
const T = Array.from({ length: 32 }, (_, i) => ({ id: `${i < 14 ? "H" : "N"}${i}`, name: `Team ${i}` }));
const players: string[][] = [["Player", "Team", "Nationality", "Level", "Valley", "Peak", ...AGENTS]];
for (const t of T) for (let i = 0; i < 5; i++) players.push([`${t.id}-${i}`, t.name, "X", "10", "0.7", "1.3", ...AGENTS.map(() => String(1 + Math.floor(r() * 9)))]);
const comps: string[][] = [["Map", "Comp", "1", "2", "3", "4", "5"]];
for (const m of MAPS) comps.push([m, "Comp 1", ...[...AGENTS].sort(() => r() - 0.5).slice(0, 5)]);
const sched: string[][] = [["Date", "Time (ET)", "Competition", "Stage", "Team 1", "Team 2", "Best of", "Match ID"]];
const put = (hour: number, stage: string, a: number, b: number) => sched.push(["2026-12-22", `${hour}:00`, "Saturnalia Showdown", stage, T[a]!.id, T[b]!.id, "3"]);
// As on 12/22: 14 human and 18 NPC teams; the last human round 1 match is in the same hour as the first of round 2.
for (let i = 0; i < 9; i++) put(6 + (i >> 1), "NPC seeding round 1", 14 + 2 * i, 15 + 2 * i);
for (let i = 0; i < 7; i++) put(11 + (i >> 1), "Human seeding round 1", 2 * i, 2 * i + 1);
for (let i = 0; i < 7; i++) put(14 + ((i + 1) >> 1), "Human seeding round 2", 2 * i, (2 * i + 3) % 14);
for (let i = 0; i < 9; i++) put(18 + (i >> 1), "NPC seeding round 2", 14 + 2 * i, 14 + (2 * i + 3) % 18);
const sheet = new MemorySheets({
  Teams: [["Code", "Name", "Emoji", "Primary", "Secondary", "Competition", "Region", "Manager"], ...T.map((t, i) => [t.id, t.name, "", "#112233", "", "", "", i < 14 ? "Someone" : "NPC"])],
  Players: players, Comps: comps, Settings: [["Setting", "Value"], ["Exhibitions", "Off"]], Schedule: sched, Calendar: [["Real start (ET)", "Sim start"]],
});
type G = { rows: { id: string; seed: number; w: number }[]; played: number; done: boolean };
type Pub = { human: G; npc: G; rounds: { name: string; matches: { k: string; n: number; s: number; w: number; a: { id: string | null; from?: number }; b: { id: string | null; from?: number } }[] }[] | null };
const et = (d: number, h: number, m = 0) => Date.UTC(2026, 11, d, h + 5, m);
const log = console.log;
const at = async (now: number) => { await runJob(sheet, "secret", now); console.log = () => {}; try { await build(sheet, "secret", "_site", now); } finally { console.log = log; } return JSON.parse(readFileSync("_site/data/saturnalia.json", "utf8")) as Pub; };
const scheduled = () => (JSON.parse(readFileSync("_site/data/schedule.json", "utf8")) as { matches: { k: string; s: number; t1: string; t2: string; bo: number }[] }).matches;

// Kept exhibitions: in Match history until the last seeding match has finished, then gone from the site but still on file.
mkdirSync("data/history-exh", { recursive: true });
const kept = JSON.stringify({ matches: [{ k: "EXH-old", label: "Exhibition", s: et(21, 9), e: et(21, 9, 30), t1: { id: "H0" }, t2: { id: "H1" }, w: 1, wins: [2, 0], m: [], lu: [] }] });
writeFileSync("data/history-exh/2026-12-21.json", kept);
const exhShown = () => (JSON.parse(readFileSync("_site/data/history.json", "utf8")) as { matches: { x: number }[] }).matches.filter((m) => m.x).length;
for (let h = 6; h < 17; h++) { const d = await at(et(22, h, 55)); assert.equal(d.rounds!.flatMap((x) => x.matches).length, 31); assert.ok(d.rounds!.every((x) => x.matches.every((m) => !m.a.id && !m.b.id)), "no teams in the bracket yet"); 
  // Live standings: every team from the start, counting finished matches only.
  assert.deepEqual([d.human.rows.length, d.npc.rows.length, d.human.done, d.npc.done], [14, 18, false, false]);
  const w = [...d.human.rows, ...d.npc.rows].reduce((n, x) => n + x.w, 0); assert.equal(w, d.human.played + d.npc.played);
}
let d = await at(et(22, 17, 59));
assert.equal(d.human.rows.length, 14); assert.deepEqual(d.human.rows.map((x) => x.seed), Array.from({ length: 14 }, (_, i) => 1 + i));
assert.ok(d.human.rows.every((x) => x.id.startsWith("H"))); assert.equal(d.human.done, true); assert.equal(d.npc.done, false);
assert.equal(d.rounds![0]!.matches.flatMap((m) => [m.a.id, m.b.id]).filter(Boolean).length, 14);
assert.equal(scheduled().length, 32, "no bracket match without both teams");
for (let h = 18; h < 22; h++) d = await at(et(22, h, 59));
await at(et(22, 22, 5)); assert.equal(exhShown(), 1, "exhibitions stay until seeding is over"); assert.ok(existsSync("_site/data/exh/2026-12-21.json"));
const seedsBefore = JSON.stringify(d.human.rows); rmSync("_site", { recursive: true });
d = await at(et(22, 22, 59));
assert.equal(exhShown(), 0, "then they leave Match history"); assert.ok(!existsSync("_site/data/exh/2026-12-21.json"));
assert.equal(readFileSync("data/history-exh/2026-12-21.json", "utf8"), kept, "still on file");
assert.equal(JSON.stringify(d.human.rows), seedsBefore, "the human seeds do not move");
assert.deepEqual(d.npc.rows.map((x) => x.seed), Array.from({ length: 18 }, (_, i) => 15 + i));
assert.equal(scheduled().length, 48, "the round of 32 is scheduled");
{ // Round of 32 order: 16 v 17 up to 1 v 32, two an hour. Later rounds: top to bottom.
  const seed = (id: string | null) => [...d.human.rows, ...d.npc.rows].find((x) => x.id === id)!.seed;
  const first = d.rounds![0]!.matches.map((m) => ({ s: m.s, top: seed(m.a.id) })).sort((a, b) => a.s - b.s || b.top - a.top);
  assert.deepEqual(first.map((x) => x.top), [16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
  assert.deepEqual(first.map((x) => x.s), first.map((_, i) => et(23, 6 + (i >> 1))));
  assert.deepEqual(d.rounds![1]!.matches.map((m) => m.s), [14, 14, 15, 15, 16, 16, 17, 17].map((h) => et(23, h)));
}

// Match day two, every 5 minutes: never more than two matches at once, and no result before its match has ended.
for (let now = et(23, 5, 50); now <= et(23, 23, 30); now += 300_000) {
  d = await at(now);
  const res = new Map((JSON.parse(readFileSync("_site/data/results.json", "utf8")) as { matches: LiveMatch[] }).matches.map((m) => [m.k, m]));
  for (const m of d.rounds!.flatMap((x) => x.matches)) if (m.w) assert.ok(res.get(m.k)!.e <= now, "no early results");
}
const all = d.rounds!.flatMap((x) => x.matches), byStart = new Map<number, number>();
assert.equal(all.length, 31); assert.deepEqual([...all].sort((a, b) => a.n - b.n).map((m) => m.s), all.map((m) => m.s).sort((a, b) => a - b), "numbered in playing order"); assert.ok(all.every((m) => m.w), "every match was played");
all.forEach((m) => byStart.set(m.s, (byStart.get(m.s) ?? 0) + 1)); assert.ok([...byStart.values()].every((n) => n <= 2));
assert.equal(all[30]!.s, et(23, 21)); assert.equal(scheduled().find((m) => m.k === "SAT-GF-1")!.bo, 5);
d.rounds!.slice(1).forEach((x, i) => x.matches.forEach((m, j) => {
  const from = [0, 1].map((q) => { const f = d.rounds![i]!.matches[2 * j + q]!; return f.w === 1 ? f.a.id : f.b.id; });
  assert.deepEqual([m.a.id, m.b.id].sort(), from.sort(), "winners advance");
  assert.deepEqual([m.a.from, m.b.from].sort(), [0, 1].map((q) => d.rounds![i]!.matches[2 * j + q]!.n).sort());
}));
assert.equal(exhShown(), 0);
assert.ok(hidesExhibition(null, et(24, 0))({ s: et(21, 9) }) && !hidesExhibition(null, et(24, 0))({ s: et(23, 23) }), "hidden for good; later exhibitions show");
assert.equal(exhibitionWinShare([{ s: et(24, 0), w: 1, t1: { id: "A" }, t2: { id: "B" } } as LiveMatch]).size, 0, "later exhibitions never move a seed");
console.log("Saturnalia seeding and bracket OK");
