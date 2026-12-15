// Team rosters. For each team: (1) its comps, one row per map, one column per player, showing the agent each player
// plays there (as the engine picks it: the team's best comp and player-to-agent fit) with their proficiency on it; and
// (2) every player's proficiency (Current Stat) on each meta agent, most-used agent in the 21 comps first.
// Off-meta agents are not published (managers will see those on their own team page).
(function () {
  "use strict";
  var C = window.Common, B = window.Brand, esc = C.esc, box = document.getElementById("rosters");
  function compTable(t) {
    var maps = t.comps || [];
    if (!maps.length) return '<p class="muted pad">' + (t.players.length ? "This team needs five players for its comps." : "No players yet.") + "</p>";
    var head = '<tr><th class="rowh">Map</th><th class="msc" title="Sum of the five players\' proficiency on their agents for that map">Map score</th>' + t.players.map(function (p) { return '<th class="pc">' + C.pname(p.n) + "</th>"; }).join("") + "</tr>";
    var rows = maps.map(function (c) {
      // Map score: the five players' proficiency summed; "?" if any of it is hidden (players you haven't scouted).
      var sum = 0, known = c.picks.length > 0;
      c.picks.forEach(function (x) { var v = C.prof(x[0], x[1], x[2]); if (v == null) known = false; else sum += Number(v); });
      return '<tr><th class="rowh">' + esc(c.map) + '<span class="comp">' + esc(c.comp) + '</span></th><td class="msc">' + (known ? sum : '<span class="muted" title="Scout every player to see it">?</span>') + "</td>" + t.players.map(function (p) {
        var pick = c.picks.filter(function (x) { return x[0] === p.n; })[0];
        return pick ? '<td class="ag" style="' + C.agentStyle(pick[1]) + '">' + esc(pick[1]) + (C.prof(pick[0], pick[1], pick[2]) != null ? '<span class="pv" title="Proficiency">' + esc(C.prof(pick[0], pick[1], pick[2])) + "</span>" : "") + "</td>" : '<td class="ag bench">bench</td>';
      }).join("") + "</tr>";
    }).join("");
    return '<h4>Comps by map</h4><div class="scroll"><table class="comps"><thead>' + head + "</thead><tbody>" + rows + "</tbody></table></div>";
  }
  function profTable(t, meta) {
    // Only players you have scouted (🪪) show their proficiency.
    var seen = t.players.filter(function (p) { return C.scouted(p.n); });
    if (!meta.length || !t.players.length) return "";
    if (!seen.length) return '<h4>Proficiency on meta agents</h4><p class="muted pad">Shown only for players you have scouted 🪪.</p>';
    var head = '<tr><th class="rowh">Player</th><th>Nation</th><th>Lv</th><th>XP</th><th>Item</th>' + meta.map(function (m) {
      return '<th class="agh" style="' + C.agentStyle(m[0]) + '" title="In ' + m[1] + ' of the comps">' + esc(m[0]) + '<span class="cnt">' + m[1] + "</span></th>";
    }).join("") + "</tr>";
    var rows = seen.map(function (p) {
      var cd = C.card(p.n) || {};
      return '<tr><th class="rowh">' + C.pname(p.n) + "</th><td>" + esc(p.nat) + "</td><td>" + esc(p.lvl || "") + "</td><td>" + esc(cd.xp != null ? cd.xp : "") + "</td><td>" + (cd.item ? esc(cd.item) : '<span class="muted">–</span>') + "</td>" +
        meta.map(function (m) { var v = C.prof(p.n, m[0]); return v == null ? "<td>–</td>" : '<td class="num" style="' + C.profStyleFor(p.n, m[0], v) + '">' + esc(v) + C.profMarkFor(p.n, m[0], v) + "</td>"; }).join("") + "</tr>";
    }).join("");
    return '<h4>Proficiency on meta agents <span class="muted">(players you have scouted 🪪 only; most-used agents first; the small number is how many comps use the agent)</span></h4>' +
      '<div class="scroll"><table class="prof"><thead>' + head + "</thead><tbody>" + rows + "</tbody></table></div>";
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
  function render(r) {
    var teams = (r && r.teams) || [], meta = (r && r.meta) || [], fol = B.followed && B.followed();
    if (!teams.length) { box.innerHTML = '<p class="muted">No rosters yet.</p>'; return; }
    var mine = ""; try { mine = sessionStorage.getItem("blalorant.mgrteam") || localStorage.getItem("blalorant.mgrteam") || ""; } catch (e) {}
    // The browser's team goes first: the followed team, else the team a manager is logged in as on My Team.
    var top = fol || mine;
    teams.sort(function (a, b) { if ((a.id === top) !== (b.id === top)) return a.id === top ? -1 : 1; var x = B.byId(a.id), y = B.byId(b.id); return (x ? x.name : a.id).localeCompare(y ? y.name : b.id); });
    box.innerHTML = '<div class="teams">' + teams.map(function (t) {
      var bt = B.byId(t.id), mk = B.mark(t.id);
      return '<section class="team' + (fol === t.id ? " followed-card" : "") + '"><h3 style="' + B.cardStyle(t.id) + '">' + (mk ? mk + " " : "") + esc(bt ? bt.name : t.id) +
        ' <span class="code">' + esc(t.id) + "</span>" + '<span class="mgr">Manager: ' + esc((bt && bt.manager) || "NPC") + "</span>" + "</h3>" + compTable(t) + profTable(t, meta) + "</section>";
    }).join("") + faTable(r.freeAgents) + "</div>";
  }
  B.ready.then(function () { return C.playersReady; }).then(function () { return C.getJson("rosters.json"); }).then(function (r) { render(r); window.addEventListener("prefs", function () { render(r); }); });
})();
