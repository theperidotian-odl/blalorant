// Plays the whole Saturnalia Showdown (both days, 32 teams) against an in-memory Command Center, one job and build at a time.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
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
const { seedOrder, showdown } = await import("./saturnalia.js");

const o32 = seedOrder(32);
assert.deepEqual(o32.slice(0, 4), [1, 32, 16, 17]); assert.equal(new Set(o32).size, 32);
for (let i = 0; i < 32; i += 2) assert.equal(o32[i]! + o32[i + 1]!, 33);
assert.ok(o32.indexOf(1) < 16 && o32.indexOf(2) >= 16, "seeds 1 and 2 can only meet in the final");

{ // Tiebreakers: series wins, map diff, round diff, head-to-head, then a draw that doesn't change.
  const t = (id: string) => ({ id, name: id }) as Official["t1"], sched: Official[] = [], res = new Map<string, LiveMatch>();
  const add = (a: string, b: string, maps: [number, number][]) => {
    const id = `${a}-${b}`, wins = [0, 1].map((i) => maps.filter((x) => x[i]! > x[1 - i]!).length) as [number, number];
    sched.push({ id, start: 0, comp: "Saturnalia Showdown", stage: "Human seeding round 1", t1: t(a), t2: t(b), bo: 3 });
    res.set(id, { k: id, t1: { id: a, n: a }, t2: { id: b, n: b }, w: wins[0] > wins[1] ? 1 : 2, wins, m: maps.map((sc) => ({ sc })) } as unknown as LiveMatch);
  };
  add("A", "B", [[13, 5], [13, 5]]);            // A: 1 win, +2 maps, +16
  add("C", "D", [[13, 9], [13, 9]]);            // C: 1 win, +2 maps, +8
  add("E", "F", [[13, 0], [11, 13], [13, 0]]);  // E: 1 win, +1 map, +24
  const order = () => showdown(sched, res, "x")!.human.rows.map((r) => r.id).join("");
  assert.equal(order(), "ACEFDB");
  // X beats Y, Y beats Z, Z beats W: X/W aside, Y and Z are level on everything; Y won their match.
  sched.length = 0; res.clear();
  add("Z", "W", [[13, 9], [13, 9]]); add("Y", "Z", [[13, 9], [13, 9]]); add("X", "Y", [[13, 9], [13, 9]]);
  assert.equal(order(), "XYZW");
}

const MAPS = ["Lotus", "Haven", "Sunset", "Bind", "Summit", "Corrode", "Abyss"], r = makeRng("saturnalia fixture");
const T = Array.from({ length: 32 }, (_, i) => ({ id: `${i < 12 ? "H" : "N"}${i}`, name: `Team ${i}` }));
const players: string[][] = [["Player", "Team", "Nationality", "Level", "Valley", "Peak", ...AGENTS]];
for (const t of T) for (let i = 0; i < 5; i++) players.push([`${t.id}-${i}`, t.name, "X", "10", "0.7", "1.3", ...AGENTS.map(() => String(1 + Math.floor(r() * 9)))]);
const comps: string[][] = [["Map", "Comp", "1", "2", "3", "4", "5"]];
for (const m of MAPS) comps.push([m, "Comp 1", ...[...AGENTS].sort(() => r() - 0.5).slice(0, 5)]);
const sched: string[][] = [["Date", "Time (ET)", "Competition", "Stage", "Team 1", "Team 2", "Best of", "Match ID"]];
const put = (hour: number, stage: string, a: number, b: number) => sched.push(["2026-12-22", `${hour}:00`, "Saturnalia Showdown", stage, T[a]!.id, T[b]!.id, "3"]);
for (let i = 0; i < 10; i++) put(6 + (i >> 1), "NPC seeding round 1", 12 + 2 * i, 13 + 2 * i);
for (let i = 0; i < 6; i++) put(11 + (i >> 1), "Human seeding round 1", 2 * i, 2 * i + 1);
for (let i = 0; i < 6; i++) put(14 + (i >> 1), "Human seeding round 2", 2 * i, (2 * i + 3) % 12);
for (let i = 0; i < 10; i++) put(17 + (i >> 1), "NPC seeding round 2", 12 + 2 * i, 12 + (2 * i + 3) % 20);
const sheet = new MemorySheets({
  Teams: [["Code", "Name", "Emoji", "Primary", "Secondary", "Competition", "Region", "Manager"], ...T.map((t, i) => [t.id, t.name, "", "#112233", "", "", "", i < 12 ? "Someone" : "NPC"])],
  Players: players, Comps: comps, Settings: [["Setting", "Value"], ["Exhibitions", "Off"]], Schedule: sched, Calendar: [["Real start (ET)", "Sim start"]],
});
type Pub = { human: { rows: { id: string; seed: number }[]; played: number }; npc: { rows: { id: string; seed: number }[] }; rounds: { name: string; matches: { k: string; s: number; w: number; a: { id: string | null }; b: { id: string | null } }[] }[] | null };
const et = (d: number, h: number, m = 0) => Date.UTC(2026, 11, d, h + 5, m);
const log = console.log;
const at = async (now: number) => { await runJob(sheet, "secret", now); console.log = () => {}; try { await build(sheet, "secret", "_site", now); } finally { console.log = log; } return JSON.parse(readFileSync("_site/data/saturnalia.json", "utf8")) as Pub; };
const scheduled = () => (JSON.parse(readFileSync("_site/data/schedule.json", "utf8")) as { matches: { k: string; s: number; t1: string; t2: string; bo: number }[] }).matches;

