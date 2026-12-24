// Tests items, team traits, level-ups and the timed Discord notices against an in-memory Command Center.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { announce, loadAnnounce, webhookSender, type Embed } from "./discord.js";
import { loadLeague } from "./engine/data.js";
import { AGENTS, type Player } from "./engine/types.js";
import { checkEquipment, columnLetter, parseBonus, parseEquipment, parseTraits, SUBROLES, teamTraits, withItem } from "./items.js";
import { levelStats, parseLevelEvents, runLevelUps } from "./levels.js";
import { makeRng } from "./rng.js";
import { MemorySheets } from "./sheet/memory.js";
import { teamsFromSheet } from "./teams.js";

process.chdir(mkdtempSync(join(tmpdir(), "items-")));
mkdirSync("data");
const { build, playerReports, rosters } = await import("./build.js");
const { runJob } = await import("./job.js");

// Every agent is in exactly one sub-role.
assert.deepEqual(Object.values(SUBROLES).flat().sort(), [...AGENTS].sort());
assert.equal(columnLetter(0), "A"); assert.equal(columnLetter(25), "Z"); assert.equal(columnLetter(26), "AA"); assert.equal(columnLetter(77), "BZ");

// Bonuses: agents, sub-roles, roles and All, adding up; negatives; unreadable parts reported.
{
  const { bonus, problems } = parseBonus("Jett +2, duelist +1; Movement Duelist 1, Recon Initiator -3, All +1");
  assert.deepEqual(problems, []);
  assert.equal(bonus["Jett"], 5); assert.equal(bonus["Raze"], 3); assert.equal(bonus["Reyna"], 2); assert.equal(bonus["Sova"], -2); assert.equal(bonus["Sage"], 1);
  assert.deepEqual(parseBonus("").bonus, {});
  assert.equal(parseBonus("Jet +2, Omen").problems.length, 2);
}

const traitRows = [["Trait", "Tiers", "Description"], ["Fire", "1, 2, 4", ""], ["Water", "5,3", ""], ["Cute", "1, 5", ""], ["Tech", "", ""]];
const eqRows = [["Item", "Tag 1", "Tag 2", "Tag 3", "Proficiency", "Growth rate", "Description", "Problems"],
  ["BlastX", "Fire", "Cute", "", "Duelist +2", "Jett +100", "", ""],
  ["Elder", "fire", "", "", "All -20", "", "", ""],
  ["Pool", "Water", "", "", "", "", "", ""],
  ["Oops", "Fyre", "", "", "Jett", "", "", ""],
  ["BlastX", "Water", "", "", "", "", "", ""]];
const traits = parseTraits(traitRows), book = { traits, items: parseEquipment(eqRows, traits).items };
assert.deepEqual(traits.map((t) => t.tiers), [[1, 2, 4], [3, 5], [1, 5], []]);
const who = (item?: string, level = 10): Player => ({ name: "A", team: "X", nation: "", level, valley: 1, peak: 1, stats: Object.fromEntries(AGENTS.map((a) => [a, 9])), ...(item ? { item } : {}) });
// Proficiency is capped at the player's level, never below 0, and only the targets move.
assert.equal(withItem(who("blastx"), book).stats["Jett"], 10); assert.equal(withItem(who("BlastX", 30), book).stats["Jett"], 11);
assert.equal(withItem(who("BlastX", 30), book).stats["Sage"], 9); assert.equal(withItem(who("Elder"), book).stats["Sage"], 0);
assert.deepEqual(withItem(who("Nothing"), book), who("Nothing")); assert.deepEqual(withItem(who("BlastX"), null), who("BlastX"));
// Traits: the same item twice counts once; each trait has its own tiers; a trait with no tiers never turns on.
{
  const of = (...xs: string[]) => Object.fromEntries(teamTraits(xs.map((item) => ({ item })), book).map((t) => [t.n, [t.c, t.tier]]));
  assert.deepEqual(of("BlastX", "BlastX"), { Fire: [1, 1], Cute: [1, 1] });
  assert.deepEqual(of("BlastX", "Elder", "Pool"), { Fire: [2, 2], Cute: [1, 1], Water: [1, 0] });
  assert.deepEqual(of(), {});
}

