// Tests player contracts: the Command Center script (apps-script/*.gs, run here against a small in-memory stand-in for
// Google Sheets) and what the site's build publishes from the same tabs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { contractsOn, readContracts } from "./contracts.js";

type Cell = string | number | boolean | Date;
class Sheet {
  rows: Cell[][]; maxCols: number;
  constructor(readonly name: string, rows: Cell[][]) { this.rows = rows.map((r) => [...r]); this.maxCols = Math.max(name === "Pack Players" ? 1 : 26, ...rows.map((r) => r.length)); }
  getName() { return this.name; }
  getLastRow() { return this.rows.length; }
  getLastColumn() { return Math.max(...this.rows.map((r) => r.length)); }
  getMaxColumns() { return this.maxCols; }
  getMaxRows() { return this.rows.length; }
  insertColumnsAfter(_: number, n: number) { this.maxCols += n; }
  insertRowsAfter() {}
  setFrozenRows() {}
  appendRow(r: Cell[]) { this.rows.push([...r]); }
  getDataRange() { return this.getRange(1, 1, this.rows.length, this.getLastColumn()); }
  getRange(r: number, c: number, nr = 1, nc = 1) {
    if (c + nc - 1 > this.maxCols) throw new Error(`${this.name}: column ${c + nc - 1} is outside the sheet`);
    const s = this, range = {
      getSheet: () => s, getRow: () => r, getColumn: () => c, getNumRows: () => nr, getNumColumns: () => nc,
      getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => s.rows[r - 1 + i]?.[c - 1 + j] ?? "")),
      getValue: () => s.rows[r - 1]?.[c - 1] ?? "",
      setValue(v: Cell) { return range.setValues([[v]]); },
      setValues(v: Cell[][]) {
        assert.ok(v.length === nr && v.every((x) => x.length === nc), "setValues must match the range");
        v.forEach((x, i) => { const row = (s.rows[r - 1 + i] ??= []); while (row.length < c - 1) row.push(""); x.forEach((y, j) => { row[c - 1 + j] = y; }); });
        return range;
      },
      setFontWeight: () => range, setNumberFormat: () => range, insertCheckboxes: () => range,
    };
    return range;
  }
}
const player = (n: string, team: string) => [n, team, "Peru", 30, 3000, 0.8, 1.2, "", "RED"];
const tabs = (): Record<string, Cell[][]> => ({
  Settings: [["Setting", "Value", "What it does"], ["Site title", "Blalorant", ""]],
  Teams: [["Code", "Name", "Emoji", "Primary", "Secondary", "Competition", "Region", "Manager"], ["RED", "Red", "🟥", "", "", "", "", "Ann"], ["BLU", "Blue", "🟦", "", "", "", "", "NPC"]],
  Managers: [["Team", "Code hash", "Balance"], ["RED", "", 50]],
  Pending: [["Requested (ET)", "Team", "Action", "Item", "Qty", "Note", "Approve", "Reject", "Status", "Done (ET)"]],
  Schedule: [["Date", "Time (ET)", "Competition", "Stage", "Team 1", "Team 2"]], Comps: [["Map", "Comp"]], Players: [["Player", "Team"]], Items: [["Item", "Price", "Description"]],
  "Pack Players": [["Player", "Team", "Nationality", "Level", "XP", "Valley", "Peak", "Equipped item", "Pulled by"], player("R1", "Red"), player("R2", "Red"), player("R3", "Red"), player("B1", "Blue"), player("F1", "Free Agent"), player("F2", "Free Agent")],
});
function start() {
  const sheets = new Map(Object.entries(tabs()).map(([n, r]) => [n, new Sheet(n, r)])), posts: string[] = [], alerts: string[] = [], state = { ok: true, prompts: [] as string[] };
  const ui = { ButtonSet: { OK_CANCEL: 1 }, Button: { OK: "ok" }, alert: (...a: unknown[]) => { alerts.push(a.slice(0, 2).join("\n")); return state.ok ? "ok" : "no"; },
    prompt: () => ({ getSelectedButton: () => "ok", getResponseText: () => state.prompts.shift() ?? "" }) };
  const ss = { getSheetByName: (n: string) => sheets.get(n) ?? null, insertSheet: (n: string) => { const s = new Sheet(n, []); s.maxCols = 26; sheets.set(n, s); return s; }, toast: () => {} };
  const ctx = vm.createContext({
    SpreadsheetApp: { getActive: () => ss, getUi: () => ui, flush: () => {} }, LockService: { getScriptLock: () => ({ waitLock() {}, tryLock: () => true, releaseLock() {} }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => (k === "PACK_WEBHOOK" ? "https://pack" : null), setProperty() {} }) }, CacheService: { getScriptCache: () => ({ get: () => null, put() {} }) },
    UrlFetchApp: { fetch: (_: string, o: { payload: string }) => { posts.push((JSON.parse(o.payload) as { content: string }).content); return { getResponseCode: () => 204 }; } },
    Utilities: { formatDate: () => "2026-12-26" },
  });
  for (const f of ["Managers", "Packs", "Items", "Nationals", "Contracts"]) vm.runInContext(readFileSync(new URL(`../apps-script/${f}.gs`, import.meta.url), "utf8"), ctx);
  const text = (n: string) => sheets.get(n)!.rows.map((r) => r.map((c) => String(c ?? "")));
  const cell = (n: string, col: string) => { const r = text("Pack Players"); return r.find((x) => x[0] === n)![r[0]!.indexOf(col)] ?? ""; };
  const site = () => { const s = Object.fromEntries(text("Settings").map((r) => [r[0]!.toLowerCase(), r[1]!])); return { on: contractsOn(s), map: readContracts(text("Pack Players"), s) }; };
  // JSON round trip: values from the script's context have their own Array and Object.
  const run = <T>(code: string) => { const v = vm.runInContext(code, ctx) as unknown; return (v === undefined ? v : JSON.parse(JSON.stringify(v))) as T; };
  const signRow = () => { const p = sheets.get("Pending")!; p.rows[p.rows.length - 1]![6] = true; run("applyApproved()"); return p.rows[p.rows.length - 1]!; };
  const edit = (e: object) => (ctx as unknown as { onEdit: (e: object) => void }).onEdit(e);
  return { edit, sheets, posts, alerts, state, cell, site, run, signRow, text };
}
type Answer = { ok: boolean; error?: string; team?: { contracts: { season: number; offers: unknown[]; players: { n: string; k?: string; to?: number; can?: number; choice?: string }[] } | null } };

