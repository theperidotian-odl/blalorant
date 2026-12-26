/**
 * Blalorant packs (Apps Script, bound to the Command Center, next to Managers.gs).
 *
 * The commissioner gives packs from the Packs menu (to every team on the Managers tab, or to one team; either can be a
 * single-country pack). Given packs wait on the Unopened Packs tab until the manager presses Open on My Team, which opens
 * the pack straight away and pings the commissioner (Managers.gs askOpen). A pack is five fresh rolls of the PGPv2 tab (a copy of the ODL sheet's player
 * generator: name, nationality, role and agent growth rates, Valley, Peak). No rarities, no items, no skins.
 *
 * Each pulled player is written to the Pack Players tab, which the site's build reads together with the Players tab:
 *   - Every pulled player starts as a Free Agent. The commissioner puts them on a team: pick the team in the Team column's
 *     dropdown on Pack Players, or use Packs > Assign a free agent to a team…. A team can have at most 5 players; an edit
 *     that would go over is undone with a message.
 *   - Managers can also ask to sign a free agent. Any manager with an open spot can ask to sign a free agent from the
 *     My Team page; the request waits on the Pending tab for the commissioner's approval (see Managers.gs).
 *   - The team that pulled a player gets scouting information on them (the 🪪 report) even when they are a free agent.
 *
 * Every pack opening is posted to Discord (name, nation, top 3 growth-rate agents, ties broken by how many comps use the
 * agent, then alphabetically). The text is also saved on the Pack Log tab, so it can be copied by hand if Discord is down
 * or the webhook isn't set. The webhook lives in the script's properties, never on the sheet.
 */

var PACK_SIZE = 5, ROSTER_MAX = 5, FREE_AGENT = "Free Agent";

function packsMenu(ui) {
  ui.createMenu("Packs")
    .addItem("Give a pack to every manager…", "givePacksAll")
    .addItem("Give a pack to one team…", "givePackOne")
    .addSeparator()
    .addItem("Open a pack for one team right now…", "openPackNow")
    .addSeparator()
    .addItem("Assign a free agent to a team…", "assignFreeAgent")
    .addSeparator()
    .addItem("Set the pack-opening webhook…", "setPackWebhook")
    .addToUi();
}

// ---------- giving packs (they wait unopened until the manager opens them) ----------

var UNOPENED = ["Team", "Pack type", "Given (ET)", "Status", "Opened (ET)", "Pack"];
function unopenedSheet() { return ensure(SpreadsheetApp.getActive(), "Unopened Packs", UNOPENED); }

function grantPack(team, country) { unopenedSheet().appendRow([team, country || "", new Date(), "Unopened", "", ""]); }

function givePacksAll() {
  var ui = SpreadsheetApp.getUi(), teams = sheetRows("Managers").slice(1).map(function (r) { return String(r[0]).trim().toUpperCase(); }).filter(String);
  if (!teams.length) { ui.alert("There are no teams on the Managers tab yet."); return; }
  var country = askCountry(ui); if (country === null) return;
  var ok = ui.alert("Give packs", "Give one " + (country ? country + " " : "") + "pack to each of " + teams.length + " teams (" + teams.join(", ") + ")? They wait unopened until each manager opens theirs.", ui.ButtonSet.OK_CANCEL);
  if (ok !== ui.Button.OK) return;
  teams.forEach(function (t) { grantPack(t, country); });
  ui.alert("Done. " + teams.length + " packs are waiting on the Unopened Packs tab.");
}

function givePackOne() {
  var ui = SpreadsheetApp.getUi(), team = askTeam(ui, "Give a pack"); if (!team) return;
  var country = askCountry(ui); if (country === null) return;
  grantPack(team, country);
  ui.alert("Done. " + team + " has a" + (country ? " " + country : "") + " pack waiting to be opened.");
}

