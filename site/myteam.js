// My Team: a manager enters their team's private code; the manager web app (Apps Script on the Command Center) checks it
// and sends back that team's private details only. Shown in the Rosters style: growth rates and off-meta proficiency per
// player, the balance, the shop (Buy / Use send a request that waits for the commissioner), and the team's requests.
// The code stays in this tab (sessionStorage) unless the manager ticks "Remember on this device" (localStorage).
(function () {
  "use strict";
  var C = window.Common, B = window.Brand, esc = C.esc, box = document.getElementById("myteam");
  var KEY = "blalorant.mgrcode", KEY_T = "blalorant.mgrteam", url = "", code = "", team = null, commish = null, busy = false, msg = "";

  function saved() { try { return sessionStorage.getItem(KEY) || localStorage.getItem(KEY) || ""; } catch (e) { return ""; } }
  // remember: true or false is the manager's choice on the form; undefined is an automatic sign-in with a saved code,
  // which leaves whatever is remembered on this device as it is.
  function keep(k, v, remember) {
    try { sessionStorage.setItem(k, v); if (remember === true) localStorage.setItem(k, v); else if (remember === false) localStorage.removeItem(k); } catch (e) {}
  }
  function forget() { try { sessionStorage.removeItem(KEY); localStorage.removeItem(KEY); sessionStorage.removeItem(KEY_T); localStorage.removeItem(KEY_T); sessionStorage.removeItem("blalorant.scout"); } catch (e) {} code = ""; team = null; commish = null; rolls = []; msg = ""; render(); }

  // text/plain keeps this a "simple" request, so the browser sends it to Apps Script without a CORS preflight.
  function call(body) {
    return fetch(url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body) })
      .then(function (r) { return r.json(); })
      .catch(function () { return { ok: false, error: "Couldn't reach the manager service. Try again in a minute." }; });
  }


  function login() {
    return '<form class="mgr-login" id="mgrform"><label for="mgrcode">Manager code</label>' +
      '<input id="mgrcode" name="code" autocomplete="off" spellcheck="false" placeholder="WORD-00-WORD-00" required>' +
      '<label class="rem"><input type="checkbox" id="mgrrem"> Remember on this device</label>' +
      '<button type="submit" class="pill"' + (busy ? " disabled" : "") + ">" + (busy ? "Checking…" : "Open my team") + "</button></form>" +
      (msg ? '<p class="mgr-msg" role="alert">' + esc(msg) + "</p>" : "") +
      '<p class="muted small">Don\'t have a code? Ask the commissioner. Codes are private: no names or emails are kept.</p>';
  }

  function table(title, sub, agents, rows, style, mark) {
    if (!agents.length) return '<h4>' + esc(title) + '</h4><p class="muted pad">' + esc(sub) + "</p>";
    var head = '<tr><th class="rowh">Player</th>' + agents.map(function (a) { return '<th class="agh" style="' + C.agentStyle(a) + '">' + esc(a) + "</th>"; }).join("") + "</tr>";
    return "<h4>" + esc(title) + (agents.length > 8 ? ' <span class="muted small">(scroll sideways for every agent →)</span>' : "") + "</h4><div class=\"scroll\"><table class=\"prof\"><thead>" + head + "</thead><tbody>" +
      rows.map(function (r) { return '<tr><th class="rowh">' + C.pname(r.n) + "</th>" + agents.map(function (a) { var v = r.v[a]; return v === undefined || v === null || v === "" ? "<td>–</td>" : '<td class="num" style="' + style(v, a, r) + '">' + esc(v) + (mark ? mark(v, a, r) : "") + "</td>"; }).join("") + "</tr>"; }).join("") +
      "</tbody></table></div>";
  }

  // The team's comps on every map, as on Rosters (from rosters.json, loaded once).
  var rosterData = null;
  C.getJson("rosters.json").then(function (d) { rosterData = d; if (team) render(); });
  function compTable(id) {
    var rt = rosterData && (rosterData.teams || []).filter(function (x) { return x.id === id; })[0];
    if (!rosterData) return "<h4>Comps by map</h4><p class=\"muted pad\">Loading…</p>";
    var maps = rt ? rt.comps || [] : [];
    if (!maps.length) return '<h4>Comps by map</h4><p class="muted pad">' + (rt && rt.players.length ? "Your team needs five players for its comps." : "No players yet.") + "</p>";
    var head = '<tr><th class="rowh">Map</th><th class="msc" title="Sum of the five players\' proficiency on their agents for that map">Map score</th>' + rt.players.map(function (p) { return '<th class="pc">' + C.pname(p.n) + "</th>"; }).join("") + "</tr>";
    var rows = maps.map(function (c) {
      // Map score: the five players' proficiency summed; "?" if any of it is hidden (players you haven't scouted).
      var sum = 0, known = c.picks.length > 0;
      c.picks.forEach(function (x) { var v = C.prof(x[0], x[1], x[2]); if (v == null) known = false; else sum += Number(v); });
      return '<tr><th class="rowh">' + esc(c.map) + '<span class="comp">' + esc(c.comp) + '</span></th><td class="msc">' + (known ? sum : '<span class="muted" title="Scout every player to see it">?</span>') + "</td>" + rt.players.map(function (p) {
        var pick = c.picks.filter(function (x) { return x[0] === p.n; })[0];
        return pick ? '<td class="ag" style="' + C.agentStyle(pick[1]) + '">' + esc(pick[1]) + (C.prof(pick[0], pick[1], pick[2]) != null ? '<span class="pv" title="Proficiency">' + esc(C.prof(pick[0], pick[1], pick[2])) + "</span>" : "") + "</td>" : '<td class="ag bench">bench</td>';
      }).join("") + "</tr>";
    }).join("");
    return '<h4>Comps by map</h4><div class="scroll"><table class="comps"><thead>' + head + "</thead><tbody>" + rows + "</tbody></table></div>";
  }

  function view() {
    var t = team, bt = B.byId(t.id), mk = B.mark(t.id);
    var growth = table("Growth rates", "No growth rates on the sheet yet.", t.growthAgents, t.players.map(function (p) { return { n: p.n, v: p.growth }; }), function (v) { return C.grStyle(v); });
    // Meta agents (used in the comps), most-used first, as on Rosters.
    var offSet = {}; (t.offMeta || []).forEach(function (a) { offSet[a] = 1; });
    var metaA = C.metaAgents().filter(function (a) { return !offSet[a]; });
    if (!metaA.length) metaA = (t.growthAgents || []).filter(function (a) { return !offSet[a]; });
    var onMeta = table("Proficiency on meta agents", "No comps yet, so there are no meta agents.", metaA, t.players.map(function (p) { return { n: p.n, v: p.prof || {}, g: p.growth }; }), function (v, a, r) { return C.profStyle(v, (C.card(r.n) || {}).lvl || 10); }, function (v, a, r) { return C.profMark(v, (C.card(r.n) || {}).lvl || 10, r.g ? r.g[a] : null); });
    var off = table("Proficiency on off-meta agents", "Every agent is in at least one comp, so there are no off-meta agents.", t.offMeta, t.players.map(function (p) { return { n: p.n, v: p.off, g: p.growth }; }), function (v, a, r) { return C.profStyle(v, (C.card(r.n) || {}).lvl || 10); }, function (v, a, r) { return C.profMark(v, (C.card(r.n) || {}).lvl || 10, r.g ? r.g[a] : null); });
    var shop = t.items.length ? '<div class="scroll"><table class="shop"><thead><tr><th class="rowh">Item</th><th>Price</th><th class="desc">What it does</th><th>Qty</th><th></th></tr></thead><tbody>' +
      t.items.map(function (it, i) {
        return '<tr><th class="rowh">' + esc(it.item) + "</th><td>" + esc(it.price) + '</td><td class="desc">' + esc(it.desc) + '</td><td><input type="number" min="1" max="10" value="1" class="qty" data-i="' + i + '" aria-label="Quantity of ' + esc(it.item) + '"></td>' +
          '<td class="acts"><button type="button" class="pill" data-kind="buy" data-i="' + i + '"' + (busy ? " disabled" : "") + '>Buy</button> <button type="button" class="pill" data-kind="use" data-i="' + i + '"' + (busy ? " disabled" : "") + ">Use</button></td></tr>";
      }).join("") + "</tbody></table></div>" : '<p class="muted pad">The shop is empty for now.</p>';
    var full = (t.signed || 0) >= (t.rosterMax || 5);
    var fa = (t.freeAgents || []).length ? '<div class="scroll"><table class="reqs"><thead><tr><th class="rowh">Player</th><th>Nation</th><th>Lv</th><th></th></tr></thead><tbody>' +
      t.freeAgents.map(function (p, i) {
        return '<tr><th class="rowh">' + C.pname(p.n) + "</th><td>" + esc(p.nat) + "</td><td>" + esc(p.lvl) + '</td><td class="acts"><button type="button" class="pill" data-sign="' + i + '"' + (busy || full ? " disabled" : "") + ">Ask to sign</button></td></tr>";
      }).join("") + "</tbody></table></div>" : '<p class="muted pad">No free agents right now.</p>';
    var sc = (t.scouted || []).length ? '<p class="pad">' + t.scouted.map(function (p) { return C.pname(p.n) + ' <span class="muted small">(' + esc(p.team) + ")</span>"; }).join(" · ") + "</p>" : '<p class="muted pad">Players you pull from packs who end up elsewhere show here.</p>';
    var packs = (t.packs || []).length ? '<div class="pad packs">' + t.packs.map(function (p) {
      var label = (p.type ? p.type + " pack" : "Pack");
      return p.status === "Requested" ? '<span class="pill" aria-disabled="true">📦 ' + esc(label) + " · opening…</span>"
        : '<button type="button" class="pill" data-open="' + esc(p.id) + '"' + (busy ? " disabled" : "") + ">📦 Open " + esc(label.toLowerCase()) + "</button>";
    }).join(" ") + "</div>" : '<p class="muted pad">No packs waiting. The commissioner hands them out.</p>';
    var reqs = t.requests.length ? '<div class="scroll"><table class="reqs"><thead><tr><th class="rowh">Asked</th><th>Request</th><th>Status</th></tr></thead><tbody>' +
      t.requests.map(function (r) { return '<tr><th class="rowh">' + esc(r.when) + "</th><td>" + esc(r.action === "Sign" ? "Sign " + r.item : r.action === "Open pack" ? "Open " + r.item.toLowerCase() : r.action + " " + r.qty + " × " + r.item) + (r.note ? ' <span class="muted">· ' + esc(r.note) + "</span>" : "") + '</td><td class="st ' + (/^Pending|waiting/.test(r.status) ? "wait" : /Rejected|Not enough|No such|No room|Already/.test(r.status) ? "no" : "yes") + '">' + esc(r.status) + "</td></tr>"; }).join("") +
      "</tbody></table></div>" : '<p class="muted pad">No requests yet.</p>';
    return '<div class="teams"><section class="team"><h3 style="' + B.cardStyle(t.id) + '">' + (mk ? mk + " " : "") + esc(bt ? bt.name : t.name) + ' <span class="code">' + esc(t.id) + '</span>' + '<span class="mgr">Manager: ' + esc((bt && bt.manager) || "NPC") + "</span>" +
      '<button type="button" class="pill logout" id="mgrout">Sign out</button></h3>' +
      '<p class="bal">Roster: <b>' + esc(t.signed || 0) + " / " + esc(t.rosterMax || 5) + "</b> · Balance: <b>" + esc(t.balance) + "</b></p>" + (msg ? '<p class="mgr-msg pad" role="status">' + esc(msg) + "</p>" : "") +
      "<h4>Packs</h4>" + '<p class="muted pad small">Opening a pack rolls five players straight away. They all go to free agents and to Discord, and the commissioner places them on teams.</p>' + packs +
      compTable(t.id) + growth + onMeta + off +
      "<h4>Free agents</h4>" + '<p class="muted pad small">' + (full ? "Your roster is full, so you can't sign anyone right now." : "Asking to sign sends a request. The player joins your team once the commissioner approves it (never on a match day).") + "</p>" + fa +
      "<h4>Scouted players 🪪</h4>" + sc +
      "<h4>Shop</h4>" + '<p class="muted pad small">Buying or using an item sends a request. Nothing changes until the commissioner approves it, and approved requests are never applied on a match day.</p>' +
      '<div class="pad"><label class="note">Note for the commissioner (optional) <input id="mgrnote" maxlength="200" placeholder="For example: use on Map 2 player BRA-101"></label></div>' + shop +
      "<h4>Your requests</h4>" + reqs + "</section></div>";
  }

  // Commissioner view (Peridot 12/22): view-only. Every player's Valley and Peak here; on every page each player's 🪪
  // report shows all agents' proficiency, growth rates, Valley and Peak. Edits and approvals stay on the sheet.
  // Round ratios of finished official matches (Peridot 12/22), from the public results file: rounds won by each team, team
  // 1's share, and how often the attacking side won a round, newest first.
  var results = null, rolls = [], rollPick = "";
  // What each player rolled on each map (Peridot 12/22): the Valley-Peak roll, the nudge and the strength, from the
  // hidden Rolls tab, sent only to the commissioner login. Pick a match; one table per map.
  function rollTable() {
    var by = {}, info = {};
    rolls.forEach(function (r) { (by[String(r[0])] = by[String(r[0])] || []).push(r); });
    (results || []).forEach(function (m) { info[m.k] = m; });
    if (!rollPick) return '<h4 id="rolls">Rolls</h4><p class="muted pad">Pick a match in the table above (🎲) to see what every player rolled on each map.</p>';
    var m = info[rollPick], rows = by[rollPick] || [], title = m ? esc(m.t1.n) + " " + m.wins[0] + "–" + m.wins[1] + " " + esc(m.t2.n) : esc(rollPick);
    var head = '<h4 id="rolls">Rolls · ' + title + "</h4>";
    if (!rows.length) return head + '<p class="muted pad">Not recorded yet: rolls appear within a few minutes of a match finishing.</p>';
    if (!rows[0][2]) return head + '<p class="muted pad">' + esc(rows[0][4]) + "</p>";
    var maps = [], players = [], cell = {};
    rows.forEach(function (r) {
      var mk = r[1] + "", pk = r[3] + "|" + r[4];
      if (maps.indexOf(mk) < 0) maps.push(mk);
      if (players.indexOf(pk) < 0) players.push(pk);
      cell[pk + "|" + mk] = r;
    });
    var mapName = {}; rows.forEach(function (r) { mapName[r[1] + ""] = r[2]; });
    var n2 = function (v, d) { return v === "" || v == null ? "–" : Number(v).toFixed(d); };
    return head + '<p class="muted small pad">Big number: the strength used on that map. Under it: the agent, the roll between the player\'s Valley and Peak (×) and the nudge (−0.50 to +0.60).</p>' +
      '<div class="scroll"><table class="reqs rolls"><thead><tr><th>Team</th><th class="rowh">Player</th>' + maps.map(function (k) { return "<th>" + esc(k) + ". " + esc(mapName[k]) + "</th>"; }).join("") + "</tr></thead><tbody>" +
      players.map(function (pk) {
        var t = pk.split("|")[0], n = pk.slice(t.length + 1);
        return "<tr><td>" + (B.mark(t) || "") + " " + esc(t) + '</td><th class="rowh">' + C.pname(n) + "</th>" + maps.map(function (k) {
          var r = cell[pk + "|" + k]; if (!r) return '<td class="muted">–</td>';
          return '<td class="num roll"><b>' + n2(r[8], 2) + '</b><span class="rd"><span class="agent-chip" style="' + C.agentStyle(r[5]) + '">' + esc(r[5]) + "</span> ×" + n2(r[6], 3) + " " + (Number(r[7]) > 0 ? "+" : "") + n2(r[7], 2) + "</span></td>";
        }).join("") + "</tr>";
      }).join("") + "</tbody></table></div>";
  }
  function loadResults() { C.getJson("data/results.json").then(function (d) { results = (d && d.matches) || []; if (commish) render(); }); }
  function roundTable() {
    if (!results) return '<p class="muted pad">Loading finished matches…</p>';
    if (!results.length) return '<p class="muted pad">No finished matches yet.</p>';
    var pct = function (a, b) { return b ? Math.round(100 * a / b) + "%" : "–"; }, byMap = {}, maps = [];
    var count = function (x) { var n = 0, a = 0; (x.r || []).forEach(function (r) { n++; if (r[1] === r[2]) a++; }); return [n, a]; };
    var rows = results.slice().sort(function (a, b) { return b.s - a.s; }).map(function (m) {
      var when = esc(new Date(m.s).toLocaleString([], { month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" }));
      var title = (B.mark(m.t1.id) || "") + " " + esc(m.t1.n) + " " + m.wins[0] + "–" + m.wins[1] + " " + esc(m.t2.n) + " " + (B.mark(m.t2.id) || "");
      return (m.m || []).map(function (x, i) {
        var c = count(x), t = x.sc[0] + x.sc[1], mm = byMap[x.map] || (byMap[x.map] = { maps: 0, rounds: 0, atk: 0, ot: 0 });
        if (!mm.maps) maps.push(x.map);
        mm.maps++; mm.rounds += c[0]; mm.atk += c[1]; if (t > 24) mm.ot++;
        return "<tr" + (i ? ' class="cont"' : "") + "><td>" + (i ? "" : when) + '</td><th class="rowh">' + (i ? "" : '<button type="button" class="pill dice" data-rolls="' + esc(m.k) + '" title="What every player rolled">🎲</button> ' + title) + "</th><td>" + esc(x.map) + '</td><td class="num">' + x.sc[0] + "–" + x.sc[1] +
          '</td><td class="num">' + pct(x.sc[0], t) + '</td><td class="num">' + pct(c[1], c[0]) + "</td></tr>";
      }).join("");
    }).join("");
    var all = { maps: 0, rounds: 0, atk: 0, ot: 0 };
    maps.sort();
    var sum = maps.map(function (k) { var v = byMap[k]; all.maps += v.maps; all.rounds += v.rounds; all.atk += v.atk; all.ot += v.ot;
      return '<tr><th class="rowh">' + esc(k) + '</th><td class="num">' + v.maps + '</td><td class="num">' + v.rounds + '</td><td class="num">' + pct(v.atk, v.rounds) + '</td><td class="num">' + pct(v.rounds - v.atk, v.rounds) + '</td><td class="num">' + v.ot + "</td></tr>"; }).join("") +
      '<tr class="tot"><th class="rowh">All maps</th><td class="num">' + all.maps + '</td><td class="num">' + all.rounds + '</td><td class="num">' + pct(all.atk, all.rounds) + '</td><td class="num">' + pct(all.rounds - all.atk, all.rounds) + '</td><td class="num">' + all.ot + "</td></tr>";
    return '<h4>Round ratios by map</h4><p class="muted small pad">Every finished official map (' + results.length + ' matches): how often the attacking and defending sides won a round, and how many maps went to overtime.</p>' +
      '<div class="scroll"><table class="reqs rounds"><thead><tr><th class="rowh">Map</th><th>Played</th><th>Rounds</th><th>Attack won</th><th>Defence won</th><th>Overtime</th></tr></thead><tbody>' + sum + "</tbody></table></div>" +
      '<h4>Round ratios per match</h4><p class="muted small pad">Each map of each finished match, newest first: the score (team 1 first), team 1\'s share of rounds, and how often the attacking side won.</p>' +
      '<div class="scroll"><table class="reqs rounds"><thead><tr><th>When</th><th class="rowh">Match</th><th>Map</th><th>Score</th><th>T1 share</th><th>Attack won</th></tr></thead><tbody>' + rows + "</tbody></table></div>";
  }
  function commishView() {
    var byTeam = {}, order = [];
    commish.forEach(function (p) { var k = p.team || "Free Agent"; if (!byTeam[k]) { byTeam[k] = []; order.push(k); } byTeam[k].push(p); });
    order.sort(function (a, b) { return (a === "Free Agent") - (b === "Free Agent") || a.localeCompare(b); });
    var f = function (v) { return v == null ? "–" : Number(v).toFixed(2); };
    return '<div class="teams"><section class="team"><h3>Commissioner view <span class="code">view-only</span> <button type="button" class="pill logout" id="mgrout">Sign out</button></h3>' +
      '<p class="muted small pad">Every player\'s 🪪 report, on every page, now shows all agents, growth rates, Valley and Peak. Only you can see this. Edits and approvals stay on the sheet.</p>' +
      '<div class="scroll"><table class="reqs commish"><thead><tr><th class="rowh">Player</th><th>Team</th><th>Nation</th><th>Lv</th><th>Valley</th><th>Peak</th></tr></thead><tbody>' +
      order.map(function (k) { return byTeam[k].map(function (p) {
        var id = (B.byName && B.byName(k)) ? B.byName(k).id : "", mk = id ? B.mark(id) : "";
        return '<tr><th class="rowh">' + C.pname(p.n) + "</th><td>" + (mk ? mk + " " : "") + esc(k) + "</td><td>" + esc(p.nat || "") + "</td><td>" + esc(p.lvl || "") + "</td><td>" + f(p.valley) + "</td><td>" + f(p.peak) + "</td></tr>";
      }).join(""); }).join("") + "</tbody></table></div>" + roundTable() + rollTable() + "</section></div>";
  }

  function render() {
    if (!url) { box.innerHTML = '<p class="muted">Manager sign-in isn\'t switched on yet.</p>'; return; }
    box.innerHTML = team ? view() : commish ? commishView() : login();
    var f = document.getElementById("mgrform");
    if (f) f.addEventListener("submit", function (e) {
      e.preventDefault();
      var c = document.getElementById("mgrcode").value.trim(), rem = document.getElementById("mgrrem").checked;
      if (!c) return;
      open(c, rem);
    });
    Array.prototype.forEach.call(box.querySelectorAll("button[data-rolls]"), function (b) {
      b.addEventListener("click", function () { rollPick = b.getAttribute("data-rolls"); render(); var h = document.getElementById("rolls"); if (h) h.scrollIntoView({ behavior: "smooth" }); });
    });
    var out = document.getElementById("mgrout");
    if (out) out.addEventListener("click", forget);
    Array.prototype.forEach.call(box.querySelectorAll("button[data-open]"), function (b) {
      b.addEventListener("click", function () { openPack(Number(b.getAttribute("data-open"))); });
    });
    Array.prototype.forEach.call(box.querySelectorAll("button[data-sign]"), function (b) {
      b.addEventListener("click", function () { sign(team.freeAgents[Number(b.getAttribute("data-sign"))].n); });
    });
    Array.prototype.forEach.call(box.querySelectorAll("button[data-kind]"), function (b) {
      b.addEventListener("click", function () {
        var i = Number(b.getAttribute("data-i")), it = team.items[i], q = box.querySelector('input.qty[data-i="' + i + '"]'), note = document.getElementById("mgrnote");
        ask(b.getAttribute("data-kind"), it.item, q ? Number(q.value) || 1 : 1, note ? note.value : "");
      });
    });
  }

  function open(c, remember) {
    busy = true; msg = ""; render();
    call({ action: "team", code: c }).then(function (r) {
      busy = false;
      if (r.ok && r.commish) { code = c; team = null; rolls = r.rolls || []; commish = r.players || []; C.scout(commish); keep(KEY, c, remember); loadResults(); }
      else if (r.ok) { code = c; team = r.team; scoutAll(); keep(KEY, c, remember); keep(KEY_T, team.id, remember); }
      else { msg = r.error || "That code didn't work."; team = null; }
      render();
    });
  }

  function ask(kind, item, qty, note) {
    busy = true; msg = ""; render();
    call({ action: "request", code: code, kind: kind, item: item, qty: qty, note: note }).then(function (r) {
      busy = false;
      if (r.ok) { team = r.team; scoutAll(); msg = (kind === "buy" ? "Buy" : "Use") + " request sent: it waits for the commissioner's approval."; }
      else msg = r.error || "The request didn't go through.";
      render();
    });
  }

  function scoutAll() { C.scout(team.players.map(function (p) { return { n: p.n, prof: p.prof, growth: p.growth }; }).concat(team.scouted || [])); }

  function openPack(id) {
    busy = true; msg = ""; render();
    call({ action: "open", code: code, pack: id }).then(function (r) {
      busy = false;
      if (r.ok) { team = r.team; scoutAll(); msg = "Pack opened! Your five players are free agents for now (see Scouted players). The site updates within a few minutes."; }
      else msg = r.error || "That didn't go through.";
      render();
    });
  }

  function sign(player) {
    busy = true; msg = ""; render();
    call({ action: "sign", code: code, player: player }).then(function (r) {
      busy = false;
      if (r.ok) { team = r.team; scoutAll(); msg = "Asked to sign " + player + ": it waits for the commissioner's approval."; }
      else msg = r.error || "The request didn't go through.";
      render();
    });
  }

  B.ready.then(function () { return C.playersReady; }).then(function () { return C.getJson("site.json"); }).then(function (s) {
    url = (s && s.managerUrl) || "";
    var c = saved();
    if (url && c) open(c); else render();
  });
})();
