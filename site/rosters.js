// Team rosters. For each team: (1) its comps, one row per map, one column per player, showing the agent each player
// plays there (as the engine picks it: the team's best comp and player-to-agent fit).
// No proficiency on this page (Peridot 12/15): it lives in the 🪪 player report and on My Team.
(function () {
  "use strict";
  var C = window.Common, B = window.Brand, esc = C.esc, box = document.getElementById("rosters");
  function compTable(t) {
    var maps = t.comps || [];
    if (!maps.length) return '<p class="muted pad">' + (t.players.length ? "This team needs five players for its comps." : "No players yet.") + "</p>";
    var head = '<tr><th class="rowh">Map</th>' + t.players.map(function (p) { return '<th class="pc">' + C.pname(p.n) + "</th>"; }).join("") + "</tr>";
    var rows = maps.map(function (c) {
      return '<tr><th class="rowh">' + esc(c.map) + '<span class="comp">' + esc(c.comp) + "</span></th>" + t.players.map(function (p) {
        var pick = c.picks.filter(function (x) { return x[0] === p.n; })[0];
        return pick ? '<td class="ag" style="' + C.agentStyle(pick[1]) + '">' + esc(pick[1]) + "</td>" : '<td class="ag bench">bench</td>';
      }).join("") + "</tr>";
    }).join("");
    return '<h4>Comps by map</h4><div class="scroll"><table class="comps"><thead>' + head + "</thead><tbody>" + rows + "</tbody></table></div>";
  }
  // Team traits (Peridot 12/24): tags on the players' items. Filled = active; the numbers are the players each tier needs.
  function traitRow(t) {
    if (!t.traits || !t.traits.length) return "";
    return '<h4>Team traits</h4><ul class="traits">' + t.traits.map(function (x) {
      var next = x.tiers[x.tier], say = x.c + (x.c === 1 ? " player" : " players") + (x.tier ? ", tier " + x.tier + " active" : ", not active") + (next ? ", next tier at " + next : "");
      return '<li class="trait' + (x.tier ? " on" : "") + '" title="' + esc(x.n + ": " + say) + '"><b>' + esc(x.n) + "</b> " + esc(x.c) +
        (x.tiers.length ? '<span class="tiers" aria-hidden="true">' + x.tiers.map(function (n) { return n <= x.c ? "<b>" + esc(n) + "</b>" : esc(n); }).join(" / ") + "</span>" : "") +
        '<span class="sr">: ' + esc(say) + "</span></li>";
    }).join("") + "</ul>";
  }
  function playerTable(t) {
    // Public facts only (level, XP, nation, item); proficiency is not shown on Rosters.
    if (!t.players.length) return "";
    var ct = C.contractsOn();
    var rows = t.players.map(function (p) {
      var cd = C.card(p.n) || {};
      return '<tr><th class="rowh">' + C.pname(p.n) + "</th><td>" + esc(p.nat) + "</td><td>" + esc(p.lvl || "") + "</td><td>" + esc(cd.xp != null ? cd.xp : "") + "</td><td>" + (cd.item ? esc(cd.item) + (cd.tags && cd.tags.length ? '<span class="itags">' + esc(cd.tags.join(", ")) + "</span>" : "") : '<span class="muted">–</span>') + "</td>" + (ct ? "<td>" + C.contract(cd.ct) + "</td>" : "") + "</tr>";
    }).join("");
    return '<h4>Players</h4><div class="scroll"><table class="prof"><thead><tr><th class="rowh">Player</th><th>Nation</th><th>Lv</th><th>XP</th><th>Item</th>' + (ct ? "<th>Contract</th>" : "") + "</tr></thead><tbody>" + rows + "</tbody></table></div>";
  }
  function faTable(fa) {
    if (!fa || !fa.length) return "";
    var rows = fa.map(function (p) {
      var cd = C.card(p.n) || {};
      return '<tr><th class="rowh">' + C.pname(p.n) + "</th><td>" + esc(p.nat) + "</td><td>" + esc(p.lvl || "") + "</td><td>" + esc(cd.xp != null ? cd.xp : "") + "</td></tr>";
    }).join("");
    return '<section class="team fa"><h3>Free agents <span class="code">' + fa.length + '</span></h3><p class="muted pad">Pulled from packs and on no team yet. A manager with an open spot can ask to sign one.</p>' +
      '<div class="scroll"><table class="prof"><thead><tr><th class="rowh">Player</th><th>Nation</th><th>Lv</th><th>XP</th></tr></thead><tbody>' + rows + "</tbody></table></div></section>";
  }
  // "Hide NPC teams" toggle (Peridot 12/21): off by default, remembered in this browser. A team is NPC when its Manager
  // (Teams tab column H) is blank or "NPC".
  var NKEY = "blalorant.hidenpc";
  function hideNpc() { try { return localStorage.getItem(NKEY) === "1"; } catch (e) { return false; } }
  function isNpc(id) { var b = B.byId(id), m = b && b.manager ? String(b.manager).trim() : ""; return !m || /^npc$/i.test(m); }
  var last = null;
  box.addEventListener("change", function (e) { if (e.target.id === "hidenpc") { try { localStorage.setItem(NKEY, e.target.checked ? "1" : "0"); } catch (x) {} render(last); } });
  // Clubs / National switch (Peridot 12/25). The view is in the address (rosters.html?view=national).
  var view = /[?&]view=national\b/.test(location.search) ? "national" : "clubs";
  box.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest(".views button"); if (!b) return;
    view = b.getAttribute("data-v"); try { history.replaceState(null, "", view === "national" ? "?view=national" : location.pathname); } catch (x) {}
    render(last); var on = box.querySelector(".views .on"); if (on) on.focus();
  });
  function switcher(r) {
    if (!r || !r.nations || !r.nations.length) return "";
    return '<div class="views" role="tablist" aria-label="Clubs or national teams">' + [["clubs", "Clubs"], ["national", "National teams"]].map(function (x) {
      return '<button type="button" role="tab" class="pill' + (view === x[0] ? " on" : "") + '" aria-selected="' + (view === x[0]) + '" data-v="' + x[0] + '">' + x[1] + "</button>"; }).join("") + "</div>";
  }
  // Everyone who can play for a nation, with their club; the five who play first.
  function poolTable(t) {
    var five = t.players.map(function (p) { return p.n; }), names = five.concat((t.pool || []).filter(function (n) { return five.indexOf(n) < 0; }));
    if (!names.length) return "";
    var known = five.length >= 5; // an automatic five is never shown (Peridot 12/26)
    return '<h4>Players</h4><div class="scroll"><table class="prof"><thead><tr><th class="rowh">Player</th><th>Club</th><th>Lv</th>' + (known ? "<th>In the five</th>" : "") + '</tr></thead><tbody>' + names.map(function (n) {
      var c = C.card(n) || {}, mk = c.t ? B.mark(c.t) : "";
      return '<tr><th class="rowh">' + C.pname(n) + "</th><td>" + (c.t ? (mk ? mk + " " : "") + C.teamName(c.t) : '<span class="muted">Free agent</span>') + "</td><td>" + esc(c.lvl || "") + "</td>" + (known ? "<td>" + (five.indexOf(n) >= 0 ? "✓" : '<span class="muted">–</span>') + "</td>" : "") + "</tr>";
    }).join("") + "</tbody></table></div>";
  }
  function nations(r) {
    var mine = ""; try { mine = sessionStorage.getItem("blalorant.mgrnation") || localStorage.getItem("blalorant.mgrnation") || ""; } catch (e) {}
    var nm = function (id) { var b = B.byId(id); return b ? b.name : id; };
    var list = r.nations.slice().sort(function (a, b) { return (b.id === mine) - (a.id === mine) || nm(a.id).localeCompare(nm(b.id)); });
    return '<p class="muted natnote">A player keeps their club and also belongs to the national team of their nationality. Each nation plays with five.</p><div class="teams">' + list.map(function (t) {
      var bt = B.byId(t.id) || {}, mk = B.mark(t.id), n = (t.pool || []).length;
      return '<section class="team"><h3 style="' + B.cardStyle(t.id) + '">' + (mk ? mk + " " : "") + esc(nm(t.id)) + ' <span class="code">' + esc(t.id) + '</span><span class="mgr">Manager: ' + esc(bt.manager || "NPC") + "</span></h3>" + C.trophyRow(t.id) +
        (n >= 5 && !t.players.length ? '<p class="muted pad">' + (bt.manager && !/^npc$/i.test(bt.manager) ? "The manager hasn't picked the five yet." : "NPC nation: its five show in its matches.") + "</p>" : n >= 5 ? traitRow(t) + compTable(t) : '<p class="muted pad">' + (n ? "This nation has " + n + (n === 1 ? " player" : " players") + " and needs five to play." : "No players yet.") + "</p>") + poolTable(t) + "</section>";
    }).join("") + "</div>";
  }
  function render(r) {
    last = r;
    var sw = switcher(r);
    if (sw && view === "national") { box.innerHTML = sw + nations(r); return; }
    var hn = hideNpc(), all = (r && r.teams) || [], teams = hn ? all.filter(function (t) { return !isNpc(t.id); }) : all.slice(), hidden = all.length - teams.length;
    var tog = '<label class="npc-tog"><input type="checkbox" id="hidenpc"' + (hn ? " checked" : "") + "> Hide NPC teams" + (hn && hidden ? ' <span class="muted">(' + hidden + " hidden)</span>" : "") + "</label>";
    var meta = (r && r.meta) || [], fol = B.followed && B.followed();
    if (!teams.length) { box.innerHTML = sw + tog + '<p class="muted">' + (all.length ? "Every team is an NPC team." : "No rosters yet.") + "</p>"; return; }
    var mine = ""; try { mine = sessionStorage.getItem("blalorant.mgrteam") || localStorage.getItem("blalorant.mgrteam") || ""; } catch (e) {}
    // The browser's team goes first: the followed team, else the team a manager is logged in as on My Team.
    var top = fol || mine;
    teams.sort(function (a, b) { if ((a.id === top) !== (b.id === top)) return a.id === top ? -1 : 1; var x = B.byId(a.id), y = B.byId(b.id); return (x ? x.name : a.id).localeCompare(y ? y.name : b.id); });
    box.innerHTML = sw + tog + '<div class="teams">' + teams.map(function (t) {
      var bt = B.byId(t.id), mk = B.mark(t.id);
      return '<section class="team' + (fol === t.id ? " followed-card" : "") + '"><h3 style="' + B.cardStyle(t.id) + '">' + (mk ? mk + " " : "") + esc(bt ? bt.name : t.id) +
        ' <span class="code">' + esc(t.id) + "</span>" + '<span class="mgr">Manager: ' + esc((bt && bt.manager) || "NPC") + "</span>" + "</h3>" + C.trophyRow(t.id) + traitRow(t) + compTable(t) + playerTable(t) + "</section>";
    }).join("") + faTable(r.freeAgents) + "</div>";
  }
  B.ready.then(function () { return C.playersReady; }).then(function () { return C.getJson("rosters.json"); }).then(function (r) { render(r); window.addEventListener("prefs", function () { render(r); }); });
})();