{ // Off: signing works as before and nothing is written, posted or published.
  const s = start();
  assert.equal(s.run<Answer>(`askSign("RED", {player: "F1"})`).ok, true);
  assert.equal(s.signRow()[8], "Signed"); assert.equal(s.cell("F1", "Team"), "Red");
  assert.ok(!s.text("Pack Players")[0]!.includes("Contract")); assert.deepEqual(s.posts, []);
  assert.equal(s.site().on, false); assert.equal(s.run<Answer["team"]>(`privateTeam("RED")`)!.contracts, null);
  s.run("closeSeason()"); assert.match(s.alerts.pop()!, /haven't started/);
}
{ // Season 1: everyone on a team gets 1+1, free agents nothing, and only 1+1 is on offer.
  const s = start(); s.run("startContracts()");
  assert.deepEqual([...s.site().map], ["R1", "R2", "R3", "B1"].map((n) => [n, { k: "1+1", to: 1, opt: 2 }]));
  assert.equal(s.text("Settings").at(-1)![1], "1");
  assert.deepEqual(s.run("contractOffers(1)"), [{ type: "1+1", price: 0 }]);
  assert.equal(s.run<Answer>(`askSign("RED", {player: "F1", contract: "2+1"})`).ok, false);
  assert.equal(s.run<Answer>(`askSign("RED", {player: "F1", contract: "1+1"})`).ok, true);
  assert.equal(s.signRow()[8], "Signed"); assert.match(s.posts.at(-1)!, /Red\*\* signed \*\*F1\*\* \(1\+1, through Season 1, team option for Season 2\)/);

  // The manager extends R1, lets R2 go and forgets R3 and F1. Blue is an NPC team, so B1 stays.
  assert.equal(s.run<Answer>(`chooseExtension("RED", {player: "B1", choice: "Extend"})`).ok, false, "not their player");
  s.run(`chooseExtension("RED", {player: "R1", choice: "Let go"})`);
  const a = s.run<Answer>(`chooseExtension("RED", {player: "R1", choice: "Extend"})`); assert.equal(a.team!.contracts!.players.find((p) => p.n === "R1")!.choice, "Extend");
  s.run(`chooseExtension("RED", {player: "R2", choice: "Let go"})`);
  assert.deepEqual(s.site().map.get("R1"), { k: "1+1", to: 1, opt: 2 }, "a choice is private until the season is closed");
  s.state.ok = false; s.run("closeSeason()"); assert.equal(s.cell("R2", "Team"), "Red", "cancelled: nothing changes");
  assert.match(s.alerts.at(-1)!, /haven't chosen yet for 2 of them: R3, F1/);
  s.state.ok = true; s.run("closeSeason()");
  assert.deepEqual(["R1", "R2", "R3", "B1", "F1"].map((n) => s.cell(n, "Team")), ["Red", "Free Agent", "Free Agent", "Blue", "Free Agent"]);
  assert.deepEqual([...s.site().map], [["R1", { k: "1+1", to: 2, ext: 1 }], ["B1", { k: "1+1", to: 2, ext: 1 }]]);
  assert.equal(s.cell("R2", "Contract"), ""); assert.equal(s.text("Contract Log").length, 6); assert.match(s.posts.at(-1)!, /Extended through Season 2\*\*\n🟥 Red: R1\n🟦 Blue: B1\n\*\*Now free agents\*\*\n🟥 Red: R2, R3, F1/);

  // Season 2: priced lengths; the price comes off once, on approval.
  s.sheets.get("Contract Types")!.rows[1]![1] = 10; s.sheets.get("Contract Types")!.rows[3]![1] = 30;
  assert.equal(s.run<unknown[]>("contractOffers(2)").length, 3);
  s.run(`askSign("RED", {player: "F1", contract: "2+1"})`); assert.equal(s.sheets.get("Managers")!.rows[1]![2], 50);
  s.signRow(); assert.equal(s.sheets.get("Managers")!.rows[1]![2], 20);
  assert.match(s.run<Answer>(`askSign("RED", {player: "F2", contract: "2+1"})`).error!, /Not enough currency/);
  s.run(`askSign("RED", {player: "F2", contract: "1 year"})`); s.sheets.get("Managers")!.rows[1]![2] = 5;
  assert.equal(s.signRow()[8], "Not enough currency"); assert.equal(s.cell("F2", "Team"), "Free Agent");
  assert.deepEqual(s.site().map.get("F1"), { k: "2+1", to: 3, opt: 4 });
  assert.equal(s.run<Answer>(`chooseExtension("RED", {player: "F1", choice: "Extend"})`).ok, false, "too early");
  s.run("closeSeason()"); // R1 and B1 have used their extension
  assert.deepEqual(["R1", "B1", "F1"].map((n) => s.cell(n, "Team")), ["Free Agent", "Free Agent", "Red"]);
  assert.equal(s.run<Answer>(`chooseExtension("RED", {player: "F1", choice: "Extend"})`).ok, true);
  s.run("closeSeason()"); s.run("closeSeason()"); assert.equal(s.cell("F1", "Team"), "Free Agent", "2+1 ends after three seasons");
}
{ // The commissioner's own ways: the menu asks for the length, and the Team dropdown gives or clears a contract.
  const s = start(); s.run("startContracts()");
  s.state.prompts = ["f1", "RED", "2+1"]; s.run("assignFreeAgent()"); assert.deepEqual(s.site().map.get("F1"), { k: "2+1", to: 2, opt: 3 });
  const pp = s.sheets.get("Pack Players")!, edit = (row: number, value: string, oldValue: string) => { pp.rows[row]![1] = value; s.edit({ range: pp.getRange(row + 1, 2), value, oldValue }); };
  edit(6, "Blue", "Free Agent"); assert.deepEqual(s.site().map.get("F2"), { k: "1+1", to: 1, opt: 2 });
  edit(6, "Free Agent", "Blue"); assert.equal(s.cell("F2", "Contract"), "");
}
{ // Never on a match day.
  const s = start(); s.run("startContracts()"); s.sheets.get("Schedule")!.rows.push(["2026-12-26", "12:00", "", "", "RED", "BLU"]);
  s.run("closeSeason()"); assert.match(s.alerts.at(-1)!, /match on the Schedule today/); assert.equal(s.cell("R1", "Team"), "Red");
}
console.log("Contracts: all tests passed");
