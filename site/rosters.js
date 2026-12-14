// Team rosters: each team's players with nationality, level and their three best agents (names only, never numbers).
(function () {
  "use strict";
  var C = window.Common, B = window.Brand, esc = C.esc, box = document.getElementById("rosters");
  function render(r) {
    var teams = (r && r.teams) || [], fol = B.followed && B.followed();
    if (!teams.length) { box.innerHTML = '<p class="muted">No rosters yet.</p>'; return; }
    teams.sort(function (a, b) { var x = B.byId(a.id), y = B.byId(b.id); return (x ? x.name : a.id).localeCompare(y ? y.name : b.id); });
    box.innerHTML = '<div class="teams">' + teams.map(function (t) {
      var bt = B.byId(t.id), mk = B.mark(t.id);
      return '<section class="team' + (fol === t.id ? " followed-card" : "") + '"><h3 style="' + B.cardStyle(t.id) + '">' + (mk ? mk + " " : "") + esc(bt ? bt.name : t.id) +
        ' <span class="code">' + esc(t.id) + "</span></h3><table><thead><tr><th>Player</th><th>Nation</th><th>Lv</th><th>Best agents</th></tr></thead><tbody>" +
        t.players.map(function (p) { return "<tr><td>" + esc(p.n) + "</td><td>" + esc(p.nat) + "</td><td>" + esc(p.lvl || "") + "</td><td>" + esc(p.best.join(", ")) + "</td></tr>"; }).join("") +
        "</tbody></table></section>";
    }).join("") + "</div>";
  }
  B.ready.then(function () { return C.getJson("rosters.json"); }).then(function (r) { render(r); window.addEventListener("prefs", function () { render(r); }); });
})();