// Level-ups: 0% never gains, 100% gains every level but never passes the level reached, 50% lands near the middle.
assert.deepEqual(levelStats([5, 5, 10, 30], [0, 100, 100, 100], 10, 30, makeRng("a")), [5, 25, 30, 30]);
{
  let sum = 0; const n = 2000;
  for (let i = 0; i < n; i++) sum += levelStats([5], [50], 10, 30, makeRng(`m${i}`))[0]!;
  assert.ok(Math.abs(sum / n - 15) < 0.2, `mean ${sum / n}`);
}

const head = ["Player", "Team", "Nationality", "Level", "XP", "Valley", "Peak", "Equipped item", "Pulled by", "Pack", "Pulled (ET)", ...AGENTS, ...AGENTS.map((a) => "GR " + a), "Role Duelist"];
const row = (n: string, team: string, item = "", lvl = 10) => [n, team, "Peru", String(lvl), String(lvl * 100), "0.7", "1.3", item, "GHA", "P1", "12/15/2026", ...AGENTS.map(() => "5"), ...AGENTS.map(() => "0"), "12"];
const sheetWith = (on: string, ups: string[][], packs = [head, row("P0", "Ghana", "BlastX"), row("P1", "Ghana"), row("P2", "Free Agent"), row("P3", "England", "", 40)]) => new MemorySheets({
  Teams: [["Code", "Name", "Emoji"], ["GHA", "Ghana"], ["ENG", "England"]], Players: [["Player", "Team", "Valley", "Peak", "Jett"]],
  Comps: [["Map", "Comp", "1", "2", "3", "4", "5"]], Schedule: [["Date"]], Settings: [["Setting", "Value"], ["Exhibitions", "Off"], ["Items and traits", on]],
  "Pack Players": packs, Equipment: eqRows, "Team Traits": traitRows,
  "Level Ups": [["When (ET)", "Who", "To level", "Post at (ET)", "Discord post", "Status"], ...ups] });
