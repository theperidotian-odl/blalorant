// The Olympics standings post (src/standings.ts), on made-up results.
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { easternToMs } from "./calendar.js";
import { announce, loadAnnounce } from "./discord.js";
import type { Official } from "./league.js";
import type { LiveMatch } from "./live.js";
import { olympics } from "./olympics.js";
import { postTime, queueStandings, standingsPost } from "./standings.js";

const G: Record<string, string[]> = { A: ["A1", "A2", "A3", "A4"], B: ["B1", "B2", "B3", "B4"], C: ["C1", "C2", "C3", "C4"], D: ["D1", "D2", "D3", "D4"] };
const teams = Object.values(G).flat().map((id) => ({ id, name: `Nation ${id}`, emoji: "🏳", manager: id.endsWith("1") ? "Some Manager Name" : "NPC", national: true })) as unknown as Official["t1"][];
const t = (id: string) => teams.find((x) => x.id === id)!;
const sched: Official[] = [], res = new Map<string, LiveMatch>();
const result = (id: string, a: string, b: string) => res.set(id, { k: id, s: 0, e: 0, t1: { id: a, n: a }, t2: { id: b, n: b }, w: 1, wins: [2, 0], m: [{ sc: [13, 7] }, { sc: [13, 7] }] } as unknown as LiveMatch);
const ROUNDS: [number, number][][] = [[[0, 3], [1, 2]], [[0, 2], [1, 3]], [[0, 1], [2, 3]]];
for (const [g, ts] of Object.entries(G)) ROUNDS.forEach((rd, ri) => rd.forEach(([x, y], j) => {
  sched.push({ id: `OLY-${g}-G${ri + 1}-${j + 1}`, start: easternToMs(2027, 1, 6 + 4 * ri, 6 + j, 0), comp: "Olympics", stage: `Group ${g}, game ${ri + 1}`, t1: t(ts[x]!), t2: t(ts[y]!), bo: 3 });
}));
const play = (game: number) => sched.filter((m) => m.stage.endsWith(`game ${game}`)).forEach((m) => result(m.id, m.t1.id, m.t2.id));
const file = join(mkdtempSync(join(tmpdir(), "standings-")), "announce.json");
const at = easternToMs(2027, 1, 6, 16, 20);
assert.equal(postTime("2027-01-06"), at);

// Nothing until the day's matches are all finished, and not before 4:14 PM Eastern.
assert.equal(queueStandings(at, sched, res, teams, "x", file), false);
play(1);
assert.equal(queueStandings(at - 7 * 60_000, sched, res, teams, "x", file), false);
assert.equal(queueStandings(at + 7 * 3600_000, sched, res, teams, "x", file), false);
assert.equal(queueStandings(at - 5 * 60_000, sched, res, teams, "x", file), true);
assert.equal(queueStandings(at, sched, res, teams, "x", file), false, "once");
const n = loadAnnounce(file).notices[0]!;
assert.deepEqual([n.id, n.at, n.embed!.title], ["olympics-standings-2027-01-06", at, "Group standings after game 1"]);
assert.match(n.embed!.description, /1\. \*\*🏳 Nation A1 \(Some Manager Name\)\*\* · 1–0 · maps 2–0 · rounds \+12/);
assert.match(n.embed!.description, /\(NPC\)/);
// Sent at 4:20, not before.
const a = loadAnnounce(file);
assert.deepEqual((await announce(a, async () => 204, at - 60_000)).sent, []);
assert.deepEqual((await announce(a, async (e) => (e.length === 1 ? 204 : 400), at)).sent, [n.id]);
// No Olympics match that day: nothing.
assert.equal(standingsPost("2027-01-07", sched, res, teams, "x"), null);

play(2); play(3);
let p = standingsPost("2027-01-14", sched, res, teams, "x")!;
assert.equal(p.title, "Final group standings"); assert.match(p.description, /Quarterfinals/); assert.match(p.description, /<t:\d+:f>/);
const ko = () => olympics(sched, res, "x")!.rounds;
const playRound = (i: number) => ko()[i]!.matches.forEach((m) => result(m.k, m.a.id!, m.b.id!));
assert.equal(standingsPost("2027-01-19", sched, res, teams, "x"), null);
playRound(0);
p = standingsPost("2027-01-19", sched, res, teams, "x")!;
assert.equal(p.title, "Quarterfinals results"); assert.match(p.description, /Semifinals/);
playRound(1);
assert.equal(standingsPost("2027-01-21", sched, res, teams, "x")!.title, "Semifinals results");
playRound(2);
p = standingsPost("2027-01-22", sched, res, teams, "x")!;
assert.equal(p.title, "Final standings"); assert.match(p.description, /🥇 🏳 Nation/);
for (const d of ["06", "10", "14", "19", "21", "22"]) assert.ok(standingsPost(`2027-01-${d}`, sched, res, teams, "x")!.description.length <= 4096);
console.log("Standings selftest passed");
