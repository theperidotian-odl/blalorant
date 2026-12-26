/**
 * Blalorant player contracts (Apps Script, bound to the Command Center, next to Managers.gs and Packs.gs). Peridot 12/26.
 *
 * Three lengths: "1 year", "1+1" (1 year plus a 1-year extension) and "2+1" (2 years plus a 1-year extension). A year is one
 * season. Settings "Contract season" is the season being played, or coming up next; while it is blank, contracts are off and
 * nothing about them shows anywhere. Contracts cover clubs only, not national teams.
 *
 *   - Contracts > Start contracts… sets the season to 1 and gives every player on a team a contract.
 *   - The Contract Types tab says what each length costs and from which season it is offered. No price: not offered yet.
 *   - A manager picks the length when asking to sign a free agent. The price comes off the balance when it is approved.
 *   - The extension is the team's choice: Extend or Let go on My Team, in the last season before it. It can be changed until
 *     the season is closed. No choice means the player leaves. NPC teams always extend.
 *   - Contracts > Close the season… ends contracts that are up (those players become free agents), applies the extensions,
 *     and moves to the next season.
 *
 * A contract is three columns at the end of Pack Players, so it follows a renamed player: Contract, Contract from (its first
 * season) and Extension (blank, Extend, Let go, or Extended once the season is closed). The Contract Log tab keeps what each
 * player had before every season close.
 */

var CONTRACT_TYPES = { "1 year": { years: 1, option: false }, "1+1": { years: 1, option: true }, "2+1": { years: 2, option: true } };
var CONTRACT_COLS = ["Contract", "Contract from", "Extension"];

function contractsMenu(ui) {
  ui.createMenu("Contracts")
    .addItem("Set up contract tabs", "setupContracts")
    .addItem("Start contracts, or fill in missing ones…", "startContracts")
    .addSeparator()
    .addItem("Close the season…", "closeSeason")
    .addToUi();
}

// ---------- settings, types and columns ----------

/** The season contracts count from now, or 0 while contracts are off. */
function contractSeason() {
  var s = 0;
  sheetRows("Settings").forEach(function (r) { if (String(r[0]).trim().toLowerCase() === "contract season") s = Math.floor(Number(r[1])) || 0; });
  return s > 0 ? s : 0;
}
function setContractSeason(n) {
  var sh = SpreadsheetApp.getActive().getSheetByName("Settings"), rows = sh.getDataRange().getValues();
  for (var i = 0; i < rows.length; i++) if (String(rows[i][0]).trim().toLowerCase() === "contract season") { sh.getRange(i + 1, 2).setValue(n); return; }
  sh.appendRow(["Contract season", n, "The season contracts count from. Contracts > Close the season moves it on. Blank: contracts are off"]);
}

function setupContractTabs() {
  var ss = SpreadsheetApp.getActive();
  if (!ss.getSheetByName("Contract Types")) {
    var sh = ensure(ss, "Contract Types", ["Contract", "Price", "Offered from season", "What it is"]);
    sh.getRange(2, 1, 3, 4).setValues([
      ["1 year", "", 2, "1 season"],
      ["1+1", 0, 1, "1 season, then the team can extend it by 1 season"],
      ["2+1", "", 2, "2 seasons, then the team can extend it by 1 season"]]);
  }
  ensure(ss, "Contract Log", ["Closed (ET)", "Season", "Player", "What happened", "Team before", "Contract before", "From before", "Extension before"]);
  contractColumns(ss.getSheetByName("Pack Players"));
}
function setupContracts() {
  setupContractTabs();
  SpreadsheetApp.getUi().alert("Contract tabs are ready. Type a price for each length on the Contract Types tab (no price: not offered). Nothing changes for managers until you choose Contracts > Start contracts.");
}

