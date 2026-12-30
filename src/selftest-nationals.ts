// Tests national teams next to clubs: who plays, the switch, scheduling, separate stats, rolls and the Status column.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rosterOf } from "./engine/match.js";
import { AGENTS } from "./engine/types.js";
import { makeRng } from "./rng.js";
import { MemorySheets } from "./sheet/memory.js";

process.chdir(mkdtempSync(join(tmpdir(), "nations-")));
mkdirSync("data");
const { build } = await import("./build.js");
const { runJob } = await import("./job.js");
const { loadLeague } = await import("./engine/data.js");
const { teamsFromSheet } = await import("./teams.js");
const { exhibitionField, readFrozen } = await import("./league.js");
const { makeNations, parseNations, withNations } = await import("./nationals.js");

const MAPS = ["Lotus", "Haven", "Sunset", "Bind", "Summit", "Corrode", "Abyss"], r = makeRng("nations"), START = Date.UTC(2026, 11, 26, 17); // noon ET
const head = ["Player", "Team", "Nationality", "Level", "XP", "Valley", "Peak", "Equipped item", "Pulled by", "Pack", "Pulled (ET)", ...AGENTS];
// Peru's players are on both clubs and free agency; P0-P4 are much weaker than P5-P9.
const player = (n: string, team: string, nat: string, stat: number) => [n, team, nat, "30", "3000", "0.8", "1.2", "", "RED", "K-" + n, "", ...AGENTS.map(() => String(stat + Math.floor(r() * 3)))];
const packs = [head,
  ...[0, 1, 2, 3, 4].map((i) => player(`P${i}`, "Red", "Peru", 2)), ...[5, 6, 7].map((i) => player(`P${i}`, "Blue", "Peru", 20)), ...[8, 9].map((i) => player(`P${i}`, "Free Agent", "Peru", 20)),
  player("C0", "Blue", "Chad", 10), player("C1", "Blue", "Chad", 10), ...[2, 3, 4].map((i) => player(`C${i}`, "Free Agent", "Chad", 10)), player("S0", "Free Agent", "Spain", 10)];
const comps = [["Map", "Comp", "1", "2", "3", "4", "5"], ...MAPS.map((m) => [m, "Comp 1", "Jett", "Sova", "Omen", "Sage", "Cypher"])];
const natHead = ["Code", "Nation", "Emoji", "Primary", "Secondary", "Region", "Manager", "Player 1", "Player 2", "Player 3", "Player 4", "Player 5", "Status", "On Rosters"];
const sheet = (on: string, nations: string[][]) => new MemorySheets({
  Teams: [["Code", "Name", "Emoji", "Primary", "Secondary", "Competition", "Region", "Manager"], ["RED", "Red", "", "", "", "", "", "Ann"], ["BLU", "Blue", "", "", "", "", "", "NPC"]],
  Players: [["Player", "Team", "Valley", "Peak", "Jett"]], "Pack Players": packs, Comps: comps, "National Teams": [natHead, ...nations],
  Settings: [["Setting", "Value"], ["Exhibitions", "Off"], ["National teams", on]],
  Schedule: [["Date", "Time (ET)", "Competition", "Stage", "Team 1", "Team 2", "Best of", "Match ID"],
    ["2026-12-26", "12:00", "Olympics", "Group", "Peru", "CHA", "3", "NAT-1"], ["2026-12-26", "12:00", "Friendly", "", "RED", "BLU", "3", "CLUB-1"], ["2026-12-26", "12:00", "Olympics", "Group", "Peru", "Spain", "3", "NAT-2"]],
});
const PERU = ["PER", "Peru", "🇵🇪", "", "", "", "ann "], CHAD = ["CHA", "Chad", "🇹🇩", "", "", "", "NPC"], SPAIN = ["ESP", "Spain", "🇪🇸", "", "", "", "Nobody"];
const five = async (row: string[]) => (await loadLeague(sheet("On", [row]))).nations![0]!;

