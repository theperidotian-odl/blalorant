/**
 * Blalorant manager access (Apps Script, bound to the Command Center).
 *
 * Each manager gets a private code. Only a salted SHA-256 hash of it is kept, on the Managers tab, next to the team:
 * no names, no emails, no Google accounts. The site's My Team page sends the code here; this script finds the team and
 * returns that team's private details only (growth rates, proficiency on off-meta agents, balance, its requests).
 *
 * Buying or using an item never changes anything by itself: it adds a row to the Pending tab. The commissioner ticks
 * Approve or Reject there. An approved request is applied by the hourly job, and never on a match day: if the Schedule
 * tab has a match on today's date (Eastern), it waits until the next day.
 *
 * Tabs this script uses (Setup creates the missing ones):
 *   Managers  Team (code from Teams) | Code hash | Balance
 *   Items     Item | Price | Description
 *   Pending   Requested (ET) | Team | Action | Item | Qty | Note | Approve | Reject | Status | Done (ET) | Contract
 *             Action is Buy, Use or Sign (Item is then the free agent's name, and Contract the length they were
 *             offered, once contracts have started: Contracts.gs).
 * Packs.gs adds Pack Players and Pack Log, and the Packs menu.
 * Growth rates come from the ODL Valorant Project sheet, Player Stats tab: the "Combined Growth Rate" column in each agent's
 * block (the agent's name is in row 1 above its block, headers in row 2, players from row 3). Settings "Growth sheet ID"
 * can point somewhere else.
 * It reads Teams, Players, Comps and Schedule as the site does.
 */

var TZ = "America/New_York";

function onOpen() {
  var ui = SpreadsheetApp.getUi();
  ui.createMenu("Managers")
    .addItem("Set up manager tabs", "setupTabs")
    .addItem("New code for a team…", "newCodeDialog")
    .addItem("Apply approved requests now", "applyApproved")
    .addItem("Turn on instant approvals (and the hourly job)", "installTriggers")
    .addItem("Set the commissioner Discord webhook…", "setCommishWebhook")
    .addItem("Set the commissioner password…", "setCommishPassword")
    .addItem("Set the GitHub token for site rebuilds…", "setRebuildToken")
    .addToUi();
  packsMenu(ui); // Packs.gs
  contractsMenu(ui); // Contracts.gs
}

// ---------- setup ----------

function setupTabs() {
  var ss = SpreadsheetApp.getActive();
  ensure(ss, "Managers", ["Team", "Code hash", "Balance"]);
  ensure(ss, "Items", ["Item", "Price", "Description"]);
  var p = ensure(ss, "Pending", ["Requested (ET)", "Team", "Action", "Item", "Qty", "Note", "Approve", "Reject", "Status", "Done (ET)", "Contract"]);
  // No checkboxes are pre-filled: each request row gets its own (pre-filled empty rows would make appendRow write below them).
  salt(); // makes the salt the first time
  SpreadsheetApp.getUi().alert("Manager tabs are ready. Use Managers > New code for a team… to make a code.");
}

function ensure(ss, name, header) {
  var sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); sh.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight("bold"); sh.setFrozenRows(1); }
  return sh;
}

/** A random salt kept in the script's properties (never on the sheet), so the hashes on the sheet can't be looked up. */
function salt() {
  var props = PropertiesService.getScriptProperties(), s = props.getProperty("CODE_SALT");
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); props.setProperty("CODE_SALT", s); }
  return s;
}

function hash(code) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt() + "|" + String(code).trim().toUpperCase());
  return bytes.map(function (b) { return ((b + 256) % 256).toString(16).padStart(2, "0"); }).join("");
}