/** Column numbers (from 1) of the contract columns on Pack Players; adds them at the end the first time. */
function contractColumns(sh) {
  var head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String), at = head.indexOf(CONTRACT_COLS[0]);
  if (at < 0) {
    at = head.length;
    var more = at + CONTRACT_COLS.length - sh.getMaxColumns();
    if (more > 0) sh.insertColumnsAfter(sh.getMaxColumns(), more);
    sh.getRange(1, at + 1, 1, CONTRACT_COLS.length).setValues([CONTRACT_COLS]).setFontWeight("bold");
  }
  return at + 1;
}

/** The lengths a manager can sign now, in the order of the Contract Types tab: [{type, price}]. */
function contractOffers(season) {
  return sheetRows("Contract Types").slice(1).filter(function (r) {
    return CONTRACT_TYPES[String(r[0]).trim()] && r[1] !== "" && Number(r[1]) >= 0 && (Number(r[2]) || 1) <= season;
  }).map(function (r) { return { type: String(r[0]).trim(), price: Number(r[1]) }; });
}

// ---------- one contract ----------

/** {type, from, ext} from the three cells, or null when there is no readable contract. */
function readContract(type, from, ext) {
  var t = String(type).trim(), f = Math.floor(Number(from)) || 0;
  return CONTRACT_TYPES[t] && f > 0 ? { type: t, from: f, ext: String(ext || "").trim() } : null;
}
/** The last season the contract covers. */
function contractEnd(c) { return c.from + CONTRACT_TYPES[c.type].years - 1 + (c.ext === "Extended" ? 1 : 0); }
/** True while the team can still extend it. */
function hasOption(c) { return CONTRACT_TYPES[c.type].option && c.ext !== "Extended"; }
/** As the site reads it (src/contracts.ts makes the same): k length, to last season, opt the season the team can add, ext 1 once extended. */
function publicContract(c) {
  var out = { k: c.type, to: contractEnd(c) };
  if (hasOption(c)) out.opt = out.to + 1; else if (c.ext === "Extended") out.ext = 1;
  return out;
}
function contractText(c) {
  var p = publicContract(c);
  return p.k + ", through Season " + p.to + (p.opt ? ", team option for Season " + p.opt : p.ext ? ", extended" : "");
}

function isNpcTeam(row) { return /^(npc)?$/i.test(String((row && row[7]) || "").trim()); }

// ---------- signing (Managers.gs, Packs.gs) ----------

/** Puts a new contract on a Pack Players row, or clears it (type ""). */
function writeContract(sh, row, type, season) {
  var c = contractColumns(sh);
  sh.getRange(row, c, 1, 1).setNumberFormat("@");
  sh.getRange(row, c, 1, 3).setValues([type ? [type, season, ""] : ["", "", ""]]);
}

/** Posts a signing to the pack-opening channel. Nothing while contracts are off. */
function announceSigning(teamCode, player, type) {
  var season = contractSeason(); if (!season || !type) return;
  var t = teamRow(teamCode);
  postPack("✍️ " + (t[2] ? String(t[2]).trim() + " " : "") + "**" + t[1] + "** signed **" + player + "** (" + contractText({ type: type, from: season, ext: "" }) + ").");
}

// ---------- My Team ----------

/** What My Team needs: the season, the lengths on offer, and the club's own players with any extension choice. */
function privateContracts(teamName) {
  var season = contractSeason(); if (!season) return null;
  return { season: season, offers: contractOffers(season), players: packPlayers().filter(function (p) { return p.team === teamName; }).map(function (p) {
    var c = p.contract; if (!c) return { n: p.n };
    var out = publicContract(c); out.n = p.n;
    if (hasOption(c) && contractEnd(c) <= season) { out.can = 1; out.choice = c.ext; }
    return out;
  }) };
}