function askTeam(ui, title) {
  var r = ui.prompt(title, "Team code (for example GHA):", ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return null;
  var team = r.getResponseText().trim().toUpperCase();
  if (!teamRow(team)) { ui.alert("No team with the code " + team + " on the Teams tab."); return null; }
  return team;
}

// ---------- opening packs (the manager presses Open on My Team: Managers.gs askOpen) ----------

/** Opens a pack straight away for one team (no Unopened Packs row needed). */
function openPackNow() {
  var ui = SpreadsheetApp.getUi(), team = askTeam(ui, "Open a pack now"); if (!team) return;
  var country = askCountry(ui); if (country === null) return;
  var d = openPack(team, country);
  ui.alert("Pack opened for " + team, d.text + "\n\nDiscord: " + d.posted, ui.ButtonSet.OK);
}

/** "" for an ordinary pack, a country name for a single-country pack, null if cancelled. */
function askCountry(ui) {
  var r = ui.prompt("Pack type", "Leave blank for an ordinary pack, or type a country for a single-country pack (for example Brazil):", ui.ButtonSet.OK_CANCEL);
  return r.getSelectedButton() === ui.Button.OK ? r.getResponseText().trim() : null;
}

function setPackWebhook() {
  var ui = SpreadsheetApp.getUi(), r = ui.prompt("Discord webhook", "Paste the webhook URL for pack posts (it is kept in the script's properties, not on the sheet). Leave blank to stop posting:", ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var u = r.getResponseText().trim(), props = PropertiesService.getScriptProperties();
  if (!u) { props.deleteProperty("PACK_WEBHOOK"); ui.alert("Pack posts are off. The text still goes on the Pack Log tab."); return; }
  if (!/^https:\/\/(discord|discordapp)\.com\/api\/webhooks\//.test(u)) { ui.alert("That doesn't look like a Discord webhook URL."); return; }
  props.setProperty("PACK_WEBHOOK", u); ui.alert("Saved. Pack openings will be posted there.");
}

// ---------- opening a pack ----------

/** Rolls five players for a team, writes them to Pack Players, logs and posts the summary. */
function openPack(team, country) {
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var ss = SpreadsheetApp.getActive(), t = teamRow(team), teamName = String(t[1]);
    var gen = ss.getSheetByName("PGPv2"); if (!gen) throw new Error("The PGPv2 tab is missing.");
    var head = gen.getRange("A3:AW3").getValues()[0].map(String);
    var pp = packPlayersSheet(head), taken = takenNames();
    var packId = team + "-" + Utilities.formatDate(new Date(), TZ, "yyyyMMdd-HHmmss"), now = new Date(), rows = [], pulled = [];
    for (var k = 0; k < PACK_SIZE; k++) {
      var p = rollPlayer(gen, head, taken); taken[p.name] = true;
      if (country) p.nation = country;
      levelUpNew(p, startLevel(country, now));
      p.team = FREE_AGENT; // every pull is a free agent; the commissioner assigns players to teams
      rows.push(packRow(p, head, team, packId, now)); pulled.push(p);
    }
    gen.getRange("A1").clearContent();
    pp.getRange(pp.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);
    teamDropdown(pp);
    var text = packText(teamName, country, pulled), posted = postPack(text);
    var log = ensure(ss, "Pack Log", ["Opened (ET)", "Team", "Pack", "Discord text", "Posted"]);
    log.appendRow([now, team, packId, text, posted]);
    return { team: team, text: text, posted: posted, packId: packId };
  } finally { lock.releaseLock(); }
}

/** One fresh PGPv2 roll: writing to A1 makes every RANDBETWEEN on the tab roll again, then row 2 is read. */
function rollPlayer(gen, head, taken) {
  for (var tries = 0; tries < 20; tries++) {
    gen.getRange("A1").setValue(Math.random()); SpreadsheetApp.flush();
    var both = gen.getRange("A1:AW2").getValues(), sub = both[0].map(String), v = both[1], name = String(v[0]).trim();
    if (!name || taken[name]) continue;
    var p = { name: name, nation: String(v[1]).trim(), roles: {}, growth: {}, baseGrowth: {}, base: {}, valley: Number(v[head.indexOf("Valley")]), peak: Number(v[head.indexOf("Peak")]) };
    head.forEach(function (h, i) {
      if (i < 2 || h === "Valley" || h === "Peak" || !h) return;
      if (AGENT_LIST.indexOf(h) >= 0) p.growth[h] = Number(v[i]) || 0; else p.roles[h] = Number(v[i]) || 0;
    });
    // Combined growth rate, as PGPv2 row 11 works it out: the agent's own rate + its sub-role (row 1 names the sub-role
    // above each agent column, e.g. "Movement Duelist") + that sub-role's role (the last word, e.g. "Duelist").
    head.forEach(function (h, i) {
      if (AGENT_LIST.indexOf(h) < 0) return;
      var sr = sub[i].trim(), role = sr.split(" ").pop();
      p.baseGrowth[h] = p.growth[h]; p.growth[h] += (p.roles[sr] || 0) + (p.roles[role] || 0);
    });
    // Base stat on each agent, as PGPv2 rows 18-22 roll it: 1 + one point for each of 9 rolls of 1-100 under the combined rate.
    AGENT_LIST.forEach(function (a) { var s = 1; for (var j = 0; j < 9; j++) if (1 + Math.floor(Math.random() * 100) < p.growth[a]) s++; p.base[a] = s; });
    return p;
  }
  throw new Error("PGPv2 kept rolling names that are already taken.");
}

var AGENT_LIST = ["Jett", "Raze", "Waylay", "Neon", "Hush", "Reyna", "Phoenix", "Iso", "Yoru", "Sova", "Fade", "Breach", "Kayo", "Tejo",
  "Skye", "Gekko", "Brimstone", "Astra", "Mikz", "Omen", "Clove", "Harbor", "Viper", "Cypher", "Killjoy", "Deadlock", "Sage",
  "Vyse", "Chamber", "Veto"];
var START_LEVEL = 10, XP_PER_LEVEL = 100;
/** Players from single-country packs opened before this year (Eastern time) start at NATIONAL_LEVEL (Peridot 12/25). */
var NATIONAL_LEVEL = 30, NATIONAL_LEVEL_UNTIL = 2027;

/** The level a pack's players start at. It goes by when the pack is opened, not when it was given. */
function startLevel(country, now) {
  return country && Number(Utilities.formatDate(now, TZ, "yyyy")) < NATIONAL_LEVEL_UNTIL ? NATIONAL_LEVEL : START_LEVEL;
}

/** Takes a fresh roll (level 10) up to its starting level, rolled as every level-up is (src/levels.ts): for each level
 *  gained, every agent gets one roll with the growth rate as the % chance of +1, never above the level being reached. */
function levelUpNew(p, to) {
  p.level = to;
  for (var level = START_LEVEL + 1; level <= to; level++) AGENT_LIST.forEach(function (a) {
    if (Math.random() * 100 < p.growth[a] && p.base[a] < level) p.base[a]++;
  });
}

function packHeader(head) {
  var roles = head.slice(2).filter(function (h) { return h && h !== "Valley" && h !== "Peak" && AGENT_LIST.indexOf(h) < 0; });
  return ["Player", "Team", "Nationality", "Level", "XP", "Valley", "Peak", "Equipped item", "Pulled by", "Pack", "Pulled (ET)"]
    .concat(AGENT_LIST).concat(AGENT_LIST.map(function (a) { return "GR " + a; })).concat(roles.map(function (r) { return "Role " + r; }));
}

function packPlayersSheet(head) { return ensure(SpreadsheetApp.getActive(), "Pack Players", packHeader(head)); }

/** Level is XP / 100 and caps the Current Stat on every agent. */
function packRow(p, head, team, packId, now) {
  var level = p.level, roles = packHeader(head).slice(11 + 2 * AGENT_LIST.length).map(function (h) { return p.roles[h.slice(5)] || 0; });
  return [p.name, p.team, p.nation, level, level * XP_PER_LEVEL, p.valley, p.peak, "", team, packId, now]
    .concat(AGENT_LIST.map(function (a) { return Math.min(p.base[a], level); }))
    .concat(AGENT_LIST.map(function (a) { return p.growth[a]; })).concat(roles);
}

function takenNames() {
  var out = {};
  ["Players", "Pack Players"].forEach(function (n) { sheetRows(n).slice(1).forEach(function (r) { if (r[0]) out[String(r[0]).trim()] = true; }); });
  return out;
}

/** Players signed to a team: its rows on the Players tab plus its rows on Pack Players. */
function rosterCount(teamName) {
  var n = 0;
  ["Players", "Pack Players"].forEach(function (tab) {
    var rows = sheetRows(tab); if (!rows.length) return;
    var c = rows[0].map(function (h) { return String(h).trim().toLowerCase(); }).indexOf("team"); if (c < 0) return;
    rows.slice(1).forEach(function (r) { if (r[0] && String(r[c]).trim() === teamName) n++; });
  });
  return n;
}

/** How many comps use each agent (meta relevance, for breaking ties). */
function compCounts() {
  var n = {}; sheetRows("Comps").slice(1).forEach(function (r) { r.slice(2, 7).forEach(function (a) { if (a) n[String(a)] = (n[String(a)] || 0) + 1; }); });
  return n;
}

function topAgents(growth, counts, k) {
  return AGENT_LIST.slice().sort(function (a, b) {
    return (growth[b] - growth[a]) || ((counts[b] || 0) - (counts[a] || 0)) || a.localeCompare(b);
  }).slice(0, k);
}

/** A nation's flag: the Emoji column of the Teams row with that name (national teams), else a few extras, else none. */
var EXTRA_FLAGS = { "Peru": "🇵🇪", "Mexico": "🇲🇽", "Portugal": "🇵🇹", "Scotland": "🏴󠁧󠁢󠁳󠁣󠁴󠁿", "Wales": "🏴󠁧󠁢󠁷󠁬󠁳󠁿", "Sweden": "🇸🇪", "Norway": "🇳🇴", "Denmark": "🇩🇰",
  "Poland": "🇵🇱", "Ukraine": "🇺🇦", "Philippines": "🇵🇭", "Thailand": "🇹🇭", "Vietnam": "🇻🇳", "Indonesia": "🇮🇩", "Chile": "🇨🇱", "South Africa": "🇿🇦", "Morocco": "🇲🇦", "Saudi Arabia": "🇸🇦" };
function flagFor(nation) {
  var n = String(nation || "").trim().toLowerCase(), hit = "";
  sheetRows("Teams").slice(1).forEach(function (r) { if (!hit && String(r[1]).trim().toLowerCase() === n && r[2]) hit = String(r[2]).trim(); });
  sheetRows("National Teams").slice(1).forEach(function (r) { if (!hit && String(r[1]).trim().toLowerCase() === n && r[2]) hit = String(r[2]).trim(); });
  if (hit) return hit;
  for (var k in EXTRA_FLAGS) if (k.toLowerCase() === n) return EXTRA_FLAGS[k];
  return "";
}
function withFlag(nation) { var f = flagFor(nation); return (f ? f + " " : "") + nation; }

function packText(teamName, country, pulled) {
  var counts = compCounts(), tf = flagFor(teamName);
  var lines = pulled.map(function (p) {
    return "**" + p.name + "** · " + withFlag(p.nation) + " · " + topAgents(p.growth, counts, 3).join(", ");
  });
  return "📦 " + (tf ? tf + " " : "") + "**" + teamName + "** opened a" + (country ? " " + withFlag(country) : "") + " pack!\n" + lines.join("\n");
}

/** Posts to the pack webhook. Returns what happened, for the Pack Log. */
function postPack(text) {
  var u = PropertiesService.getScriptProperties().getProperty("PACK_WEBHOOK");
  if (!u) return "Not posted (no webhook set)";
  try {
    var r = UrlFetchApp.fetch(u, { method: "post", contentType: "application/json", muteHttpExceptions: true,
      payload: JSON.stringify({ content: text.slice(0, 1990), allowed_mentions: { parse: [] } }) });
    return r.getResponseCode() < 300 ? "Posted" : "Discord said " + r.getResponseCode();
  } catch (e) { return "Not posted (" + e.message + ")"; }
}

// ---------- assigning free agents (commissioner) ----------

/** The Team column on Pack Players is a dropdown: every team name on the Teams tab, plus Free Agent. */
function teamDropdown(sh) {
  var c = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String).indexOf("Team") + 1, n = sh.getLastRow() - 1;
  if (c < 1 || n < 1) return;
  var names = sheetRows("Teams").slice(1).map(function (r) { return String(r[1]).trim(); }).filter(String);
  sh.getRange(2, c, n, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList([FREE_AGENT].concat(names), true).setAllowInvalid(false).build());
}

function assignFreeAgent() {
  var ui = SpreadsheetApp.getUi(), free = packPlayers().filter(function (p) { return p.team === FREE_AGENT; });
  if (!free.length) { ui.alert("There are no free agents right now."); return; }
  var r = ui.prompt("Assign a free agent", "Free agents: " + free.map(function (p) { return p.n; }).join(", ") + "\n\nType the player's name:", ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var player = r.getResponseText().trim().toUpperCase(), team = askTeam(ui, "Assign " + player); if (!team) return;
  // With contracts on, you also pick the length. Your own assignments never cost the team anything.
  var season = contractSeason(), type = "";
  if (season) {
    var kinds = Object.keys(CONTRACT_TYPES), k = ui.prompt("Contract", "Type the contract length: " + kinds.join(", ") + ".", ui.ButtonSet.OK_CANCEL);
    if (k.getSelectedButton() !== ui.Button.OK) return;
    type = k.getResponseText().trim();
    if (kinds.indexOf(type) < 0) { ui.alert("That isn't one of the contract lengths (" + kinds.join(", ") + ")."); return; }
  }
  var st = signFreeAgent(team, player, type);
  if (st === "Signed") pingCommish("📝 **" + teamLabel(team) + "** signed **" + player + "** (assigned by the commissioner).");
  ui.alert(st === "Signed" ? player + " is now on " + teamLabel(team) + ". The site shows it within a few minutes." : "Not assigned: " + st + ".");
}

/** Simple trigger: picking a team in the Team dropdown on Pack Players is checked against the 5-player cap. */
function onEdit(e) {
  try {
    var sh = e.range.getSheet(); if (sh.getName() !== "Pack Players" || e.range.getRow() < 2 || e.range.getNumRows() > 1 || e.range.getNumColumns() > 1) return;
    var c = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String).indexOf("Team") + 1;
    if (e.range.getColumn() !== c) return;
    var v = String(e.value || "").trim(), season = contractSeason();
    if (!v || v === FREE_AGENT) { if (season) writeContract(sh, e.range.getRow(), "", season); return; }
    if (rosterCount(v) > ROSTER_MAX) {
      e.range.setValue(e.oldValue || FREE_AGENT);
      SpreadsheetApp.getActive().toast(v + " already has " + ROSTER_MAX + " players, so that change was undone.", "Roster full", 8);
    } else if (season && v !== String(e.oldValue || "").trim()) {
      // A new team means a new contract: the first length on offer. Change it in the Contract column if needed.
      var offer = contractOffers(season)[0];
      writeContract(sh, e.range.getRow(), offer ? offer.type : "", season);
      SpreadsheetApp.getActive().toast(offer ? "Given a " + offer.type + " contract from Season " + season + "." : "No contract is on offer, so this player has none.", "Contract", 8);
    }
  } catch (err) { /* never block an edit */ }
}

// ---------- free agents and scouting (used by Managers.gs) ----------

/** Pack Players rows as objects: {n, team, nat, lvl, pulledBy, prof: {agent: n}, growth: {agent: n}}. */
function packPlayers() {
  var rows = sheetRows("Pack Players"); if (rows.length < 2) return [];
  var h = rows[0].map(String), col = function (n) { return h.indexOf(n); }, book = itemBook(); // Items.gs
  return rows.slice(1).filter(function (r) { return r[0]; }).map(function (r) {
    var prof = {}, growth = {};
    AGENT_LIST.forEach(function (a) { var i = col(a), g = col("GR " + a); if (i >= 0) prof[a] = Number(r[i]) || 0; if (g >= 0) growth[a] = Number(r[g]) || 0; });
    applyItem(book, r[col("Equipped item")], Number(r[col("Level")]) || 0, prof, growth);
    return { n: String(r[0]).trim(), team: String(r[col("Team")]).trim(), nat: String(r[col("Nationality")]), contract: col("Contract") < 0 ? null : readContract(r[col("Contract")], r[col("Contract") + 1], r[col("Contract") + 2]), lvl: Number(r[col("Level")]) || 0,
      pulledBy: String(r[col("Pulled by")]).trim().toUpperCase(), prof: prof, growth: growth, row: 0,
      valley: Number(r[col("Valley")]) || null, peak: Number(r[col("Peak")]) || null };
  });
}

/** Signs a free agent to a team (after the commissioner approves). `type` is the contract length while
 *  contracts are on (Contracts.gs), and the signing is then posted. Returns the status for the Pending tab. */
function signFreeAgent(teamCode, player, type) {
  var t = teamRow(teamCode); if (!t) return "No such team";
  var teamName = String(t[1]);
  if (rosterCount(teamName) >= ROSTER_MAX) return "No room: the roster has " + ROSTER_MAX + " players";
  var sh = SpreadsheetApp.getActive().getSheetByName("Pack Players"); if (!sh) return "No such free agent";
  var rows = sh.getDataRange().getValues(), c = rows[0].map(String).indexOf("Team");
  for (var i = 1; i < rows.length; i++) if (String(rows[i][0]).trim().toUpperCase() === String(player).trim().toUpperCase()) {
    if (String(rows[i][c]).trim() !== FREE_AGENT) return "Already signed by " + rows[i][c];
    sh.getRange(i + 1, c + 1).setValue(teamName);
    if (type) { writeContract(sh, i + 1, type, contractSeason()); announceSigning(teamCode, String(rows[i][0]).trim(), type); }
    return "Signed";
  }
  return "No such free agent";
}
