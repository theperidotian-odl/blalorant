// Stats from finished matches: team records (matches, maps, rounds), maps (how often played, attack vs defence round wins)
// and agent picks. Official matches only, unless "Include exhibitions" is on (the last few hours of exhibitions from the live
// data). No player stats: the game decides rounds only.
(function () {
  "use strict";
  var C = window.Common, B = window.Brand, esc = C.esc, view = document.getElementById("view");
  var withExh = false;
  function tl(id) { var t = B.byId(id), mk = B.mark(id); return (mk ? mk + " " : "") + esc(t ? t.name : id); }
  function pct(a, b) { return b ? Math.round((100 * a) / b) + "%" : "–"; }
  function table(head, rows) {
    return '<div class="wrap"><table class="st"><thead><tr>' + head.map(function (h) { return "<th>" + h + "</th>"; }).join("") + "</tr></thead><tbody>" +
      rows.map(function (r) { return "<tr>" + r.map(function (c) { return "<td>" + c + "</td>"; }).join("") + "</tr>"; }).join("") + "</tbody></table></div>";
  }
  function render(ms) {
    var T = {}, M = {}, A = {};
    function tm(id) { return T[id] || (T[id] = { mw: 0, ml: 0, pw: 0, pl: 0, rw: 0, rl: 0 }); }
    ms.forEach(function (m) {
      var a = tm(m.t1.id), b = tm(m.t2.id);
      if (m.w === 1) { a.mw++; b.ml++; } else { b.mw++; a.ml++; }
      m.m.forEach(function (x) {
        if (x.w === 1) { a.pw++; b.pl++; } else { b.pw++; a.pl++; }
        a.rw += x.sc[0]; a.rl += x.sc[1]; b.rw += x.sc[1]; b.rl += x.sc[0];
        var mp = M[x.map] || (M[x.map] = { n: 0, atk: 0, rounds: 0, ot: 0 });
        mp.n++; if (x.sc[0] + x.sc[1] > 24) mp.ot++;
        (x.r || []).forEach(function (r) { mp.rounds++; if (r[1] === r[2]) mp.atk++; });
        x.l1.concat(x.l2).forEach(function (p) { A[p[1]] = (A[p[1]] || 0) + 1; });
      });
    });
    var teams = Object.keys(T).sort(function (x, y) { var a = T[x], b = T[y]; return (b.mw - a.mw) || ((b.pw - b.pl) - (a.pw - a.pl)) || ((b.rw - b.rl) - (a.rw - a.rl)); });
    var h = '<h2>Stats</h2><p class="muted">From ' + ms.length + " finished match" + (ms.length === 1 ? "" : "es") + '. There are no player stats: the sim decides rounds, not kills.</p>' +
      '<label class="exh"><input type="checkbox" id="exh"' + (withExh ? " checked" : "") + "> Include recent exhibitions</label>";
    if (!ms.length) { view.innerHTML = h + '<p class="muted">No finished matches yet.</p>'; bind(); return; }
    h += "<h3>Teams</h3>" + table(["Team", "Matches", "Maps", "Map diff", "Rounds", "Round diff"], teams.map(function (id) {
      var t = T[id]; return [tl(id), t.mw + "–" + t.ml, t.pw + "–" + t.pl, (t.pw - t.pl > 0 ? "+" : "") + (t.pw - t.pl), t.rw + "–" + t.rl, (t.rw - t.rl > 0 ? "+" : "") + (t.rw - t.rl)];
    }));
    h += "<h3>Maps</h3>" + table(["Map", "Played", "Rounds won by attackers", "Went to overtime"], Object.keys(M).sort().map(function (k) {
      var x = M[k]; return [esc(k), x.n, x.rounds ? pct(x.atk, x.rounds) : '<span class="muted">–</span>', x.ot];
    }));
    var maps = 2 * ms.reduce(function (s, m) { return s + m.m.length; }, 0); // two line-ups per map
    h += "<h3>Agents</h3>" + table(["Agent", "Times played", "Pick rate (share of line-ups)"], Object.keys(A).sort(function (a, b) { return A[b] - A[a]; }).map(function (k) { return [esc(k), A[k], pct(A[k], maps)]; }));
    view.innerHTML = h; bind();
  }
  function bind() { var c = document.getElementById("exh"); if (c) c.onchange = function () { withExh = c.checked; load(); }; }
  function load() { return C.finished(withExh).then(render); }
  B.ready.then(load);
})();