/** Extend or Let go, from My Team. It is only a note on the player's row until the season is closed. */
function chooseExtension(code, req) {
  var season = contractSeason(), name = String(teamRow(code)[1]), player = String(req.player || "").trim(), choice = String(req.choice || "");
  if (!season) return { ok: false, error: "Contracts haven't started yet." };
  if (choice !== "Extend" && choice !== "Let go") return { ok: false, error: "Choose Extend or Let go." };
  var lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    var sh = SpreadsheetApp.getActive().getSheetByName("Pack Players"), at = contractColumns(sh), rows = sh.getDataRange().getValues(), cT = rows[0].map(String).indexOf("Team");
    var i = rows.map(function (r) { return String(r[0]).trim(); }).indexOf(player, 1);
    if (i < 1 || String(rows[i][cT]).trim() !== name) return { ok: false, error: "That player isn't on your team." };
    var c = readContract(rows[i][at - 1], rows[i][at], rows[i][at + 1]);
    if (!c || !hasOption(c) || contractEnd(c) > season) return { ok: false, error: "There is no extension to decide for " + player + " this season." };
    sh.getRange(i + 1, at + 2).setValue(choice);
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  return { ok: true, team: privateTeam(code) };
}

// ---------- the commissioner's menu ----------

/** Turns contracts on (Season 1), and gives every player on a team who has no contract the first length on offer. */
function startContracts() {
  var ui = SpreadsheetApp.getUi(); setupContractTabs();
  var season = contractSeason() || 1, offer = contractOffers(season)[0];
  if (!offer) { ui.alert("No contract is offered in Season " + season + " yet. Type a price for one on the Contract Types tab."); return; }
  var missing = packPlayers().filter(function (p) { return p.team && p.team !== FREE_AGENT && !p.contract; }).length;
  var ok = ui.alert("Contracts for Season " + season, "Give a " + offer.type + " contract from Season " + season + " to the " + missing + " players on teams who have none? Nothing comes off any balance." +
    (contractSeason() ? "" : " This also turns contracts on: they show on the site, and managers can start choosing extensions."), ui.ButtonSet.OK_CANCEL);
  if (ok !== ui.Button.OK) return;
  var lock = LockService.getScriptLock(), n = 0; lock.waitLock(30000);
  try {
    var sh = SpreadsheetApp.getActive().getSheetByName("Pack Players"), at = contractColumns(sh), rows = sh.getDataRange().getValues(), cT = rows[0].map(String).indexOf("Team");
    var cells = rows.slice(1).map(function (r) {
      var team = String(r[cT]).trim(), own = [r[at - 1], r[at], r[at + 1]];
      if (!r[0] || !team || team === FREE_AGENT || readContract(own[0], own[1], own[2])) return own;
      n++; return [offer.type, season, ""];
    });
    if (cells.length) { sh.getRange(2, at, cells.length, 1).setNumberFormat("@"); sh.getRange(2, at, cells.length, 3).setValues(cells); }
    setContractSeason(season);
  } finally { lock.releaseLock(); }
  ui.alert(n + " players now have a " + offer.type + " contract. The site shows it within a few minutes.");
}

/** What closing the season does to each player: {i (row, from 0), n, team, what: "Extended" | "Free agent", c, undecided}. */
function seasonPlan(rows, at, season) {
  var cT = rows[0].map(String).indexOf("Team"), npc = {}, out = [], none = [];
  sheetRows("Teams").slice(1).forEach(function (r) { npc[String(r[1]).trim()] = isNpcTeam(r); });
  rows.forEach(function (r, i) {
    var team = String(r[cT]).trim(); if (!i || !r[0] || !team || team === FREE_AGENT) return;
    var n = String(r[0]).trim(), c = readContract(r[at - 1], r[at], r[at + 1]);
    if (!c) { none.push(n); return; }
    if (contractEnd(c) > season) return;
    var stay = hasOption(c) && contractEnd(c) === season && (npc[team] || c.ext === "Extend");
    out.push({ i: i, n: n, team: team, c: c, what: stay ? "Extended" : "Free agent", undecided: hasOption(c) && !npc[team] && !c.ext });
  });
  return { moves: out, none: none };
}