const T = Date.UTC(2026, 11, 25, 10, 45); // 5:45 AM ET
const XMAS = ["2026-12-25 5:45 AM", "All", "30", "2026-12-25 6:00 AM", "Merry Christmas!", ""];
assert.equal(parseLevelEvents([["When (ET)", "Who", "To level", "Post at (ET)", "Discord post", "Status"], XMAS])[0]!.at, T);
{
  const s = sheetWith("On", [XMAS]), before = s.rows("Pack Players");
  await runJob(s, "secret", T - 1);
  assert.deepEqual(s.rows("Pack Players"), before, "nothing before its time");
  const j = await runJob(s, "secret", T);
  assert.ok(j.changed); assert.deepEqual(j.warnings, []);
  const after = s.rows("Pack Players"), jett = head.indexOf("Jett");
  assert.deepEqual(after.slice(1).map((r) => [r[3], r[4]]), [["30", "3000"], ["30", "3000"], ["30", "3000"], ["40", "4000"]]);
  // P0's item adds 100 to Jett's growth rate, so Jett gains every level; nobody else has any growth.
  assert.equal(after[1]![jett], "25"); assert.equal(after[1]![jett + 1], "5"); assert.equal(after[2]![jett], "5");
  // Only Level, XP and the agents changed.
  const rest = (rs: string[][]) => rs.map((r) => r.filter((_, i) => i !== 3 && i !== 4 && !(i >= jett && i < jett + AGENTS.length)));
  assert.deepEqual(rest(after), rest(before));
  assert.equal(s.rows("Level Ups")[1]![5], "Done: 3 players leveled up"); assert.equal(s.isHidden("Level Up Log"), true);
  const log = s.rows("Level Up Log"); assert.equal(log.length, 4); assert.equal(log[1]![5], "5"); assert.equal(log[1]![5 + AGENTS.length], "25");
  // Run again: nobody levels twice and the post is queued once.
  const j2 = await runJob(s, "secret", T + 60_000);
  assert.ok(!j2.changed); assert.deepEqual(s.rows("Pack Players"), after);
  // The post goes out at 6:00, word for word, once.
  const a = loadAnnounce(), sent: [Embed[], string | undefined][] = [], send = async (e: Embed[], c?: string) => { sent.push([e, c]); return 204; };
  assert.equal(a.notices.length, 1);
  await announce(a, send, T); assert.equal(sent.length, 0);
  assert.ok((await announce(a, async () => 500, T + 15 * 60_000)).failed); assert.equal(a.notices.length, 1, "kept after a failure");
  await announce(a, send, T + 15 * 60_000); await announce(a, send, T + 16 * 60_000);
  assert.deepEqual(sent, [[[], "Merry Christmas!"]]); assert.equal(a.notices.length, 0); assert.equal(a.posted.length, 1);
  let body = ""; await webhookSender("https://x", (async (_u: unknown, i: { body: string }) => { body = i.body; return { status: 204 }; }) as never)([], "Hi");
  assert.deepEqual(JSON.parse(body), { content: "Hi", allowed_mentions: { parse: [] } });
}
{ // A run that breaks off while writing the players changes nothing, and the next run gives the same result with one log.
  const packs = [head, row("P0", "Ghana"), row("P1", "Ghana")]; for (const r of packs.slice(1)) AGENTS.forEach((_, i) => { r[11 + AGENTS.length + i] = "50"; });
  const s = sheetWith("Off", [XMAS], packs), clean = sheetWith("Off", [XMAS], packs), { teams } = await teamsFromSheet(s), before = s.rows("Pack Players");
  const real = s.setMany.bind(s); s.setMany = async () => { throw new Error("offline"); };
  const warnings: string[] = []; await runLevelUps(s, teams, {}, "k", T, warnings);
  assert.equal(warnings.length, 1); assert.deepEqual(s.rows("Pack Players"), before); assert.match(s.rows("Level Ups")[1]![5]!, /^Problem: offline/);
  s.setMany = real; await runLevelUps(s, teams, {}, "k", T, []); await runLevelUps(clean, teams, {}, "k", T, []);
  assert.deepEqual(s.rows("Pack Players"), clean.rows("Pack Players")); assert.notDeepEqual(s.rows("Pack Players"), before);
  assert.equal(s.rows("Level Up Log").length, 3);
}
{ // Who: a team, several, free agents, a player; mistakes land in Status and change nothing.
  const run = async (w: string) => { const s = sheetWith("Off", [["2026-12-25", w, "12", "", "", ""]]); await runLevelUps(s, (await teamsFromSheet(s)).teams, {}, "k", T, []); return [s.rows("Pack Players").slice(1).filter((r) => r[3] === "12").map((r) => r[0]).join(), s.rows("Level Ups")[1]![5]]; };
  assert.equal((await run("GHA"))[0], "P0,P1"); assert.equal((await run("Free agents"))[0], "P2"); assert.equal((await run("p1, Free agents"))[0], "P1,P2");
  assert.deepEqual(await run("GHA, Nobody"), ["", 'Problem: no team or player called "Nobody"']);
}
{ // The Problems column is filled in, and only written when it changes.
  const s = sheetWith("Off", []); assert.equal(await checkEquipment(s), true); assert.equal(await checkEquipment(s), false);
  const p = s.rows("Equipment").map((r) => r[7] ?? ""); assert.equal(p[1], ""); assert.match(p[4]!, /Fyre.*Team Traits.*Jett/); assert.match(p[5]!, /twice/);
}
{ // Off: items change nothing and nothing about them is published. On: tags and traits are public, bonuses are not.
  const off = await loadLeague(sheetWith("Off", [])), on = await loadLeague(sheetWith("On", [])), { teams } = await teamsFromSheet(sheetWith("On", []));
  assert.equal(off.players[0]!.stats["Jett"], 5); assert.equal(on.players[0]!.stats["Jett"], 7); assert.equal(off.book, undefined);
  assert.ok(!("traits" in rosters(teams, off, false)[0]!)); assert.deepEqual(rosters(teams, on, false)[0]!.traits!.map((t) => t.n), ["Cute", "Fire"]);
  const packs = [head, row("P0", "Ghana", "BlastX")], card = playerReports(teams, on, [], false, packs).players[0]!;
  assert.deepEqual(card["tags"], ["Fire", "Cute"]); assert.ok(!("prof" in card) && !("gr" in card));
  assert.ok(!("tags" in playerReports(teams, off, [], false, packs).players[0]!));
  assert.equal((playerReports(teams, on, [], true, packs).players[0]!["gr"] as number[])[0], 100);
  await build(sheetWith("On", []), "secret", "_site", T);
  assert.ok(!/\+2|\+100|"prof"|"growth"/.test(readFileSync("_site/players.json", "utf8") + readFileSync("_site/rosters.json", "utf8")));
}
console.log("items, team traits and level-ups OK");
