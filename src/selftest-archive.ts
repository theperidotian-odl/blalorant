// The archived events against the saved results: every score, map, MVP and roster must match. Run with npm test.
import assert from "node:assert/strict";
import { readArchive } from "./archive.js";
import { mvpOf } from "./discord.js";
import { readFrozen } from "./league.js";
import { readNames } from "./names.js";

const frozen = readFrozen(), events = readArchive(), known = new Set(Object.values(readNames()).flat());
assert.ok(events.length);
for (const e of events) {
  const ids = new Set(e.teams.map((t) => t.id));
  assert.equal(ids.size, e.teams.length);
  for (const t of e.teams) for (const p of t.players) assert.ok(known.has(p), `${e.id}: unknown player ${p}`);
  const uses = e.matches.flatMap((m) => m.maps).length;
  assert.equal(e.maps.reduce((n, m) => n + m.n, 0), uses);
  for (const m of e.matches) {
    const f = frozen.get(m.k); assert.ok(f, `${m.k} has no saved result`);
    assert.deepEqual([m.t1, m.t2, m.wins, m.s, m.stage], [f.t1.id, f.t2.id, f.wins, f.s, f.stage]);
    assert.deepEqual(m.maps, f.m.map((x) => [x.map, ...x.sc]));
    assert.equal(m.r, mvpOf(f)!.r, `${m.k} MVP rating`);
    assert.ok(ids.has(m.t1) && ids.has(m.t2));
    assert.ok(e.teams.find((t) => t.id === (m.wins[0] > m.wins[1] ? m.t1 : m.t2))!.players.includes(m.mvp), `${m.k} MVP plays for the winner`);
  }
  assert.equal(e.teams.filter((t) => t.place[0] === 1 && t.place[1] === 1).length, 1, "one champion");
}
console.log(`Archive OK (${events.length} event${events.length === 1 ? "" : "s"})`);
