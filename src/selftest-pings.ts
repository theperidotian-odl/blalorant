// Tests the Discord match pings: survey and role columns, the post texts, queueing and sending.
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { announce, loadAnnounce, webhookSender } from "./discord.js";
import type { Official } from "./league.js";
import { loadPings, parseSurvey, queueReminders, reminderText } from "./pings.js";
import { MemorySheets } from "./sheet/memory.js";
import type { BrandTeam } from "./teams.js";

const team = (id: string, name: string, manager: string, national = false): BrandTeam =>
  ({ id, name, manager, emoji: "", primary: "", secondary: "", competition: "", region: "", ...(national ? { national: true } : {}) });
const dual = team("DUAL", "Dualarity", "Dezignzz"), elys = team("ELYS", "Elysium", "BlocBoyZR"), ffc = team("FFC", "Filly Finatic", "GingerSmores");
const jpn = team("JPN", "Japan", "Dezignzz", true), esp = team("ESP", "Spain", "BlocBoyZR", true), egy = team("EGY", "Egypt", "NPC", true);
const R1 = "1112184516128280587", R2 = "1588210797081927802", R3 = "1588210556311969943";
const survey = [["Timestamp", "Name", "Friends", "Do you want to be pinged for your matches?"],
  ["1", "Dezignzz", "", "15 minutes before and once my match ends"], ["2", "Blocboy ZR", "", "15 minutes before my match starts"],
  ["3", "Ginger", "", "Once my match ends"], ["4", "Nobody", "", "Once my match ends"]];

const warned: string[] = [];
const prefs = parseSurvey(survey, ["Dezignzz", "BlocBoyZR", "GingerSmores", "Umbra", "NPC"], (s) => warned.push(s));
assert.deepEqual(prefs.get("blocboyzr"), { before: true, after: false });
assert.deepEqual(prefs.get("gingersmores"), { before: false, after: true });
assert.equal(prefs.has("umbra"), false);
assert.equal(warned.length, 1);

const sheet = new MemorySheets({
  Teams: [["Code", "Name", "Discord role ID"], ["DUAL", "Dualarity", R1], ["ELYS", "Elysium", R2], ["FFC", "Filly Finatic", R3]],
  "National Teams": [["Code", "Nation", "Discord role ID"], ["JPN", "Japan", R1], ["ESP", "Spain", R2], ["EGY", "Egypt", ""]],
  "Misc Survey": survey,
});
const pings = await loadPings(sheet, [dual, elys, ffc, jpn, esp, egy]);
assert.equal(pings.before(ffc), undefined);
assert.equal(pings.after(ffc), R3);

const T = Date.UTC(2027, 0, 2, 17), match = (id: string, t1: BrandTeam, t2: BrandTeam, stage = "Group A", start = T): Official => ({ id, start, comp: "Olympics", stage, t1, t2, bo: 3 });
assert.equal(reminderText([match("a", dual, elys)], pings, 15).text, `⏰ <@&${R1}> vs <@&${R2}> starts in 15 minutes · Olympics, Group A`);
assert.equal(reminderText([match("a", dual, ffc)], pings, 15).text, `⏰ <@&${R1}> vs Filly Finatic starts in 15 minutes · Olympics, Group A`);
assert.equal(reminderText([match("b", jpn, esp)], pings, 15).text, `⏰ Japan vs Spain starts in 15 minutes · Olympics, Group A (<@&${R1}> <@&${R2}>)`);
assert.equal(reminderText([match("c", egy, egy)], pings, 15).text, "⏰ Egypt vs Egypt starts in 15 minutes · Olympics, Group A");

assert.equal(reminderText([match("e", jpn, egy, "Group A, game 2")], pings, 15).text, `⏰ Japan vs Egypt starts in 15 minutes · Olympics, Group A (<@&${R1}>)`);

// One post per start time, queued once, sent 15 minutes before.
const file = join(mkdtempSync(join(tmpdir(), "pings-")), "announce.json");
const sched = [match("b", jpn, esp), match("c", egy, jpn, "Group B"), match("d", dual, elys, "Group C", T + 3600_000)];
assert.equal(queueReminders(T - 40 * 60_000, sched, pings, file), false);
assert.equal(queueReminders(T - 20 * 60_000, sched, pings, file), true);
assert.equal(queueReminders(T - 15 * 60_000, sched, pings, file), false);
const a = loadAnnounce(file);
assert.equal(a.notices.length, 1);
assert.equal(a.notices[0]!.at, T - 15 * 60_000);
assert.equal(a.notices[0]!.text.split("\n").length, 2);
assert.deepEqual(a.notices[0]!.roles, [R1, R2]);
const bodies: string[] = [];
const send = webhookSender("https://x", (async (_u: unknown, i: { body: string }) => { bodies.push(i.body); return { status: 204 }; }) as never);
await announce(a, send, T - 16 * 60_000); assert.equal(bodies.length, 0);
await announce(a, send, T - 15 * 60_000);
assert.deepEqual(JSON.parse(bodies[0]!).allowed_mentions, { parse: [], roles: [R1, R2] });
console.log("pings: ok");