for (let h = 6; h < 16; h++) { const d = await at(et(22, h, 55)); assert.equal(d.rounds, null, "no bracket yet"); assert.deepEqual([d.human.rows, d.npc.rows], [[], []]); }
let d = await at(et(22, 16, 59));
assert.equal(d.human.rows.length, 12); assert.deepEqual(d.human.rows.map((x) => x.seed), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
assert.ok(d.human.rows.every((x) => x.id.startsWith("H"))); assert.equal(d.npc.rows.length, 0);
assert.equal(d.rounds![0]!.matches.flatMap((m) => [m.a.id, m.b.id]).filter(Boolean).length, 12);
assert.equal(scheduled().length, 32, "no bracket match without both teams");
for (let h = 17; h < 22; h++) d = await at(et(22, h, 59));
assert.deepEqual(d.npc.rows.map((x) => x.seed), Array.from({ length: 20 }, (_, i) => 13 + i));
assert.equal(scheduled().length, 48, "the round of 32 is scheduled");
assert.equal(scheduled().filter((m) => m.s === et(23, 6)).length, 2);

// Match day two, every 5 minutes: never more than two matches at once, and no result before its match has ended.
for (let now = et(23, 5, 50); now <= et(23, 23, 30); now += 300_000) {
  d = await at(now);
  const res = new Map((JSON.parse(readFileSync("_site/data/results.json", "utf8")) as { matches: LiveMatch[] }).matches.map((m) => [m.k, m]));
  for (const m of d.rounds!.flatMap((x) => x.matches)) if (m.w) assert.ok(res.get(m.k)!.e <= now, "no early results");
}
const all = d.rounds!.flatMap((x) => x.matches), byStart = new Map<number, number>();
assert.equal(all.length, 31); assert.ok(all.every((m) => m.w), "every match was played");
all.forEach((m) => byStart.set(m.s, (byStart.get(m.s) ?? 0) + 1)); assert.ok([...byStart.values()].every((n) => n <= 2));
assert.equal(all[30]!.s, et(23, 21)); assert.equal(scheduled().find((m) => m.k === "SAT-GF-1")!.bo, 5);
d.rounds!.slice(1).forEach((x, i) => x.matches.forEach((m, j) => {
  const from = [0, 1].map((q) => { const f = d.rounds![i]!.matches[2 * j + q]!; return f.w === 1 ? f.a.id : f.b.id; });
  assert.deepEqual([m.a.id, m.b.id].sort(), from.sort(), "winners advance");
}));
console.log("Saturnalia seeding and bracket OK");
