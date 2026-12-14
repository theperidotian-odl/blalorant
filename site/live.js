// Live games, laid out like the "Live" tab of the ODL Blalorant sheet: a header block (date, competition, first to N,
// start, veto), big flags with the map score, a player table with each player's map rating, and one block per map with
// a round grid (1-12 | 13-24, then overtime). data/live.dat holds every map and round with the moment it ends; this page
// shows a round only once its time has come on the viewer's clock, and a map's ratings once the map is over.
(function () {
  "use strict";
  var C = window.Common, B = window.Brand, esc = C.esc, view = document.getElementById("view");
  var data = { matches: [] }, lastHtml = "", loadedAt = 0, openRes = {};

  function team(side) { var t = B.byId(side.id); return { id: side.id, name: t ? t.name : side.n }; }
  function flag(side, cls) { return B.mark(side.id, cls) || ""; }
  function rs(x, t) { return x.r.filter(function (r) { return r[0] <= t; }); }
  function score(r) { var s = [0, 0]; r.forEach(function (q) { s[q[1] - 1]++; }); return s; }
  function state(m, t) {
    var w = [0, 0], cur = null;
    m.m.forEach(function (x) { if (x.e <= t) w[x.w - 1]++; else if (x.s <= t) cur = x; });
    return { w: w, cur: cur, done: m.e <= t };
  }
  function day(ms) { return new Date(ms).toLocaleDateString(undefined, { weekday: "short", month: "numeric", day: "numeric" }); }

  // Heat colour for a rating, from red (lowest in the match) through orange and yellow to green (highest), as the sheet does.
  var HEAT = [[255, 102, 153], [255, 184, 71], [255, 254, 1], [115, 255, 140], [82, 255, 173]];
  function heat(v, lo, hi) {
    var f = hi > lo ? (v - lo) / (hi - lo) : .5, p = f * (HEAT.length - 1), i = Math.min(HEAT.length - 2, Math.floor(p)), k = p - i;
    var c = HEAT[i].map(function (a, j) { return Math.round(a + (HEAT[i + 1][j] - a) * k); });
    return "rgb(" + c.join(",") + ")";
  }

  function header(m, st, t) {
    var need = Math.floor(m.bo / 2) + 1, w1 = st.done && m.w === 1, w2 = st.done && m.w === 2;
    var vt = m.veto.map(function (v) { return v[0] ? team(v[0] === 1 ? m.t1 : m.t2).name + " " + v[1] + " " + v[2] : v[2] + " remains"; }).join(", ");
    var live = !st.done ? '<span class="tag-live">LIVE</span> ' : '<span class="final">FINAL</span> ';
    return '<div class="lv-head">' +
      '<div class="lv-meta"><span>' + esc(day(m.s)) + "</span><span>🏟 " + esc(m.comp || m.label || "Exhibition") + "</span>" + (m.stage ? "<span>" + esc(m.stage) + "</span>" : "") + "</div>" +
      '<div class="lv-meta"><span>' + live + "First to " + need + "</span><span>Start " + esc(C.clock(m.s)) + "</span>" + (m.label && m.label !== m.comp ? "<span>" + esc(m.label) + "</span>" : "") + "</div>" +
      '<p class="lv-veto">' + (t < m.vt ? "Map veto in progress…" : esc(vt)) + "</p>" +
      '<div class="lv-teams">' +
        '<div class="lv-team"><div class="lv-flag">' + flag(m.t1, "big") + '</div><div class="lv-name">' + esc(team(m.t1).name) + "</div></div>" +
        '<div class="lv-score"><span class="' + (w1 ? "win" : "") + '">' + st.w[0] + '</span> : <span class="' + (w2 ? "win" : "") + '">' + st.w[1] + "</span></div>" +
        '<div class="lv-team"><div class="lv-flag">' + flag(m.t2, "big") + '</div><div class="lv-name">' + esc(team(m.t2).name) + "</div></div>" +
      "</div></div>";
  }

  // One table per team: a row per player, a column per map. A cell shows the agent, and the rating once the map is over.
  function players(m, t) {
    var played = m.m.filter(function (x) { return x.s <= t; });
    if (!played.length) return "";
    var all = []; played.forEach(function (x) { if (x.e <= t) all = all.concat(x.p1 || [], x.p2 || []); });
    var lo = Math.min.apply(null, all), hi = Math.max.apply(null, all);
    function table(side, s) {
      var names = [];
      played.forEach(function (x) { (s ? x.l2 : x.l1).forEach(function (p) { if (names.indexOf(p[0]) < 0) names.push(p[0]); }); });
      var h = '<table class="lv-pl"><thead><tr><th colspan="2">' + flag(side) + " " + esc(team(side).name) + "</th>" +
        played.map(function (x) { return "<th>" + esc(x.map) + "</th>"; }).join("") + "</tr></thead><tbody>";
      names.forEach(function (n) {
        h += '<tr><td class="lv-pf">' + flag(side) + '</td><td class="lv-pn">' + esc(n) + "</td>";
        played.forEach(function (x) {
          var l = s ? x.l2 : x.l1, ps = (s ? x.p2 : x.p1) || [], i = -1;
          l.forEach(function (p, j) { if (p[0] === n) i = j; });
          if (i < 0) { h += "<td></td>"; return; }
          var done = x.e <= t && ps[i] !== undefined;
          h += '<td class="lv-r"' + (done ? ' style="background:' + heat(ps[i], lo, hi) + '"' : "") + ' title="' + esc(l[i][1]) + '">' +
            (done ? "<b>" + ps[i].toFixed(1) + "</b>" : "<b>–</b>") + '<span class="lv-ag">' + esc(l[i][1]) + "</span></td>";
        });
        h += "</tr>";
      });
      return h + "</tbody></table>";
    }
    return '<div class="lv-players">' + table(m.t1, 0) + table(m.t2, 1) + "</div>";
  }

  function mapBlock(m, x, i, t, need, st) {
    var veto = m.veto.filter(function (v) { return v[1] !== "ban"; })[i];
    var name = x ? x.map : veto ? veto[2] : "", r = x && x.s <= t ? rs(x, t) : [], sc = score(r), over = x && x.e <= t;
    var skipped = !x || (x.s > t && (st.done || st.w[0] >= need || st.w[1] >= need));
    var ad = [[0, 0], [0, 0]];
    r.forEach(function (q) { ad[q[1] - 1][q[2] === q[1] ? 0 : 1]++; });
    var who = veto ? (veto[0] ? team(veto[0] === 1 ? m.t1 : m.t2).name + " pick" : "Decider") : "";
    var now = x && x.s <= t && !over, side = now ? (x.r[r.length] || x.r[x.r.length - 1])[2] : 0;
    function sideBlock(s) {
      var won = over && x.w === s + 1, sd = s ? m.t2 : m.t1;
      var parts = ['<span class="lv-ms' + (won ? " win" : "") + '">' + sc[s] + "</span>",
        '<span class="lv-mt">' + esc(team(sd).name) + (now ? (side === s + 1 ? " <i>⚔️ attacking</i>" : " <i>🛡️ defending</i>") : "") + "</span>",
        '<span class="lv-ad"><span class="atk">⚔️ ' + ad[s][0] + '</span> / <span class="def">' + ad[s][1] + " 🛡️</span></span>"];
      return '<div class="lv-side' + (s ? " r" : "") + '">' + (s ? parts.reverse() : parts).join("") + "</div>";
    }
    var shown = Math.max(24, over ? x.r.length : r.length);
    var cols = "", row1 = "", row2 = "";
    for (var k = 0; k < shown; k++) {
      var q = r[k], gap = k === 12 || (k >= 24 && k % 2 === 0) ? " gap" : "", tip = q ? ' title="Round ' + (k + 1) + " · " + esc(C.clock(q[0])) + '"' : "";
      cols += '<th class="' + gap + '">' + (k + 1) + "</th>";
      row1 += '<td class="' + gap + (q && q[1] === 1 ? " w1" : "") + '"' + tip + ">" + (q && q[1] === 1 ? (q[2] === 1 ? "A" : "D") : "") + "</td>";
      row2 += '<td class="' + gap + (q && q[1] === 2 ? " w2" : "") + '"' + tip + ">" + (q && q[1] === 2 ? (q[2] === 2 ? "A" : "D") : "") + "</td>";
    }
    return '<section class="lv-map' + (now ? " now" : "") + (skipped ? " skip" : "") + '">' +
      '<div class="lv-maphead">' + sideBlock(0) + '<div class="lv-mapname"><span class="lv-mn">Map ' + (i + 1) + (who ? " · " + esc(who) : "") + "</span>" + esc(name) +
        (now ? '<span class="lv-rd">Round ' + (r.length + 1) + (r.length >= 24 ? " (OT)" : "") + "</span>" : skipped ? '<span class="lv-rd">Not needed</span>' : "") + "</div>" + sideBlock(1) + "</div>" +
      (skipped ? "" : '<div class="lv-grid"><table><thead><tr><th class="lv-tc"></th>' + cols + "</tr></thead><tbody>" +
        '<tr><th class="lv-tc">' + flag(m.t1) + " " + esc(m.t1.id) + "</th>" + row1 + "</tr>" +
        '<tr><th class="lv-tc">' + flag(m.t2) + " " + esc(m.t2.id) + "</th>" + row2 + "</tr></tbody></table></div>") +
      "</section>";
  }

  function card(m, t) {
    var st = state(m, t), need = Math.floor(m.bo / 2) + 1, fol = B.followed && B.followed(), f = fol && (fol === m.t1.id || fol === m.t2.id);
    var n = m.veto.filter(function (v) { return v[1] !== "ban"; }).length, maps = "";
    for (var i = 0; i < n; i++) maps += mapBlock(m, m.m[i], i, t, need, st);
    return '<article class="lv-card' + (f ? " followed-card" : "") + (B.colorblind() ? " cb" : "") + '">' + header(m, st, t) + (t >= m.vt ? players(m, t) + maps : "") + "</article>";
  }
  function small(m, t) {
    var done = m.e <= t, sc = done ? " <b>" + m.wins[0] + " : " + m.wins[1] + "</b> " : " vs ";
    return '<span class="when">' + esc(C.clock(m.s)) + "</span> " + flag(m.t1) + " " + esc(team(m.t1).name) + sc + flag(m.t2) + " " + esc(team(m.t2).name) + (m.label ? ' <span class="muted">· ' + esc(m.label) + "</span>" : "");
  }
  function render() {
    var t = C.now(), ms = data.matches || [];
    var liveNow = ms.filter(function (m) { return m.s <= t && m.e > t; });
    var next = ms.filter(function (m) { return m.s > t; }).slice(0, 6);
    var recent = ms.filter(function (m) { return m.e <= t; }).slice(-8).reverse();
    var h = "<h2>Live now</h2>" + (liveNow.length ? '<div class="lv-wrap">' + liveNow.map(function (m) { return card(m, t); }).join("") + "</div>" : '<p class="muted">No match is being played right now.</p>');
    h += "<h2>Up next</h2>" + (next.length ? '<ul class="list">' + next.map(function (m) { return "<li>" + small(m, t) + "</li>"; }).join("") + "</ul>" : '<p class="muted">Nothing scheduled in the next day.</p>');
    h += "<h2>Recent results</h2>" + (recent.length ? '<ul class="list">' + recent.map(function (m) {
      return '<li><details class="lv-res" data-k="' + esc(m.k) + '"' + (openRes[m.k] ? " open" : "") + "><summary>" + small(m, t) + '</summary><div class="lv-wrap">' + card(m, t) + "</div></details></li>";
    }).join("") + "</ul>" : '<p class="muted">None yet.</p>');
    if (h !== lastHtml) { view.innerHTML = h; lastHtml = h; }
  }
  view.addEventListener("toggle", function (e) { var d = e.target; if (d.classList && d.classList.contains("lv-res")) { openRes[d.getAttribute("data-k")] = d.open; lastHtml = ""; } }, true);
  function load() { return C.live().then(function (d) { data = d; loadedAt = Date.now(); lastHtml = ""; }); }
  B.ready.then(load).then(function () {
    render();
    setInterval(function () { if (Date.now() - loadedAt > 5 * 60 * 1000) load().then(render); else render(); }, 1000);
    window.addEventListener("prefs", function () { lastHtml = ""; render(); });
  });
})();