/** Makes a code like "RIVER-74-LANTERN-19". It is shown once; only its hash is saved. A new code replaces the old one. */
function newCodeDialog() {
  var ui = SpreadsheetApp.getUi(), r = ui.prompt("New manager code", "Team code (for example GHA):", ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var team = r.getResponseText().trim().toUpperCase();
  if (!teamRow(team)) { ui.alert("No team with the code " + team + " on the Teams tab."); return; }
  var code = makeCode(team);
  ui.alert("Code for " + team, code + "\n\nSend this to the manager privately. It is not saved anywhere, so copy it now.", ui.ButtonSet.OK);
}

function makeCode(team) {
  var words = ["RIVER", "LANTERN", "COMET", "MAPLE", "EMBER", "ORBIT", "HARBOR", "QUARTZ", "TUNDRA", "VELVET", "CANYON", "MEADOW", "SPARK", "GLACIER", "THISTLE", "BEACON"];
  function w() { return words[Math.floor(Math.random() * words.length)]; }
  function n() { return String(10 + Math.floor(Math.random() * 90)); }
  var code = w() + "-" + n() + "-" + w() + "-" + n();
  var sh = SpreadsheetApp.getActive().getSheetByName("Managers"), rows = sh.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) if (String(rows[i][0]).toUpperCase() === team) { sh.getRange(i + 1, 2).setValue(hash(code)); return code; }
  sh.appendRow([team, hash(code), 0]);
  return code;
}

// ---------- web app ----------