function closeSeason() {
  var ui = SpreadsheetApp.getUi(), season = contractSeason();
  if (!season) { ui.alert("Contracts haven't started. Use Contracts > Start contracts first."); return; }
  if (matchDayToday()) { ui.alert("There is a match on the Schedule today. Close the season tomorrow, so no line-up changes during a match day."); return; }
  setupContractTabs();
  var sh = SpreadsheetApp.getActive().getSheetByName("Pack Players"), at = contractColumns(sh), names = function (l) { return l.map(function (m) { return m.n; }).join(", "); };
  var plan = seasonPlan(sh.getDataRange().getValues(), at, season), stay = plan.moves.filter(function (m) { return m.what === "Extended"; }), go = plan.moves.filter(function (m) { return m.what !== "Extended"; });
  var un = go.filter(function (m) { return m.undecided; });
  var ok = ui.alert("Close Season " + season + "?", stay.length + " players are extended into Season " + (season + 1) + ".\n" + go.length + " players become free agents" + (go.length ? ": " + names(go) : "") + "." +
    (un.length ? "\n\nTheir managers haven't chosen yet for " + un.length + " of them: " + names(un) + "." : "") +
    (plan.none.length ? "\n\nNo contract, so nothing changes for them: " + plan.none.join(", ") + "." : "") + "\n\nThis is posted to the pack-opening channel.", ui.ButtonSet.OK_CANCEL);
  if (ok !== ui.Button.OK) return;
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    if (contractSeason() !== season) { ui.alert("Season " + season + " was already closed."); return; }
    var rows = sh.getDataRange().getValues(), cT = rows[0].map(String).indexOf("Team"), now = new Date();
    plan = seasonPlan(rows, at, season);
    if (plan.moves.length) {
      var log = SpreadsheetApp.getActive().getSheetByName("Contract Log"), first = log.getLastRow() + 1, lines = plan.moves.map(function (m) { return [now, season, m.n, m.what, m.team, m.c.type, m.c.from, m.c.ext]; });
      if (first + lines.length - 1 > log.getMaxRows()) log.insertRowsAfter(log.getMaxRows(), lines.length);
      log.getRange(first, 6, lines.length, 1).setNumberFormat("@");
      log.getRange(first, 1, lines.length, 8).setValues(lines);
      plan.moves.forEach(function (m) {
        if (m.what === "Extended") rows[m.i][at + 1] = "Extended";
        else { rows[m.i][cT] = FREE_AGENT; rows[m.i][at - 1] = rows[m.i][at] = rows[m.i][at + 1] = ""; }
      });
      var body = rows.slice(1);
      sh.getRange(2, cT + 1, body.length, 1).setValues(body.map(function (r) { return [r[cT]]; }));
      sh.getRange(2, at, body.length, 3).setValues(body.map(function (r) { return [r[at - 1], r[at], r[at + 1]]; }));
    }
    setContractSeason(season + 1);
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  var posted = seasonPosts(plan.moves, season).map(postPack);
  ui.alert("Season " + season + " is closed and Season " + (season + 1) + " has started for contracts. Discord: " + posted.join(", ") + ".");
}

/** The Discord posts for a closed season, one line per team, split so no post is over Discord's limit. */
function seasonPosts(moves, season) {
  var lines = ["📜 **Season " + season + " contracts are settled.**"];
  [["Extended", "**Extended through Season " + (season + 1) + "**"], ["Free agent", "**Now free agents**"]].forEach(function (x) {
    var by = {}, order = [];
    moves.forEach(function (m) { if (m.what !== x[0]) return; if (!by[m.team]) { by[m.team] = []; order.push(m.team); } by[m.team].push(m.n); });
    if (order.length) lines.push(x[1]);
    order.forEach(function (t) { lines.push(withFlag(t) + ": " + by[t].join(", ")); });
  });
  if (lines.length === 1) lines.push("No contracts were up.");
  var out = [""];
  lines.forEach(function (l) { var k = out.length - 1; if (out[k].length + l.length > 1900) out.push(l); else out[k] += (out[k] ? "\n" : "") + l; });
  return out;
}
