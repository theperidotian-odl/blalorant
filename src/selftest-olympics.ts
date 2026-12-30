// The Olympics group tables and knockout bracket (src/olympics.ts), on made-up results.
import assert from "node:assert/strict";
import { easternToMs } from "./calendar.js";
import type { Official } from "./league.js";
import type { LiveMatch } from "./live.js";
import { olympics, withOlympics } from "./olympics.js";

const t = (id: string) => ({ id, name: id, national: true }) as Official["t1"];
const G: Record<string, string[]> = { A: ["A1", "A2", "A3", "A4"], B: ["B1", "B2", "B3", "B4"], C: ["C1", "C2", "C3", "C4"], D: ["D1", "D2", "D3", "D4"] };
const sched: Official[] = [], res = new Map<string, LiveMatch>();
const result = (id: string, a: string, b: string, maps: [number, number][]) => {
  const wins = [0, 1].map((i) => maps.filter((x) => x[i]! > x[1 - i]!).length) as [number, number];
  res.set(id, { k: id, s: 0, e: 0, t1: { id: a, n: a }, t2: { id: b, n: b }, w: wins[0] > wins[1] ? 1 : 2, wins, m: maps.map((sc) => ({ sc })) } as unknown as LiveMatch);
};
const ROUNDS: [number, number][][] = [[[0, 3], [1, 2]], [[0, 2], [1, 3]], [[0, 1], [2, 3]]];
for (const [g, ts] of Object.entries(G)) ROUNDS.forEach((rd, ri) => rd.forEach(([x, y], j) => {
  const id = `OLY-${g}${ri + 1}-${j + 1}`;
  sched.push({ id, start: easternToMs(2027, 1, 6 + 4 * ri, 8 + j, 0), comp: "Olympics", stage: `Group ${g}, game ${ri + 1}`, t1: t(ts[x]!), t2: t(ts[y]!), bo: 3 });
}));
const teams = Object.values(G).flat().map(t);

// Nothing played: tables list every team, the bracket has placeholders only, nothing joins the schedule.
let o = olympics(sched, res, "x")!;
assert.equal(o.groups.length, 4); assert.ok(o.groups.every((g) => g.rows.length === 4 && g.total === 6 && !g.done));
assert.deepEqual(o.rounds.map((r) => r.matches.length), [4, 2, 2]);
assert.equal(o.rounds[0]!.matches[0]!.a.ph, "Group A winner"); assert.equal(o.rounds[0]!.matches[0]!.b.ph, "Group D runner-up");
assert.equal(o.rounds[2]!.matches[0]!.a.ph, "Loser of match 5"); assert.equal(o.rounds[2]!.matches[1]!.bo, 5);
assert.equal(new Date(o.rounds[0]!.matches[0]!.s).toISOString(), "2027-01-18T16:00:00.000Z", "QF1 at 9 AM Mountain");
assert.equal(new Date(o.rounds[2]!.matches[1]!.s).toISOString(), "2027-01-21T18:00:00.000Z", "gold at 11 AM Mountain");
assert.equal(withOlympics(sched, res, teams, "x").length, 24);

// Every group: the listed order wins, except group B, where B1, B2, B3 each win one against the others on the same
// scores (three-way level on everything, head-to-head 1 each, so the draw decides) and group C, where C2 and C1 end level
// on everything (2 wins each, C2 lost to C4) but C2 beat C1, and C3 and C4 are level but C3 beat C4.
for (const m of sched) {
  const [a, b] = [m.t1.id, m.t2.id], g = a[0]!, ia = Number(a[1]), ib = Number(b[1]);
  let aWins = ia < ib;
  if (g === "B" && ia <= 3 && ib <= 3) aWins = (ia === 1 && ib === 2) || (ia === 2 && ib === 3) || (ia === 3 && ib === 1);
  const cWins = new Set(["21", "13", "14", "23", "42", "34"]);
  if (g === "C") aWins = cWins.has(`${ia}${ib}`);
  result(m.id, a, b, aWins ? [[13, 7], [13, 7]] : [[7, 13], [7, 13]]);
}
o = olympics(sched, res, "x")!;
assert.ok(o.groups.every((g) => g.done));
assert.deepEqual(o.groups[0]!.rows.map((r) => r.id), ["A1", "A2", "A3", "A4"]);
assert.deepEqual(o.groups[2]!.rows.map((r) => r.id), ["C2", "C1", "C3", "C4"]); assert.deepEqual(o.groups[2]!.rows.map((r) => r.h2h), [1, 0, 1, 0]);
const b = o.groups[1]!.rows.map((r) => r.id);
assert.equal(b[3], "B4"); assert.deepEqual(new Set(b.slice(0, 3)), new Set(["B1", "B2", "B3"]));
assert.deepEqual(olympics(sched, res, "x")!.groups[1]!.rows.map((r) => r.id), b, "the draw is the same on every build");
assert.deepEqual(o.rounds[0]!.matches.map((m) => [m.a.id, m.b.id]), [["A1", "D2"], [b[0], "C1"], ["C2", "A2"], ["D1", b[1]]]);

// The quarterfinals join the schedule; then results fill in the semis and the medal matches.
let s = withOlympics(sched, res, teams, "x");
assert.deepEqual(s.filter((m) => /QF/.test(m.id)).map((m) => m.stage), ["Quarterfinal", "Quarterfinal", "Quarterfinal", "Quarterfinal"]);
assert.ok(!s.some((m) => /SF|GOLD|BRONZE/.test(m.id)));
result("OLY-QF-1", "A1", "D2", [[13, 2], [13, 2]]); result("OLY-QF-2", "C1", b[0]!, [[13, 2], [13, 2]]);
result("OLY-QF-3", "C2", "A2", [[2, 13], [2, 13]]); result("OLY-QF-4", "D1", b[1]!, [[13, 2], [13, 2]]);
o = olympics(sched, res, "x")!;
assert.deepEqual(o.rounds[0]!.matches[1]!.wins, [0, 2], "wins are in bracket order (a, b), whatever side the result had");
assert.deepEqual(o.rounds[1]!.matches.map((m) => [m.a.id, m.b.id]), [["A1", "C1"], ["A2", "D1"]]);
result("OLY-SF-1", "A1", "C1", [[13, 2], [13, 2]]); result("OLY-SF-2", "A2", "D1", [[13, 2], [2, 13], [2, 13]]);
s = withOlympics(sched, res, teams, "x");
const gold = s.find((m) => m.id === "OLY-GOLD")!, bronze = s.find((m) => m.id === "OLY-BRONZE")!;
assert.deepEqual([gold.t1.id, gold.t2.id, gold.bo, gold.stage], ["A1", "D1", 5, "Gold medal match"]);
assert.deepEqual([bronze.t1.id, bronze.t2.id, bronze.bo], ["C1", "A2", 3]);
// A Schedule row with the match's ID replaces the made one.
const moved = { ...gold, start: gold.start + 3600_000, stage: "Gold medal match" };
assert.equal(withOlympics([...sched, moved], res, teams, "x").filter((m) => m.id === "OLY-GOLD")[0]!.start, moved.start);
assert.equal(olympics([...sched, moved], res, "x")!.rounds[2]!.matches[1]!.s, moved.start);
// No group games on the sheet: no Olympics.
assert.equal(olympics([], res, "x"), null);
console.log("Olympics selftest passed");
