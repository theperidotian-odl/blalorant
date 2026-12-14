// Team rosters: each team's players (nationality, level) and the comp the team plays on each map right now: which agent
// each player is on, map by map, as the engine picks it (the team's best comp and player-to-agent fit). Each cell is coloured by agent and shows the player's proficiency (Current Stat) on it.
(function () {
  "use strict";
  var C = window.Common, B = window.Brand, esc = C.esc, box = document.getElementById("rosters");
  function teamTable(t) {
    var maps = t.comps || [];
    var head = "<tr><th>Player</th><th>Nation</th><th>Lv</th>" + maps.map(function (c) { return '<th class="map">' + esc(c.map) + '<span class="comp">' + esc(c.comp) + "</span></th>"; }).join("") + "</tr>";
    var rows = t.players.map(function (p) {
      return '<tr><td class="pn">' + esc(p.n) + "</td><td>" + esc(p.nat) + "</td><td>" + esc(p.lvl || "") + "</td>" + maps.map(function (c) {
        var pick = c.picks.filter(function (x) { return x[0] === p.n; })[0];
        return pick ? '<td class="ag" style="' + C.agentStyle(pick[1]) + '">' + esc(pick[1]) + (pick[2] != null ? ' <span class="pv" title="Proficiency">' + esc(pick[2]) + "</span>" : "") + "</td>" : '<td class="ag bench" title="Not in the line-up on ' + esc(c.map) + '">bench</td>';
      }).join("") + "</tr>";
    }).join("");
    return '<div class="scroll"><table><thead>' + head + "</thead><tbody>" + rows + "</tbody></table></div>";
  }
  function render(r) {
    var teams = (r && r.teams) || [], fol = B.followed && B.followed();
    if (!teams.length) { box.innerHTML = '<p class="muted">No rosters yet.</p>'; return; }
    teams.sort(function (a, b) { var x = B.byId(a.id), y = B.byId(b.id); return (x ? x.name : a.id).localeCompare(y ? y.name : b.id); });
    box.innerHTML = '' +
      '<div class="teams">' + teams.map(function (t) {
        var bt = B.byId(t.id), mk = B.mark(t.id);
        return '<section class="team' + (fol === t.id ? " followed-card" : "") + '"><h3 style="' + B.cardStyle(t.id) + '">' + (mk ? mk + " " : "") + esc(bt ? bt.name : t.id) +
          ' <span class="code">' + esc(t.id) + "</span></h3>" + teamTable(t) + "</section>";
      }).join("") + "</div>";
  }
  B.ready.then(function () { return C.getJson("rosters.json"); }).then(function (r) { render(r); window.addEventListener("prefs", function () { render(r); }); });
})();
