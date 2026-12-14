// Live games: matches as they "happen". data/live.dat holds every map and round with the moment it ends; this page shows a
// round only once its time has come on the viewer's clock. Shows matches live now (veto, maps, round score, agents, the
// round feed), what starts next, and recent results. No player stats (the game has none).
(function () {
  "use strict";
  var C = window.Common, B = window.Brand, esc = C.esc, view = document.getElementById("view");
  var data = { matches: [] }, lastHtml = "", loadedAt = 0;

  function team(side) { var t = B.byId(side.id); return { id: side.id, name: t ? t.name : side.n }; }
  function tl(side) { var t = team(side), mk = B.mark(side.id), code = B.colorblind() ? '<span class="abbr">' + esc(side.id) + "</span> " : ""; return (mk ? mk + " " : "") + code + esc(t.name); }
  function sideName(m, s) { return s === 1 ? team(m.t1).name : team(m.t2).name; }

  // What is known at time t: maps started, finished maps won, the current map and its rounds so far.
  function state(m, t) {
    var w = [0, 0], cur = null;
    m.m.forEach(function (x) {
      if (x.e <= t) w[x.w - 1]++;
      else if (x.s <= t) cur = x;
    });
    return { w: w, cur: cur, veto: t < m.vt, done: m.e <= t };
  }
  function roundsSoFar(x, t) { return x.r.filter(function (r) { return r[0] <= t; }); }
  function score(rs) { var s = [0, 0]; rs.forEach(function (r) { s[r[1] - 1]++; }); return s; }

  function header(m, st) {
    var w1 = st.done && m.w === 1, w2 = st.done && m.w === 2;
    var meta = [m.label || m.comp, m.stage].filter(Boolean).map(esc).join(" · ");
    return '<div class="sb"><div class="sbt' + (w1 ? " won" : "") + '">' + tl(m.t1) + "</div>" +
      '<div class="sbs" aria-label="Maps ' + st.w[0] + " to " + st.w[1] + '"><span>' + st.w[0] + '</span><span class="dash">–</span><span>' + st.w[1] + "</span></div>" +
      '<div class="sbt r' + (w2 ? " won" : "") + '">' + tl(m.t2) + "</div></div>" +
      '<p class="sbmeta">' + (st.done ? '<span class="final">Final</span>' : '<span class="tag-live">Live</span>') + (meta ? " · " + meta : "") +
      " · Best of " + m.bo + " · started " + esc(C.clock(m.s)) + "</p>";
  }
  function veto(m, open) {
    var items = m.veto.map(function (v) {
      var who = v[0] ? esc(team(v[0] === 1 ? m.t1 : m.t2).id) + " " + v[1] : "Decider";
      return '<li class="v-' + v[1] + '"><span>' + who + "</span> <b>" + esc(v[2]) + "</b></li>";
    }).join("");
    return '<details class="veto"' + (open ? " open" : "") + "><summary>Map veto</summary><ol>" + items + "</ol></details>";
  }
  function strip(m, st, t) {
    var need = Math.floor(m.bo / 2) + 1, order = m.veto.filter(function (v) { return v[1] !== "ban"; }), h = '<ol class="maps">';
    order.forEach(function (v, i) {
      var x = m.m[i], who = v[0] ? "Pick: " + esc(team(v[0] === 1 ? m.t1 : m.t2).id) : "Decider", res = "";
      if (x && x.e <= t) res = '<span class="mw">' + esc(team(x.w === 1 ? m.t1 : m.t2).id) + " " + Math.max(x.sc[0], x.sc[1]) + "–" + Math.min(x.sc[0], x.sc[1]) + "</span>";
      else if (x && x.s <= t) res = '<span class="mw live">Now</span>';
      else if (st.done || st.w[0] >= need || st.w[1] >= need) res = '<span class="mw muted">Not needed</span>';
      h += '<li class="mp' + (x && x.s <= t && x.e > t ? " now" : "") + '"><span class="mn">Map ' + (i + 1) + '</span><span class="mm">' + esc(v[2]) + '</span><span class="mk">' + who + "</span>" + res + "</li>";
    });
    return h + "</ol>";
  }
  function current(m, x, t) {
    var rs = roundsSoFar(x, t), sc = score(rs), n = rs.length + 1;
    var last = x.r[rs.length] || x.r[x.r.length - 1], atk = last ? last[2] : 1;
    var col = [m.t1, m.t2].map(function (s, i) { var b = B.byId(s.id), c = b && /^#[0-9a-f]{6}$/i.test(b.primary || "") ? b.primary : ""; return c && !B.colorblind() ? ' style="background:' + c + '"' : ""; });
    var dots = rs.map(function (r, i) { return '<span class="dot s' + r[1] + (i === 11 ? " half" : "") + '"' + col[r[1] - 1] + ' title="Round ' + (i + 1) + ": " + esc(sideName(m, r[1])) + '">' + (B.colorblind() ? (r[1] === 1 ? "1" : "2") : "") + "</span>"; }).join("");
    var lines = [x.l1, x.l2].map(function (l, s) {
      var side = s === 0 ? m.t1 : m.t2, comp = s === 0 ? x.c1 : x.c2;
      return '<div class="line"><h4>' + tl(side) + ' <span class="muted">· ' + esc(comp) + (atk === s + 1 ? " · ⚔️ Attack" : " · 🛡️ Defence") + "</span></h4><ul>" +
        l.map(function (p) { return "<li><span class=\"ag\">" + esc(p[1]) + "</span> " + esc(p[0]) + "</li>"; }).join("") + "</ul></div>";
    }).join("");
    return '<div class="cur"><p class="curmap">Map ' + x.n + ": <b>" + esc(x.map) + "</b>" + (rs.length < x.r.length ? " · Round " + n + (n > 24 ? " (overtime)" : "") : "") + "</p>" +
      '<div class="rs"><span class="s1">' + sc[0] + '</span><span class="dash">–</span><span class="s2">' + sc[1] + "</span></div>" +
      '<div class="dots" aria-label="Rounds so far">' + dots + "</div><div class=\"lines\">" + lines + "</div></div>";
  }
  function feed(m, t) {
    var ev = [];
    if (m.s <= t) ev.push([m.s, "Map veto: " + m.veto.map(function (v) { return v[0] ? team(v[0] === 1 ? m.t1 : m.t2).id + " " + v[1] + " " + v[2] : v[2] + " is the decider"; }).join(", ") + "."]);
    var w = [0, 0];
    m.m.forEach(function (x) {
      if (x.s > t) return;
      ev.push([x.s, "Map " + x.n + ": " + x.map + ". " + team(x.r[0][2] === 1 ? m.t1 : m.t2).name + " start on attack."]);
      var s = [0, 0];
      x.r.forEach(function (r, i) {
        if (r[0] > t) return;
        s[r[1] - 1]++;
        var txt = "Round " + (i + 1) + ": " + sideName(m, r[1]) + " win" + (r[2] === r[1] ? " on attack" : " on defence") + ". " + s[0] + "–" + s[1] + ".";
        if (i === 11) txt += " Halftime: sides swap.";
        if (i === 23 && s[0] === 12 && s[1] === 12) txt = "Round 24: " + sideName(m, r[1]) + " win. 12–12: overtime!";
        ev.push([r[0], txt]);
      });
      if (x.e <= t) { w[x.w - 1]++; ev.push([x.e + 1, sideName(m, x.w) + " take " + x.map + " " + Math.max(x.sc[0], x.sc[1]) + "–" + Math.min(x.sc[0], x.sc[1]) + ". Maps: " + w[0] + "–" + w[1] + "."]); }
    });
    if (m.e <= t) ev.push([m.e + 2, "🏆 " + sideName(m, m.w) + " win the match " + Math.max(m.wins[0], m.wins[1]) + "–" + Math.min(m.wins[0], m.wins[1]) + "."]);
    ev.sort(function (a, b) { return b[0] - a[0]; });
    return '<ol class="feed">' + ev.slice(0, 60).map(function (e) { return "<li><time>" + esc(C.clock(e[0])) + "</time> " + esc(e[1]) + "</li>"; }).join("") + "</ol>";
  }
  function card(m, t) {
    var st = state(m, t), fol = B.followed && B.followed(), f = fol && (fol === m.t1.id || fol === m.t2.id);
    return '<article class="match' + (f ? " followed-card" : "") + '">' + header(m, st) +
      (st.veto ? veto(m, true) : strip(m, st, t)) + (st.cur ? current(m, st.cur, t) : "") +
      (!st.veto ? veto(m, false) : "") + feed(m, t) + "</article>";
  }
  function small(m, t) {
    var done = m.e <= t, sc = done ? " <b>" + m.wins[0] + "–" + m.wins[1] + "</b> " : " vs ";
    return '<li><span class="when">' + esc(C.clock(m.s)) + "</span> " + tl(m.t1) + sc + tl(m.t2) + (m.label ? ' <span class="muted">· ' + esc(m.label) + "</span>" : "") + "</li>";
  }
  function render() {
    var t = C.now(), ms = data.matches || [];
    var liveNow = ms.filter(function (m) { return m.s <= t && m.e > t; });
    var next = ms.filter(function (m) { return m.s > t; }).slice(0, 6);
    var recent = ms.filter(function (m) { return m.e <= t; }).slice(-8).reverse();
    var h = "<h2>Live now</h2>" + (liveNow.length ? liveNow.map(function (m) { return card(m, t); }).join("") : '<p class="muted">No match is being played right now.</p>');
    h += "<h2>Up next</h2>" + (next.length ? '<ul class="list">' + next.map(function (m) { return small(m, t); }).join("") + "</ul>" : '<p class="muted">Nothing scheduled in the next day.</p>');
    h += "<h2>Recent results</h2>" + (recent.length ? '<ul class="list">' + recent.map(function (m) { return small(m, t); }).join("") + "</ul>" : '<p class="muted">None yet.</p>');
    if (h !== lastHtml) {
      var open = Array.prototype.map.call(view.querySelectorAll("details.veto"), function (d) { return d.open; });
      view.innerHTML = h; lastHtml = h;
      Array.prototype.forEach.call(view.querySelectorAll("details.veto"), function (d, i) { if (open[i] !== undefined) d.open = open[i]; });
    }
  }
  function load() { return C.live().then(function (d) { data = d; loadedAt = Date.now(); lastHtml = ""; }); }
  B.ready.then(load).then(function () {
    render();
    setInterval(function () { if (Date.now() - loadedAt > 5 * 60 * 1000) load().then(render); else render(); }, 1000);
    window.addEventListener("prefs", function () { lastHtml = ""; render(); });
  });
})();