assert.deepEqual((await five(PERU)).five, ["P5", "P6", "P7", "P8", "P9"], "no picks: the strongest five, free agents too");
assert.deepEqual((await five([...PERU, "P0", "p1", "P2", "P3", "P4"])).five, ["P0", "P1", "P2", "P3", "P4"], "the manager's picks play even when others are stronger");
{ const n = await five([...PERU, "P0", "C0", "P0"]); assert.ok(n.five.includes("P0")); assert.equal(n.five.length, 5); assert.equal(n.picked, 1); assert.deepEqual(n.unknown, ["C0"]); assert.equal(n.five.filter((p) => /^P[1-4]$/.test(p)).length, 0); }
{ // A pick follows a renamed player.
  const l = await loadLeague(sheet("On", [PERU])), rows = parseNations([natHead, [...PERU, "Old"]]);
  assert.deepEqual(makeNations(rows, l.players, l.comps, new Map([["Old", "P3"]]))[0]!.five.includes("P3"), true);
}
{ // The job writes a pick saved under an old name back as the current name (Peridot 12/30), and leaves the rest alone.
  const { checkNations } = await import("./nationals.js");
  const s = sheet("On", [[...PERU, "P0", "Old", "P2", "P3", "Gone"]]), l = await loadLeague(s), { teams } = await teamsFromSheet(s);
  await checkNations(s, l, teams, new Map([["Old", "P1"], ["Gone", "C0"]]));
  assert.deepEqual((await s.getValues("'National Teams'!H2:L2"))[0], ["P0", "P1", "P2", "P3", "Gone"]);
}
{ // Clubs are untouched, and nations never join the exhibitions.
  const s = sheet("On", [PERU, CHAD, SPAIN]), l = await loadLeague(s), { teams } = await teamsFromSheet(s);
  assert.equal(rosterOf("Red", l).length, 5); assert.equal(rosterOf("Peru", l).length, 5); assert.equal(rosterOf("Spain", l).length, 1);
  assert.deepEqual(exhibitionField(teams, l).map((t) => t.id), ["RED", "BLU"]);
  const w: string[] = [], clash = await loadLeague(sheet("On", [["RED", "Peru"], CHAD]));
  assert.deepEqual(withNations(teams, clash, (x) => w.push(x)).map((t) => t.id), ["RED", "BLU", "CHA"]); assert.equal(w.length, 1);
}
{ // An automatic five is never shown ahead of a match; a picked one is.
  for (const [row, shown] of [[PERU, false], [[...PERU.slice(0, 6), "NPC", "", "", "", "", "", "", "yes"], false], [[...PERU, "P0"], false], [[...PERU, "P0", "P1", "P2", "P3", "P4"], true]] as [string[], boolean][]) {
    const s = sheet("On", [row]); await build(s, "secret", "_hid", START - 24 * 3600_000);
    const ro = JSON.parse(readFileSync("_hid/rosters.json", "utf8")).nations[0], five = JSON.parse(readFileSync("_hid/players.json", "utf8")).players.filter((c: { nf?: number }) => c.nf);
    assert.equal(ro.players.length, shown ? 5 : 0); assert.equal(ro.comps.length, shown ? 7 : 0); assert.equal(five.length, shown ? 5 : 0); assert.equal(ro.pool.length, 10);
  }
}
{ // Team Rosters lists nations with a human manager, plus the ones marked in On Rosters.
  const s = sheet("On", [PERU, CHAD, ["ESP", "Spain", "", "", "", "", "", "", "", "", "", "", "", "Yes"]]); await build(s, "secret", "_list", START - 24 * 3600_000);
  assert.deepEqual(JSON.parse(readFileSync("_list/rosters.json", "utf8")).nations.map((n: { id: string }) => n.id), ["PER", "ESP"]);
}
{ // Off: nothing about national teams is published and their matches are left out.
  const s = sheet("Off", [PERU, CHAD]); assert.equal((await loadLeague(s)).nations, undefined);
  await build(s, "secret", "_off", START - 3600_000);
  assert.ok(!/Peru"|"nt"|nations/.test(readFileSync("_off/branding.json", "utf8") + readFileSync("_off/rosters.json", "utf8").replaceAll('"nat":"Peru"', "")));
  assert.equal(JSON.parse(readFileSync("_off/data/schedule.json", "utf8")).matches.length, 1);
}
{ // On: a national match is locked with its five, played, frozen, posted, and kept apart in Stats.
  const s = sheet("On", [PERU, CHAD, SPAIN]);
  await runJob(s, "secret", START - 60_000);
  assert.deepEqual(s.rows("National Teams").slice(1).map((x) => x[12]), ["10 players · no five picked yet", "5 players · automatic five", '1 player · needs 4 more to play · Problem: no club on the Teams tab has the manager "Nobody"']);
  s.setTab("National Teams", [natHead, [...PERU, "P0", "P1", "P2", "P3", "P4"], CHAD, SPAIN]); // too late for this match
  const end = START + 4 * 3600_000, j = await runJob(s, "secret", end);
  assert.deepEqual(j.frozen.sort(), ["CLUB-1", "NAT-1"]); assert.ok(j.warnings.some((x) => x.includes("NAT-2")));
  assert.equal(s.rows("National Teams")[1]![12], "10 players · five picked");
  const m = readFrozen().get("NAT-1")!; assert.equal(m.nat, 1); assert.deepEqual(m.m[0]!.l1.map((x) => x[0]).sort(), ["P5", "P6", "P7", "P8", "P9"]);
  assert.equal(readFrozen().get("CLUB-1")!.nat, undefined);
  assert.ok(s.rows("Rolls").filter((x) => x[0] === "NAT-1").every((x) => x[2]), "rolls recorded although the five changed since");
  { // Ledger (commissioner only): one row per player per match from the first Olympics match on; same-time club matches too.
    const lg = s.rows("Ledger"), body = lg.slice(1);
    assert.equal(lg[0]![10], "Avg R"); assert.deepEqual([...new Set(body.map((x) => x[1]))].sort(), ["CLUB-1", "NAT-1"]); assert.equal(body.length, 20);
    const nat = body.filter((x) => x[1] === "NAT-1"), mean = nat.reduce((a, x) => a + Number(x[10]) * Number(x[8]), 0) / nat.reduce((a, x) => a + Number(x[8]), 0);
    assert.ok(Math.abs(mean - 1) < 0.02, `the ten players' R averages 1 (${mean})`); assert.ok(nat.every((x) => /^[WL] \d–\d$/.test(x[6]!) && x[11]));
    assert.deepEqual(nat.filter((x) => x[4] === "Peru").map((x) => x[7]).sort(), ["P5", "P6", "P7", "P8", "P9"]);
    await runJob(s, "secret", end + 60_000); assert.equal(s.rows("Ledger").length, lg.length, "nothing logged twice");
  }
  assert.match(readFileSync("data/announce.json", "utf8"), /🇵🇪/);
  await build(s, "secret", "_on", end);
  const read = (f: string) => JSON.parse(readFileSync(`_on/${f}`, "utf8"));
  const rt = read("data/ratings.json"), club = rt.seasons["Friendly"], nat = rt.seasons["Olympics (national teams)"];
  assert.ok(club.every((p: { t: string }) => ["RED", "BLU"].includes(p.t))); assert.ok(nat.every((p: { t: string }) => ["PER", "CHA"].includes(p.t))); assert.equal(nat.length, 10);
  assert.ok(!rt.players.some((p: { n: string }) => p.n === "P9"), "P9 has only played for Peru, so the club list leaves them out");
  assert.equal(read("data/results.json").matches.find((x: { k: string }) => x.k === "NAT-1").season, "Olympics (national teams)");
  const cards = read("players.json").players, card = (n: string) => cards.find((c: { n: string }) => c.n === n);
  assert.equal(card("P5").t, "BLU"); assert.equal(card("P5").nt, "PER"); assert.equal(card("P5").nf, undefined); assert.equal(card("P0").nf, 1); assert.equal(card("P9").fa, 1);
  const ro = read("rosters.json"); assert.equal(ro.teams.length, 2); assert.equal(ro.nations[0].pool.length, 10); assert.equal(ro.nations[0].comps.length, 7); assert.deepEqual(ro.nations.map((n: { id: string }) => n.id), ["PER", "ESP"]); assert.deepEqual(ro.nations[1].comps, []);
  assert.equal(read("branding.json").teams.filter((t: { national?: boolean }) => t.national).length, 3);
}
console.log("national teams OK");
{ // The Ledger starts at the first Olympics match: earlier matches (Saturnalia) are left out, later ones of any competition kept.
  const { ledgerMatches } = await import("./ledger.js");
  const o = (id: string, comp: string, start: number) => [{ id, comp, start }, null] as [import("./league.js").Official, null];
  assert.deepEqual(ledgerMatches([o("A", "Saturnalia Showdown", 1), o("C", "Season 1", 9), o("B", "Olympics", 5)]).map(([x]) => x.id), ["B", "C"]);
  assert.deepEqual(ledgerMatches([o("A", "Saturnalia Showdown", 1)]), []);
}
