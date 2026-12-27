// Tests the tournament host-city rules in src/hosts.ts against the real pool.
import assert from "node:assert/strict";
import { INTERNATIONAL, REGIONS, cityWeight, loadCities, odds, openRegions, rollEvent, tierWeight, type EventKind, type HostHistory } from "./hosts.js";
import { makeRng } from "./rng.js";

const cities = loadCities();
assert.equal(cities.length, 171);
assert.ok(!cities.some((c) => c.name === "Tel Aviv"));
assert.equal(Object.keys(REGIONS).length, 6);
assert.ok(Math.abs(tierWeight("Alpha++") - 1.3 ** 9) < 1e-9 && tierWeight("Gamma−") === 1);

// Odds Peridot saw on 12/26: NYC 12.2% of North America, 2.03% overall; London 0.98% overall.
const o = odds("lockin", 1, { events: [] }, cities);
const nyc = o.find((x) => x.city.name === "New York City")!, lon = o.find((x) => x.city.name === "London")!;
assert.equal(nyc.inRegion.toFixed(3), "0.122"); assert.equal(nyc.overall.toFixed(4), "0.0203"); assert.equal(lon.overall.toFixed(4), "0.0098");
assert.ok(Math.abs(o.reduce((s, x) => s + x.overall, 0) - 1) < 1e-9);

// Many seasons: no city twice in a season, no region with two Masters/Champions, international venues share a region.
const season: EventKind[] = ["lockin", "masters", "masters", "champions", "playoffs"];
const h: HostHistory = { events: [] };
const regionCount: Record<string, number> = {};
for (let s = 1; s <= 300; s++) {
  for (const [i, k] of season.entries()) {
    const e = rollEvent(makeRng(`t${s}-${i}`), k, s, `${k} ${i}`, h, cities);
    if (INTERNATIONAL.includes(k)) { assert.equal(e.venues.length, 2); assert.notEqual(e.venues[0]!.city, e.venues[1]!.city); }
    assert.ok(e.venues.every((v) => v.region === e.region));
    h.events.push(e); regionCount[e.region] = (regionCount[e.region] ?? 0) + 1;
  }
  const evs = h.events.filter((e) => e.season === s);
  const names = evs.flatMap((e) => e.venues.map((v) => v.city));
  assert.equal(new Set(names).size, names.length, `season ${s} repeats a city`);
  const intl = evs.filter((e) => INTERNATIONAL.includes(e.kind)).map((e) => e.region);
  assert.equal(new Set(intl).size, intl.length, `season ${s} repeats a Masters/Champions region`);
}
for (const r of Object.keys(REGIONS)) assert.ok((regionCount[r] ?? 0) > 150, `${r} came up only ${regionCount[r]} times`);

// Recent hosts count less; a city hosting this season can't be drawn again.
const tokyo = cities.find((c) => c.name === "Tokyo")!;
const hist = (season: number): HostHistory => ({ events: [{ id: "x", season, kind: "lockin", name: "x", region: "PAC", rolledAt: "", venues: [{ stage: "Venue", city: "Tokyo", country: "Japan", flag: "", region: "PAC" }] }] });
assert.equal(cityWeight(tokyo, 5, hist(5)), 0);
assert.equal(cityWeight(tokyo, 5, hist(4)), tierWeight("Alpha+") * 0.5);
assert.equal(cityWeight(tokyo, 5, hist(3)), tierWeight("Alpha+") * 0.75);
assert.equal(cityWeight(tokyo, 5, hist(2)), tierWeight("Alpha+"));
// After Masters in Pacific, Pacific can't get Champions but can still get Playoffs.
const m: HostHistory = { events: [{ ...hist(1).events[0]!, kind: "masters" }] };
assert.ok(!openRegions("champions", 1, m, cities).includes("PAC"));
assert.ok(openRegions("playoffs", 1, m, cities).includes("PAC"));
console.log("hosts selftest passed");
