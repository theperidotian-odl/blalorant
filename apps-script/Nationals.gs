/**
 * Blalorant national teams (Apps Script, bound to the Command Center, next to Managers.gs and Packs.gs).
 *
 * A manager runs a national team next to their club, with the same code: the nation whose Manager on the National Teams tab
 * is the manager's name on the Teams tab. They pick the five who play from every player of that nationality, whatever club
 * the player is on. Running a nation gives scouting on the five the manager saved (Peridot 12/27), and otherwise only on
 * players they
 * pulled from a pack or signed to their club, as privateTeam already sends. Balance, shop, packs and signings stay with
 * the club. Nothing here does anything while Settings "National teams" is not On.
 *
 * National Teams tab: Code | Nation | Emoji | Primary | Secondary | Region | Manager | Player 1 ... Player 5 | Status
 * (the site's src/nationals.ts reads the same tab: places left blank go to the strongest five).
 */
var NATIONS_TAB = "National Teams", NATION_FIVE = 5;

function nationalsOn() {
  return sheetRows("Settings").some(function (r) { return String(r[0]).trim().toLowerCase() === "national teams" && /^on$/i.test(String(r[1]).trim()); });
}

/** The national team this club's manager runs: {row, id, name, cols, picks}, or null. */
function nationOf(code) {
  if (!nationalsOn()) return null;
  var t = teamRow(code), who = t ? String(t[7] || "").trim().toLowerCase() : "";
  if (!who || who === "npc") return null;
  var rows = sheetRows(NATIONS_TAB); if (rows.length < 2) return null;
  var h = rows[0].map(function (x) { return String(x).trim().toLowerCase(); }), cM = h.indexOf("manager"), cC = h.indexOf("code"), cN = h.indexOf("nation");
  var cols = []; h.forEach(function (x, i) { if (/^player \d+$/.test(x)) cols.push(i); });
  if (cM < 0 || cC < 0 || cN < 0 || cols.length < NATION_FIVE) return null;
  for (var i = 1; i < rows.length; i++) if (rows[i][cC] && String(rows[i][cM]).trim().toLowerCase() === who) {
    return { row: i + 1, id: String(rows[i][cC]).trim(), name: String(rows[i][cN]).trim(), cols: cols,
      picks: cols.map(function (c) { return String(rows[i][c]).trim(); }).filter(String) };
  }
  return null;
}

/** Settings "National five set until" (a date, Eastern time; Peridot 12/26: the tournament ends 1/22). A saved five can't
 *  be changed from My Team up to the end of that day. Blank, or once it has passed: managers pick a new five. */
function fiveSetUntil() {
  var v = ""; sheetRows("Settings").forEach(function (r) { if (String(r[0]).trim().toLowerCase() === "national five set until") v = r[1]; });
  var m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(String(v).trim()), day = "";
  if (v instanceof Date && !isNaN(v.getTime())) day = Utilities.formatDate(v, SpreadsheetApp.getActive().getSpreadsheetTimeZone(), "yyyy-MM-dd");
  else if (m) day = m[1] + "-" + ("0" + m[2]).slice(-2) + "-" + ("0" + m[3]).slice(-2);
  if (!day) return null;
  var now = Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd");
  return now <= day ? day : null;
}
function fiveIsSet(x) { return x.picks.length >= NATION_FIVE && fiveSetUntil() !== null; }

function nationPlayers(name) {
  var n = name.toLowerCase();
  return packPlayers().filter(function (p) { return p.nat.trim().toLowerCase() === n; });
}

/** What My Team shows under National: every player of the nation (public details only), and the picks saved on the tab. */
function privateNation(code) {
  var x = nationOf(code); if (!x) return null;
  var all = nationPlayers(x.name), picks = x.picks.filter(function (n) { return all.some(function (p) { return p.n === n; }); });
  // Scouting (never Valley or Peak) on the players signed to the national team: the five saved (Peridot 12/27).
  var players = all.map(function (p) {
    var o = { n: p.n, team: p.team, nat: p.nat, lvl: p.lvl };
    if (picks.indexOf(p.n) >= 0) { o.prof = p.prof; o.growth = p.growth; }
    return o;
  });
  return { id: x.id, name: x.name, players: players, picks: picks, setUntil: fiveIsSet(x) ? fiveSetUntil() : "" };
}

/** Saves the manager's five, once: a saved five is set for the whole tournament (Peridot 12/26), up to Settings "National
 *  five set until". Only the commissioner can change it before then, by clearing or typing over Player 1-5. */
function saveFive(code, req) {
  var lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    var x = nationOf(code); if (!x) return { ok: false, error: "You don't have a national team." };
    if (fiveIsSet(x)) return { ok: false, error: "Your five are already set for the tournament. Ask the commissioner if they need to change." };
    var names = Array.isArray(req.players) ? req.players.map(String) : [], pool = nationPlayers(x.name).map(function (p) { return p.n; });
    if (names.length !== NATION_FIVE) return { ok: false, error: "Pick exactly " + NATION_FIVE + " players." };
    if (names.some(function (n, i) { return pool.indexOf(n) < 0 || names.indexOf(n) !== i; })) return { ok: false, error: "One of those players can't play for " + x.name + ". Reload the page and pick again." };
    var sh = SpreadsheetApp.getActive().getSheetByName(NATIONS_TAB);
    x.cols.forEach(function (c, i) { sh.getRange(x.row, c + 1).setValue(names[i] || ""); });
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  return { ok: true, team: privateTeam(code) };
}
