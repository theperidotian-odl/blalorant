// Stats from finished matches: team records (matches, maps, rounds), maps (how often played, attack vs defence round wins)
// and agent picks. Official matches only, unless "Include exhibitions" is on (the last few hours of exhibitions from the live
// data). Player ratings: each player's average map rating (the rolled strength shown in the box on Live once a map ends),
// by agent and by map. Ratings are public; proficiency is not.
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
    var T = {}, M = {}, A = {}, P = {};
    function rate(n, team, agent, map, v) {
      if (v === null || v === undefined || !isFinite(v)) return;
      var p = P[n] || (P[n] = { team: team, s: 0, c: 0, ag: {}, mp: {} });
      p.s += v; p.c++; p.team = team;
      var a = p.ag[agent] || (p.ag[agent] = [0, 0]); a[0] += v; a[1]++;
      var m = p.mp[map] || (p.mp[map] = [0, 0]); m[0] += v; m[1]++;
    }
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
        x.l1.forEach(function (p, i) { rate(p[0], m.t1.id, p[1], x.map, (x.p1 || [])[i]); });
        x.l2.forEach(function (p, i) { rate(p[0], m.t2.id, p[1], x.map, (x.p2 || [])[i]); });
      });
    });
    var teams = Object.keys(T).sort(function (x, y) { var a = T[x], b = T[y]; return (b.mw - a.mw) || ((b.pw - b.pl) - (a.pw - a.pl)) || ((b.rw - b.rl) - (a.rw - a.rl)); });
    var h = '<h2>Stats</h2><p class="muted">From ' + ms.length + " finished match" + (ms.length === 1 ? "" : "es") + '. Player ratings average each player\'s map rating (the box next to the agent on Live).</p>' +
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
    h += ratings(P, Object.keys(M).sort(), Object.keys(A).sort(function (a, b) { return A[b] - A[a]; }));
    view.innerHTML = h; bind();
  }
  // Two tables, one row per player (by team, then name): average rating on each agent, and on each map. The small number
  // is how many maps it averages. Overall average and maps played first.
  function ratings(P, maps, agents) {
    var names = Object.keys(P); if (!names.length) return "";
    names.sort(function (a, b) { var x = B.byId(P[a].team), y = B.byId(P[b].team); return (x ? x.name : P[a].team).localeCompare(y ? y.name : P[b].team) || a.localeCompare(b); });
    var all = []; names.forEach(function (n) { all.push(P[n].s / P[n].c); });
    var lo = Math.min.apply(null, all), hi = Math.max.apply(null, all);
    function cell(x) {
      if (!x) return '<td class="rt none">–</td>';
      var v = x[0] / x[1], f = hi > lo ? Math.max(0, Math.min(1, (v - lo) / (hi - lo))) : .5;
      return '<td class="rt" style="background:hsl(' + Math.round(f * 120) + ',65%,' + (90 - f * 20) + '%);color:#111">' + v.toFixed(1) + '<span class="cnt">' + x[1] + "</span></td>";
    }
    function grid(title, cols, key, colStyle) {
      var head = '<tr><th class="rowh">Player</th><th>Team</th><th>Maps</th><th>Avg</th>' + cols.map(function (c) { return '<th class="rth"' + (colStyle ? ' style="' + colStyle(c) + '"' : "") + ">" + esc(c) + "</th>"; }).join("") + "</tr>";
      var rows = names.map(function (n) {
        var p = P[n];
        return '<tr><th class="rowh">' + C.pname(n) + "</th><td>" + tl(p.team) + "</td><td>" + p.c + "</td>" + cell([p.s, p.c]) + cols.map(function (c) { return cell(p[key][c]); }).join("") + "</tr>";
      }).join("");
      return "<h4>" + title + '</h4><div class="wrap"><table class="st ratings"><thead>' + head + "</thead><tbody>" + rows + "</tbody></table></div>";
    }
    return "<h3>Player ratings</h3>" + '<p class="muted small">Average map rating; the small number is how many maps it is from.</p>' +
      grid("By agent", agents, "ag", C.agentStyle) + grid("By map", maps, "mp");
  }
  function bind() { var c = document.getElementById("exh"); if (c) c.onchange = function () { withExh = c.checked; load(); }; }
  function load() { return C.finished(withExh).then(render); }
  B.ready.then(function () { return C.playersReady; }).then(load);
})();