/** The site posts {action, code, ...} as text/plain (no CORS preflight). Every answer is JSON. */
function doPost(e) {
  var out;
  try {
    var req = JSON.parse(e.postData.contents || "{}"), team = teamForCode(req.code);
    // The commissioner password (view-only): every player's hidden details. Only for reading ("team"), never for requests.
    if (req.action === "rebuild") out = commishRebuild(req.code);
    else if (!team && req.action === "team") out = commishLogin(req.code);
    else if (!team) out = { ok: false, error: "That code doesn't match any team." };
    else if (req.action === "team") out = { ok: true, team: privateTeam(team) };
    else if (req.action === "request") out = request(team, req);
    else if (req.action === "sign") out = askSign(team, req);
    else if (req.action === "extend") out = chooseExtension(team, req); // Contracts.gs
    else if (req.action === "five") out = saveFive(team, req); // Nationals.gs
    else if (req.action === "open") out = askOpen(team, req);
    else out = { ok: false, error: "Unknown action." };
  } catch (err) { out = { ok: false, error: "Something went wrong. Try again in a minute." }; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

// ---------- commissioner (Peridot 12/22) ----------
// One password, set from the menu and kept only as a salted hash in the script's properties (never on the sheet or in
// the site's code). It unlocks a view-only list of every player's hidden details. Wrong tries are limited: after 10 in
// 15 minutes the commissioner login stops answering for 15 minutes (manager codes keep working) and the commissioner
// is pinged.
var COMMISH_TRIES = 10, COMMISH_WINDOW = 900;
function commishHash(pw) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt() + "|commissioner|" + String(pw));
  return bytes.map(function (b) { return ((b + 256) % 256).toString(16).padStart(2, "0"); }).join("");
}
function setCommishPassword() {
  var ui = SpreadsheetApp.getUi(), r = ui.prompt("Commissioner password", "Type the password (capitals count). It is saved only as a hash, so it can't be read back:", ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var pw = r.getResponseText();
  if (pw.length < 8) { ui.alert("Use at least 8 characters."); return; }
  PropertiesService.getScriptProperties().setProperty("COMMISH_PW_HASH", commishHash(pw));
  ui.alert("Saved. Type the password into the code box on the site's My Team page to open the commissioner view.");
}
/** "ok", "locked" or "no". Wrong tries count towards the lock. */
function commishCheck(pw) {
  var want = PropertiesService.getScriptProperties().getProperty("COMMISH_PW_HASH");
  if (!want || !pw) return "no";
  var cache = CacheService.getScriptCache(), lock = LockService.getScriptLock();
  if (cache.get("commish_locked")) return "locked";
  if (commishHash(pw) === want) return "ok";
  lock.waitLock(5000);
  try {
    var n = Number(cache.get("commish_fails") || 0) + 1;
    cache.put("commish_fails", String(n), COMMISH_WINDOW);
    if (n >= COMMISH_TRIES) { cache.put("commish_locked", "1", COMMISH_WINDOW); cache.remove("commish_fails"); pingCommish("🔒 The commissioner login was locked for 15 minutes after " + n + " wrong tries."); }
  } finally { lock.releaseLock(); }
  Utilities.sleep(1500);
  return "no";
}
function commishLogin(pw) {
  var c = commishCheck(pw);
  if (c === "ok") return { ok: true, commish: true, players: allPlayers(), rolls: rollsTab() };
  return c === "locked" ? { ok: false, error: "Too many wrong tries. Try again in 15 minutes." } : { ok: false, error: "That code doesn't match any team." };
}

// ---------- site rebuild (Peridot 12/28) ----------
// The site's console sends {action: "rebuild", code: <commissioner password>}. This starts the site's "Daily sim" GitHub
// job (the one that runs every 5 minutes) right away. It needs a GitHub fine-grained token with Actions: read and write on
// the blalorant repo, saved once from the Managers menu and kept only in the script's properties. One rebuild a minute.
var REBUILD_REPO = "theperidotian-odl/blalorant", REBUILD_WORKFLOW = "sim.yml";
function setRebuildToken() {
  var ui = SpreadsheetApp.getUi(), r = ui.prompt("GitHub token for site rebuilds", "Paste a fine-grained GitHub token for the blalorant repo with Actions: read and write. It is kept only in this script's private settings. Leave it empty to remove it.", ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var t = r.getResponseText().trim(), props = PropertiesService.getScriptProperties();
  if (!t) { props.deleteProperty("REBUILD_TOKEN"); ui.alert("Removed. The console's rebuild command is off."); return; }
  props.setProperty("REBUILD_TOKEN", t);
  ui.alert("Saved. Type rebuild in the site's console to start a rebuild.");
}
function commishRebuild(pw) {
  var c = commishCheck(pw);
  if (c === "locked") return { ok: false, error: "Too many wrong tries. Try again in 15 minutes." };
  if (c !== "ok") return { ok: false, error: "Sign in first: type login and your commissioner password." };
  var token = PropertiesService.getScriptProperties().getProperty("REBUILD_TOKEN");
  if (!token) return { ok: false, error: "No GitHub token saved. In the Command Center, use Managers > Set the GitHub token for site rebuilds…" };
  var cache = CacheService.getScriptCache();
  if (cache.get("rebuild_recent")) return { ok: false, error: "A rebuild started less than a minute ago. It takes 2 to 4 minutes to show." };
  var res = UrlFetchApp.fetch("https://api.github.com/repos/" + REBUILD_REPO + "/actions/workflows/" + REBUILD_WORKFLOW + "/dispatches", {
    method: "post", contentType: "application/json", muteHttpExceptions: true, payload: JSON.stringify({ ref: "main" }),
    headers: { Authorization: "Bearer " + token, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" }
  });
  var code = res.getResponseCode();
  if (code === 204) { cache.put("rebuild_recent", "1", 60); return { ok: true, message: "Rebuild started. The site updates in 2 to 4 minutes (a hard refresh shows it)." }; }
  if (code === 401 || code === 403 || code === 404) return { ok: false, error: "GitHub refused the token (" + code + "). Make a new one with Actions: read and write on the blalorant repo and save it again." };
  return { ok: false, error: "GitHub answered " + code + ". Try again in a minute." };
}
/** The hidden Rolls tab the match job fills: [match, map no., map, team, player, agent, roll, nudge, strength]. */
function rollsTab() { return sheetRows("Rolls").slice(1).filter(function (r) { return r[0]; }).map(function (r) { return r.slice(0, 9); }); }

/** Every pack player with everything hidden from the public site: all agents' proficiency, growth rates, Valley and Peak. */
function allPlayers() {
  return packPlayers().map(function (p) { return { n: p.n, team: p.team, nat: p.nat, lvl: p.lvl, prof: p.prof, growth: p.growth, valley: p.valley, peak: p.peak, pulledBy: p.pulledBy, contract: p.contract }; });
}

function doGet() { return ContentService.createTextOutput(JSON.stringify({ ok: true, app: "Blalorant managers" })).setMimeType(ContentService.MimeType.JSON); }

function teamForCode(code) {
  if (!code || String(code).length < 8) return null;
  var h = hash(code), rows = sheetRows("Managers");
  for (var i = 1; i < rows.length; i++) if (rows[i][1] && String(rows[i][1]) === h) return String(rows[i][0]).toUpperCase();
  return null;
}

function sheetRows(name) { var sh = SpreadsheetApp.getActive().getSheetByName(name); return sh ? sh.getDataRange().getValues() : []; }
function teamRow(code) { var rows = sheetRows("Teams"); for (var i = 1; i < rows.length; i++) if (String(rows[i][0]).toUpperCase() === code) return rows[i]; return null; }

/** The team's private details: its players' growth rates and their proficiency on off-meta agents, its balance, the shop,
 *  and its own requests. Nothing about any other team. */
function privateTeam(code) {
  var t = teamRow(code), name = String(t[1]);
  var meta = {}; sheetRows("Comps").slice(1).forEach(function (r) { r.slice(2, 7).forEach(function (a) { if (a) meta[String(a)] = true; }); });
  var pr = sheetRows("Players"), ph = pr[0].map(String), col = function (n) { return ph.map(function (h) { return h.toLowerCase(); }).indexOf(n); };
  var cName = col("player") >= 0 ? col("player") : col("name"), cTeam = col("team");
  var agentCols = []; ph.forEach(function (h, i) { if (i > 5 && h) agentCols.push(i); });
  var offMeta = agentCols.filter(function (i) { return !meta[ph[i]]; });
  var g = growthRates(), growth = g.byPlayer;
  var details = detailsGrowth();
  var players = pr.slice(1).filter(function (r) { return String(r[cTeam]) === name; }).map(function (r) {
    var n = String(r[cName]), off = {}, prof = {};
    offMeta.forEach(function (i) { off[ph[i]] = Number(r[i]) || 0; });
    agentCols.forEach(function (i) { prof[ph[i]] = Number(r[i]) || 0; });
    return { n: n, off: off, prof: prof, growth: growth[n] || details[n] || {} };
  });
  // Players from packs (Packs.gs): signed ones are on the team; the team also has scouting on every player it pulled.
  var packs = packPlayers(), offNames = offMeta.map(function (i) { return ph[i]; }), scouted = [];
  packs.forEach(function (p) {
    if (p.team === name) {
      var off = {}; offNames.forEach(function (a) { off[a] = p.prof[a] || 0; });
      players.push({ n: p.n, off: off, prof: p.prof, growth: p.growth });
    } else if (p.pulledBy === code) scouted.push({ n: p.n, team: p.team, nat: p.nat, lvl: p.lvl, prof: p.prof, growth: p.growth });
  });
  if (!g.agents.length && (packs.length || Object.keys(details).length)) g.agents = AGENT_LIST.slice();
  var free = packs.filter(function (p) { return p.team === FREE_AGENT; }).map(function (p) { return { n: p.n, nat: p.nat, lvl: p.lvl }; });
  var bal = 0; sheetRows("Managers").slice(1).forEach(function (r) { if (String(r[0]).toUpperCase() === code) bal = Number(r[2]) || 0; });
  var items = sheetRows("Items").slice(1).filter(function (r) { return r[0]; }).map(function (r) { return { item: String(r[0]), price: Number(r[1]) || 0, desc: String(r[2] || "") }; });
  var reqs = sheetRows("Pending").slice(1).filter(function (r) { return String(r[1]).toUpperCase() === code; }).map(function (r) {
    return { when: fmt(r[0]), action: String(r[2]), item: String(r[3]), qty: Number(r[4]) || 1, note: String(r[5] || ""), contract: String(r[10] || ""), status: String(r[8] || "Pending") };
  }).reverse().slice(0, 30);
  var packsHeld = sheetRows("Unopened Packs").map(function (r, i) { return { row: i + 1, team: String(r[0]).toUpperCase(), type: String(r[1] || ""), status: String(r[3] || "") }; })
    .filter(function (p) { return p.row > 1 && p.team === code && (p.status === "Unopened" || p.status === "Requested"); })
    .map(function (p) { return { id: p.row, type: p.type, status: p.status }; });
  return { id: code, name: name, contracts: privateContracts(name), national: privateNation(code), packs: packsHeld, rosterMax: ROSTER_MAX, signed: players.length, scouted: scouted, freeAgents: free, balance: bal, offMeta: offMeta.map(function (i) { return ph[i]; }), growthAgents: g.agents, players: players, items: items, requests: reqs };
}

var ODL_SHEET_ID = "17pkOeTa_zspTg2f8NMRxVq6ibZ5RkUdNy74JeA8aGOA";

/** {agents, byPlayer: {player: {agent: combined growth rate}}} from Player Stats. Cached for 10 minutes. */
function growthRates() {
  var cache = CacheService.getScriptCache(), hit = cache.get("growth");
  if (hit) return JSON.parse(hit);
  var id = ODL_SHEET_ID;
  sheetRows("Settings").forEach(function (r) { if (String(r[0]).trim().toLowerCase() === "growth sheet id" && r[1]) id = String(r[1]).trim(); });
  var out = { agents: [], byPlayer: {} };
  try {
    var sh = SpreadsheetApp.openById(id).getSheetByName("Player Stats");
    if (sh) {
      var v = sh.getDataRange().getValues(), top = v[0] || [], head = v[1] || [], cols = [], agent = "";
      for (var c = 0; c < head.length; c++) {
        if (String(top[c] || "").trim()) agent = String(top[c]).trim();
        if (agent && String(head[c]).trim().toLowerCase() === "combined growth rate") cols.push([agent, c]);
      }
      out.agents = cols.map(function (x) { return x[0]; });
      v.slice(2).forEach(function (r) {
        var n = String(r[0] || "").trim(); if (!n) return;
        var o = {}; cols.forEach(function (x) { if (r[x[1]] !== "" && r[x[1]] !== null) o[x[0]] = Number(r[x[1]]); });
        out.byPlayer[n] = o;
      });
    }
  } catch (e) { /* no access or no sheet: managers just see no growth rates */ }
  try { cache.put("growth", JSON.stringify(out), 600); } catch (e) {}
  return out;
}

/** Growth rates typed on the Command Center's Player Details tab (Player | ... | GR <agent>), used where the ODL sheet has none. */
function detailsGrowth() {
  var rows = sheetRows("Player Details"), out = {}; if (rows.length < 2) return out;
  var h = rows[0].map(String);
  rows.slice(1).forEach(function (r) {
    var n = String(r[0] || "").trim(); if (!n) return;
    var o = {}; h.forEach(function (x, i) { var m = /^GR\s+(.+)$/.exec(x.trim()); if (m && r[i] !== "") o[m[1]] = Number(r[i]); });
    out[n] = o;
  });
  return out;
}

function fmt(d) { return d instanceof Date ? Utilities.formatDate(d, TZ, "EEE M/d h:mm a") : String(d || ""); }

/** Buy or use: only adds a Pending row for the commissioner. Checks the item exists and, for a buy, the balance. */
function request(code, req) {
  var action = req.kind === "use" ? "Use" : "Buy", qty = Math.max(1, Math.min(10, Math.floor(Number(req.qty) || 1)));
  var item = sheetRows("Items").slice(1).filter(function (r) { return String(r[0]) === String(req.item); })[0];
  if (!item) return { ok: false, error: "That item isn't in the shop." };
  if (action === "Buy") {
    var bal = 0; sheetRows("Managers").slice(1).forEach(function (r) { if (String(r[0]).toUpperCase() === code) bal = Number(r[2]) || 0; });
    if ((Number(item[1]) || 0) * qty > bal) return { ok: false, error: "Not enough currency for that." };
  }
  var lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    var sh = SpreadsheetApp.getActive().getSheetByName("Pending");
    sh.appendRow([new Date(), code, action, String(item[0]), qty, String(req.note || "").slice(0, 200), false, false, "Pending", ""]);
    sh.getRange(sh.getLastRow(), 7, 1, 2).insertCheckboxes();
  } finally { lock.releaseLock(); }
  pingCommish((action === "Buy" ? "🛒 " : "🎯 ") + "**" + teamLabel(code) + "** asked to " + action.toLowerCase() + " " + qty + " × **" + item[0] + "**" +
    (req.note ? " · \"" + String(req.note).slice(0, 200) + "\"" : "") + ". Approve or reject it on the Pending tab.");
  return { ok: true, team: privateTeam(code) };
}

/** Asking to sign a free agent: checks there is room (counting the team's other pending signings) and adds a Pending row. */
function askSign(code, req) {
  var player = String(req.player || "").trim(), t = teamRow(code), name = String(t[1]);
  var fa = packPlayers().filter(function (p) { return p.n === player && p.team === FREE_AGENT; })[0];
  if (!fa) return { ok: false, error: "That player isn't a free agent any more." };
  var waiting = sheetRows("Pending").slice(1).filter(function (r) { return String(r[1]).toUpperCase() === code && r[2] === "Sign" && /^Pending|waiting/.test(String(r[8] || "Pending")); });
  if (waiting.some(function (r) { return String(r[3]) === player; })) return { ok: false, error: "You've already asked to sign " + player + "." };
  if (rosterCount(name) + waiting.length >= ROSTER_MAX) return { ok: false, error: "Your roster is full (" + ROSTER_MAX + " players, counting signings waiting for approval)." };
  // Contracts (Contracts.gs): the manager picks one of the lengths on offer and must have the balance for it.
  var season = contractSeason(), type = "", price = 0;
  if (season) {
    var offer = contractOffers(season).filter(function (o) { return o.type === String(req.contract || ""); })[0], bal = 0;
    if (!offer) return { ok: false, error: "Pick a contract length that is on offer. If you don't see any, refresh the page." };
    sheetRows("Managers").slice(1).forEach(function (r) { if (String(r[0]).toUpperCase() === code) bal = Number(r[2]) || 0; });
    if (offer.price > bal) return { ok: false, error: "Not enough currency for a " + offer.type + " contract (" + offer.price + ")." };
    type = offer.type; price = offer.price;
  }
  var lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    var sh = SpreadsheetApp.getActive().getSheetByName("Pending");
    if (type && !sh.getRange(1, 11).getValue()) sh.getRange(1, 11).setValue("Contract").setFontWeight("bold");
    sh.appendRow([new Date(), code, "Sign", player, 1, String(req.note || "").slice(0, 200), false, false, "Pending", "", type]);
    sh.getRange(sh.getLastRow(), 7, 1, 2).insertCheckboxes();
  } finally { lock.releaseLock(); }
  pingCommish("✍️ **" + teamLabel(code) + "** asked to sign free agent **" + player + "**" + (type ? " on a " + type + " contract (price " + price + ")" : "") + ". Approve or reject it on the Pending tab.");
  return { ok: true, team: privateTeam(code) };
}

/** Opening a pack: the manager presses Open on My Team and the pack opens straight away (Packs.gs openPack: five
 *  PGPv2 rolls onto Pack Players, posted to the pack-opening webhook). The commissioner gets a ping and a Pending row
 *  (already marked Opened) as a record. */
function askOpen(code, req) {
  var lock = LockService.getScriptLock(), type = "", row = Math.floor(Number(req.pack) || 0), up;
  lock.waitLock(10000);
  try {
    up = SpreadsheetApp.getActive().getSheetByName("Unopened Packs");
    var r = up && row > 1 && row <= up.getLastRow() ? up.getRange(row, 1, 1, 4).getValues()[0] : null;
    if (!r || String(r[0]).toUpperCase() !== code || String(r[3]) !== "Unopened") return { ok: false, error: "That pack isn't waiting to be opened." };
    type = String(r[1] || "");
    up.getRange(row, 4).setValue("Opening");
  } finally { lock.releaseLock(); }
  var d;
  try { d = openPack(code, type); }
  catch (e) { up.getRange(row, 4).setValue("Unopened"); pingCommish("⚠️ **" + teamLabel(code) + "** tried to open a pack but it failed: " + e.message); return { ok: false, error: "The pack couldn't be opened. The commissioner has been told." }; }
  up.getRange(row, 4, 1, 3).setValues([["Opened", new Date(), d.packId]]);
  var sh = SpreadsheetApp.getActive().getSheetByName("Pending");
  sh.appendRow([new Date(), code, "Open pack", type ? type + " pack" : "Pack", row, d.packId, false, false, "Opened", new Date()]);
  pingCommish("📦 **" + teamLabel(code) + "** opened a" + (type ? " " + type : "") + " pack (" + d.posted + ").");
  return { ok: true, team: privateTeam(code), opened: d.text };
}

// ---------- commissioner pings ----------

/** A private Discord channel for the commissioner: new requests (buy, use, sign) and finished buys and signings.
 *  The webhook URL and the commissioner's Discord user ID (for the @ping) are kept in the script's properties. */
function setCommishWebhook() {
  var ui = SpreadsheetApp.getUi(), props = PropertiesService.getScriptProperties();
  var r = ui.prompt("Commissioner webhook", "Paste the Discord webhook URL for request pings (leave blank to turn pings off):", ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var u = r.getResponseText().trim();
  if (!u) { props.deleteProperty("COMMISH_WEBHOOK"); ui.alert("Request pings are off."); return; }
  if (!/^https:\/\/(discord|discordapp)\.com\/api\/webhooks\//.test(u)) { ui.alert("That doesn't look like a Discord webhook URL."); return; }
  props.setProperty("COMMISH_WEBHOOK", u);
  var id = ui.prompt("Your Discord user ID", "Optional: your Discord user ID (a long number; Discord > Settings > Advanced > Developer Mode, then right-click your name > Copy User ID) so each post @mentions you. Leave blank for no mention:", ui.ButtonSet.OK_CANCEL);
  if (id.getSelectedButton() === ui.Button.OK && /^\d{5,25}$/.test(id.getResponseText().trim())) props.setProperty("COMMISH_ID", id.getResponseText().trim()); else props.deleteProperty("COMMISH_ID");
  pingCommish("✅ Request pings are on. You'll hear about every buy, use and signing request here.");
  ui.alert("Saved. A test message was sent to the channel.");
}

function pingCommish(text) {
  var props = PropertiesService.getScriptProperties(), u = props.getProperty("COMMISH_WEBHOOK"); if (!u) return;
  var id = props.getProperty("COMMISH_ID"), body = { content: ((id ? "<@" + id + "> " : "") + text).slice(0, 1990), allowed_mentions: id ? { users: [id] } : { parse: [] } };
  try { UrlFetchApp.fetch(u, { method: "post", contentType: "application/json", muteHttpExceptions: true, payload: JSON.stringify(body) }); } catch (e) { /* a failed ping never blocks a request */ }
}

function teamLabel(code) { var t = teamRow(code); return t ? (t[2] ? String(t[2]).trim() + " " : "") + String(t[1]) + " (" + code + ")" : code; }

// ---------- approvals ----------

/** True when the Schedule tab has a match on today's date (Eastern): approved requests wait for the next day. */
function matchDayToday() {
  var today = Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd");
  return sheetRows("Schedule").slice(1).some(function (r) {
    var d = r[0] instanceof Date ? Utilities.formatDate(r[0], TZ, "yyyy-MM-dd") : String(r[0]).trim();
    return d === today && r[4] && r[5];
  });
}

/** Runs hourly (and from the menu). Rejected rows are closed; approved rows are applied unless today is a match day:
 *  a buy takes the price from the team's balance. A use is marked Approved for the commissioner to carry out. */
function applyApproved() {
  var lock = LockService.getScriptLock(); if (!lock.tryLock(20000)) return; // another run is applying them
  try { applyApproved_(); } finally { lock.releaseLock(); }
}
function applyApproved_() {
  var sh = SpreadsheetApp.getActive().getSheetByName("Pending"); if (!sh) return;
  var rows = sh.getDataRange().getValues(), now = new Date(), held = matchDayToday();
  var prices = {}; sheetRows("Items").slice(1).forEach(function (r) { prices[String(r[0])] = Number(r[1]) || 0; });
  var mgr = SpreadsheetApp.getActive().getSheetByName("Managers"), mrows = mgr.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    var r = rows[i], status = String(r[8] || "Pending");
    if (status !== "Pending" && status !== "Approved, waiting for match day to end") continue;
    if (r[2] === "Open pack") continue; // opened from the Packs menu
    if (r[7] === true) { sh.getRange(i + 1, 9, 1, 2).setValues([["Rejected", now]]); continue; }
    if (r[6] !== true) continue;
    if (held) { if (status !== "Approved, waiting for match day to end") sh.getRange(i + 1, 9).setValue("Approved, waiting for match day to end"); continue; }
    if (r[2] === "Buy") {
      var cost = (prices[String(r[3])] || 0) * (Number(r[4]) || 1), done = false;
      for (var j = 1; j < mrows.length; j++) if (String(mrows[j][0]).toUpperCase() === String(r[1]).toUpperCase()) {
        var bal = Number(mrows[j][2]) || 0;
        if (bal < cost) { sh.getRange(i + 1, 9, 1, 2).setValues([["Not enough currency", now]]); done = true; break; }
        mrows[j][2] = bal - cost; mgr.getRange(j + 1, 3).setValue(bal - cost);
        sh.getRange(i + 1, 9, 1, 2).setValues([["Bought", now]]); done = true;
        pingCommish("💰 **" + teamLabel(String(r[1]).toUpperCase()) + "** bought " + (Number(r[4]) || 1) + " × **" + r[3] + "** for " + cost + " (balance now " + (bal - cost) + ").");
        break;
      }
      if (!done) sh.getRange(i + 1, 9, 1, 2).setValues([["No such team on Managers", now]]);
    } else if (r[2] === "Sign") {
      // With contracts on, the price of the length asked for comes off the balance once the signing goes through.
      var code = String(r[1]).toUpperCase(), season = contractSeason(), offers = season ? contractOffers(season) : [];
      var type = season ? String(r[10] || "").trim() || (offers[0] || {}).type || "" : "", offer = offers.filter(function (o) { return o.type === type; })[0], st, m = -1;
      mrows.forEach(function (x, k) { if (k && String(x[0]).toUpperCase() === code) m = k; });
      if (season && !offer) st = "Not signed: that contract isn't on offer";
      else if (offer && offer.price > (m > 0 ? Number(mrows[m][2]) || 0 : 0)) st = "Not enough currency";
      else st = signFreeAgent(code, String(r[3]).trim(), type);
      if (st === "Signed" && offer && offer.price) { mrows[m][2] = (Number(mrows[m][2]) || 0) - offer.price; mgr.getRange(m + 1, 3).setValue(mrows[m][2]); }
      sh.getRange(i + 1, 9, 1, 2).setValues([[st, now]]);
      pingCommish((st === "Signed" ? "📝 **" + teamLabel(String(r[1]).toUpperCase()) + "** signed **" + r[3] + "**" + (type ? " (" + type + (offer.price ? ", " + offer.price + " off the balance" : "") + ")" : "") + "." : "⚠️ Signing " + r[3] + " for " + teamLabel(String(r[1]).toUpperCase()) + " didn't go through: " + st + "."));
    } else {
      sh.getRange(i + 1, 9, 1, 2).setValues([["Approved: carry out", now]]);
      pingCommish("🎯 Approved: **" + teamLabel(String(r[1]).toUpperCase()) + "** uses " + (Number(r[4]) || 1) + " × **" + r[3] + "**" + (r[5] ? " · \"" + r[5] + "\"" : "") + ". Carry it out on the sheet.");
    }
  }
}

/** Ticking Approve or Reject on Pending applies it straight away (an installable edit trigger, so it can ping Discord).
 *  The hourly job stays as a back-up, and releases approvals held over a match day. */
function pendingEdited(e) {
  if (!e || !e.range) return;
  var sh = e.range.getSheet();
  if (sh.getName() !== "Pending" || e.range.getRow() < 2) return;
  var c1 = e.range.getColumn(), c2 = c1 + e.range.getNumColumns() - 1;
  if (c2 < 7 || c1 > 8) return; // only the Approve (G) and Reject (H) columns
  applyApproved();
}

function installTriggers() {
  ScriptApp.getProjectTriggers().forEach(function (t) { var f = t.getHandlerFunction(); if (f === "applyApproved" || f === "pendingEdited") ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger("applyApproved").timeBased().everyHours(1).create();
  ScriptApp.newTrigger("pendingEdited").forSpreadsheet(SpreadsheetApp.getActive()).onEdit().create();
  SpreadsheetApp.getUi().alert("Approve and Reject ticks on Pending now apply straight away (never on a match day). An hourly job also runs as a back-up.");
}
