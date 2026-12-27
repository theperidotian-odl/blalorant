// Checks src/elo.ts: Elo after matches, and which side tints the card.
import assert from "node:assert/strict";
import { ELO_START, eloTimeline, higherSeed } from "./elo.js";
import type { LiveMatch } from "./live.js";

const m = (k: string, a: string, b: string, s: number, w: 1 | 2) => ({ k, t1: { id: a, n: a }, t2: { id: b, n: b }, s, e: s + 10, w } as unknown as LiveMatch);
const done = [m("x1", "AAA", "BBB", 100, 2), m("x2", "BBB", "CCC", 200, 1)];
const line = eloTimeline(done);
assert.equal(line.length, 2);
assert.equal(line[0]!.elo.get("BBB"), ELO_START + 16);
assert.equal(line[0]!.elo.get("AAA"), ELO_START - 16);
const hi = higherSeed(done, null);
assert.equal(hi(m("n1", "AAA", "BBB", 1000, 1)), 2, "BBB has the higher Elo");
assert.equal(hi(m("n2", "BBB", "AAA", 1000, 1)), 1);
assert.equal(hi(m("n3", "AAA", "BBB", 50, 1)), 1, "before any match: a tie goes to Team 1");
assert.equal(hi(m("n4", "DDD", "EEE", 1000, 1)), 1, "unrated teams tie");
const sd = { human: null, npc: null, rounds: [{ name: "Round of 32", matches: [{ k: "SAT-R32-1", a: { seed: 1, id: "AAA" }, b: { seed: 32, id: "BBB" } }] }] } as never;
assert.equal(higherSeed(done, sd)(m("SAT-R32-1", "BBB", "AAA", 1000, 1)), 2, "a bracket seed beats Elo");
console.log("Elo: all tests passed");
