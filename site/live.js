// Live games, laid out like the "Live" tab of the ODL Blalorant sheet: a header block (date, competition, first to N,
// start, veto), big flags with the map score, a player table with each player's map rating, and one block per map with
// a round grid (1-12 | 13-24, then overtime). data/live.dat holds every map and round with the moment it ends; this page
// shows a round only once its time has come on the viewer's clock, and a map's ratings once the map is over.
(function () {
  "use strict";
  var C = window.Common, B = window.Brand, esc = C.esc, view = document.getElementById("view");
  var FOCUS_OK = document.body.classList.contains("livepage");
  var data = { matches: [] }, lastHtml = "", loadedAt = 0, openRes = {}, prevRounds = {}, flashUntil = {};

  function team(side) { var t = B.byId(side.id); return { id: side.id, name: t ? t.name : side.n }; }
  function flag(side, cls) { return B.mark(side.id, cls) || ""; }
  function rs(x, t) { return x.r.filter(function (r) { return r[0] <= t; }); }
  function score(r) { var s = [0, 0]; r.forEach(function (q) { s[q[1] - 1]++; }); return s; }
  function state(m, t) {
    var w = [0, 0], cur = null;
    m.m.forEach(function (x) { if (x.e <= t) w[x.w - 1]++; else if (x.s <= t) cur = x; });
    return { w: w, cur: cur, done: m.e <= t };
  }
  function tname(side) { return C.teamName(side.id, side.n); }

  // Heat colour for a rating, from red (lowest in the match) through orange and yellow to green (highest), as the sheet does.
  var HEAT = [[255, 102, 153], [255, 184, 71], [255, 254, 1], [115, 255, 140], [82, 255, 173]];
  function heat(v, lo, hi) {
    var f = hi > lo ? (v - lo) / (hi - lo) : .5, p = f * (HEAT.length - 1), i = Math.min(HEAT.length - 2, Math.floor(p)), k = p - i;
    var c = HEAT[i].map(function (a, j) { return Math.round(a + (HEAT[i + 1][j] - a) * k); });
    return "rgb(" + c.join(",") + ")";
  }

  // Match header, like a VLR match page: competition and stage top left, date and start top right, then team, flag, map
  // score (LIVE / FINAL above, best-of below), flag, team, and the veto line underneath.
  function header(m, st, t) {
    var w1 = st.done && m.w === 1, w2 = st.done && m.w === 2;
    var vt = m.veto.map(function (v) { return v[0] ? esc(v[0] === 1 ? m.t1.id : m.t2.id) + " " + v[1] + " " + esc(v[2]) : esc(v[2]) + " remains"; }).join("; ");
    var vs = esc(team(m.t1).name) + " vs " + esc(team(m.t2).name);
    function tside(side, r) {
      var n = '<span class="vh-tn">' + tname(side) + "</span>", f = '<span class="vh-flag">' + flag(side, "big") + "</span>";
      return '<div class="vh-team' + (r ? " r" : "") + '">' + (r ? f + n : n + f) + "</div>";
    }
    var btns = '<div class="vh-btns"><button type="button" class="fv-btn" data-box="' + esc(m.k) + '" title="Box score" aria-label="Box score: ' + vs + '">📊</button>' +
      (FOCUS_OK ? '<button type="button" class="fv-btn" data-focus="' + esc(m.k) + '" title="Focus view: this match full screen" aria-label="Focus view: ' + vs + '">⛶</button>' : "") + "</div>";
    return '<div class="lv-head vh">' +
      '<div class="vh-top"><div><div class="vh-comp">🏟 ' + esc(m.comp || m.label || "Exhibition") + "</div>" + (m.stage ? '<div class="vh-stage">' + esc(m.stage) + "</div>" : "") + "</div>" +
        '<div class="vh-when"><div>' + esc(C.when(m.s)) + (m.label && m.label !== m.comp ? "<div><i>" + esc(m.label) + "</i></div>" : "") + "</div>" + btns + "</div></div>" +
      '<div class="vh-mid">' + tside(m.t1, 0) +
        '<div class="vh-score"><div class="vh-state' + (st.done ? "" : " live") + '">' + (st.done ? "FINAL" : "LIVE") + '</div><div class="vh-num"><span class="' + (w1 ? "win" : w2 ? "lose" : "") + '">' + st.w[0] + '</span><span class="vh-colon">–</span><span class="' + (w2 ? "win" : w1 ? "lose" : "") + '">' + st.w[1] + '</span></div><div class="vh-bo">BO' + m.bo + "</div></div>" +
        tside(m.t2, 1) + "</div>" +
      '<p class="vh-veto">' + (t < m.vt ? "Map veto in progress…" : vt) + "</p></div>";
  }


  // One table per team: a row per player, a column per map. A cell shows the agent, and the rating once the map is over.
  function players(m, t) {
    // Every picked map and the decider, in veto order, with both line-ups (filled in before the map is played).
    var cols = (m.lu && m.lu.length ? m.lu : m.m.map(function (x) { return [x.map, x.c1, x.c2, x.l1, x.l2]; })).map(function (c) {
      return { map: c[0], l: [c[3], c[4]], x: m.m.filter(function (x) { return x.map === c[0]; })[0] };
    });
    if (!cols.length) return "";
    var ss = state(m, t), need = Math.floor(m.bo / 2) + 1, decided = ss.done || ss.w[0] >= need || ss.w[1] >= need;
    var lo = 0.5, hi = 1.5;
    function table(side, s) {
      var names = [];
      cols.forEach(function (c) { c.l[s].forEach(function (p) { if (names.indexOf(p[0]) < 0) names.push(p[0]); }); });
      var h = '<div class="lv-plwrap hscroll"><table class="lv-pl"><thead><tr><th colspan="2">' + flag(side) + " " + tname(side) + "</th>" +
        cols.map(function (c) { var st = !c.x && decided ? " (not played)" : ""; return '<th class="' + (c.x && c.x.s <= t && c.x.e > t ? "now" : "") + '">' + esc(c.map) + (st ? '<span class="lv-np">' + st + "</span>" : "") + "</th>"; }).join("") + "</tr></thead><tbody>";
      names.forEach(function (n) {
        h += '<tr><td class="lv-pf">' + flag(side) + '</td><td class="lv-pn">' + C.pname(n) + "</td>";
        cols.forEach(function (c) {
          var l = c.l[s], i = -1;
          l.forEach(function (p, j) { if (p[0] === n) i = j; });
          if (i < 0) { h += '<td class="lv-bench">bench</td>'; return; }
          var ps = c.x ? rrOf(c.x, s) : [], done = c.x && c.x.e <= t && ps[i] !== undefined;
                    h += '<td class="lv-r" style="' + C.agentStyle(l[i][1]) + '"><span class="lv-cw"><span class="lv-ag">'  + esc(l[i][1]) + (C.prof(l[i][0], l[i][1], l[i][2]) != null ? ' <span class="lv-pv" title="Proficiency">' + esc(C.prof(l[i][0], l[i][1], l[i][2])) + "</span>" : "") + "</span>" +
            // The rating box shows only once the map has started: earlier, it would give away how many maps are played.
            (c.x && c.x.s <= t ? '<span class="lv-rt"' + (done ? ' style="background:' + heat(Math.max(lo, Math.min(hi, ps[i])), lo, hi) + '"' : "") + ' title="R rating: the team\'s rounds and the player\'s part in them (1.00 = average)">' + (done ? ps[i].toFixed(2) : "–") + "</span>" : "") + "</span></td>";
        });
        h += "</tr>";
      });
      return h + "</tbody></table></div>";
    }
    return '<div class="lv-players">' + table(m.t1, 0) + table(m.t2, 1) + "</div>";
  }

  // Round timer (Peridot 12/23): a thin line that runs around the map being played (the whole card in focus view) and
  // closes the loop when the next round lands. The markup only names the round's start and end, so it stays the same all
  // round and never forces a redraw; startTimers sets the line moving from the right spot after each redraw.
  function roundTimer(x, n, rx) {
    return '<svg class="rt" aria-hidden="true" data-s="' + (n ? x.r[n - 1][0] : x.s) + '" data-e="' + x.r[n][0] + '"><rect class="rt-track" width="100%" height="100%" rx="' + rx + '"/><rect class="rt-line" width="100%" height="100%" rx="' + rx + '" pathLength="1"/></svg>';
  }
  function startTimers(root) {
    Array.prototype.forEach.call(root.querySelectorAll(".rt"), function (e) {
      var s = +e.getAttribute("data-s"), line = e.querySelector(".rt-line");
      line.style.animationDuration = (+e.getAttribute("data-e") - s) + "ms";
      line.style.animationDelay = (s - C.now()) + "ms";
    });
  }

  // One block per map, like a VLR round row: big map scores with each team's attack / defence rounds, then a row of
  // squares per team (1-12, a side swap, 13-24, then overtime). A won round is coloured by the side it was won on.
  function mapBlock(m, x, i, t, need, st) {
    var veto = m.veto.filter(function (v) { return v[1] !== "ban"; })[i];
    var name = x ? x.map : veto ? veto[2] : "", r = x && x.s <= t ? rs(x, t) : [], sc = score(r), over = x && x.e <= t;
    // "Not needed" only once the series is decided, never earlier (an unplayed map must not give the result away).
    var skipped = (st.done || st.w[0] >= need || st.w[1] >= need) && (!x || x.s > t);
    var ad = [[0, 0], [0, 0]];
    r.forEach(function (q) { ad[q[1] - 1][q[2] === q[1] ? 0 : 1]++; });
    var who = veto ? (veto[0] ? tname(veto[0] === 1 ? m.t1 : m.t2) + " pick" : "Decider") : "";
    var now = x && x.s <= t && !over, side = now ? (x.r[r.length] || x.r[x.r.length - 1])[2] : 0;
    // A new round keeps its flash class for the whole animation (three flashes), so redraws in between don't cut it short.
    var key = m.k + "|" + i, prev = prevRounds[key];
    if (prev !== undefined && r.length > prev) flashUntil[key] = Date.now() + 2300;
    var flash = Date.now() < (flashUntil[key] || 0);
    prevRounds[key] = r.length;
    function sideBlock(s) {
      var won = over && x.w === s + 1, sd = s ? m.t2 : m.t1;
      var info = '<div class="vr-ti"><div class="vr-tn">' + tname(sd) + (now ? '<span class="vr-on">' + (side === s + 1 ? "attacking" : "defending") + "</span>" : "") + "</div>" +
        '<div class="vr-ad"><span class="atk">' + ad[s][0] + '</span> / <span class="def">' + ad[s][1] + "</span></div></div>";
      // A round just won: the total flashes briefly in the colour of the side it was won on (red attack, teal defence).
      var last = r[r.length - 1], fl = flash && last && last[1] === s + 1 ? (last[2] === last[1] ? " flash-atk" : " flash-def") : "";
      var big = '<div class="vr-sc' + (won ? " win" : "") + fl + '">' + sc[s] + "</div>";
      return '<div class="vr-side' + (s ? " r" : "") + '">' + (s ? info + big : big + info) + "</div>";
    }
    var shown = Math.max(24, over ? x.r.length : r.length);
    function row(s) {
      var h = "";
      for (var k = 0; k < shown; k++) {
        var q = r[k], cls = "vr-c";
        if (k === 12 || (k >= 24 && k % 2 === 0)) h += '<span class="vr-sw"' + (s === null ? ' aria-hidden="true">⇄' : ">") + "</span>";
        if (s === null) { h += '<span class="vr-n">' + (k + 1) + "</span>"; continue; }
        var won = q && q[1] === s, tip = q ? ' title="Round ' + (k + 1) + ": " + esc(team(q[1] === 1 ? m.t1 : m.t2).name) + (q[2] === q[1] ? " win on attack" : " win on defense") + " · " + esc(C.clock(q[0])) + '"' : "";
        if (won) cls += q[2] === q[1] ? " atk" : " def";
        h += '<span class="' + cls + '"' + tip + ">" + (won ? "✕" : "") + "</span>";
      }
      return h;
    }
    return '<section class="lv-map vr' + (now ? " now" : "") + (skipped ? " skip" : "") + '">' + (now ? roundTimer(x, r.length, 6) : "") +
      '<div class="vr-head">' + sideBlock(0) + '<div class="vr-map">' + esc(name) + '<span class="vr-sub">Map ' + (i + 1) + (who ? " · " + who : "") +
        (now ? " · Round " + (r.length + 1) + (r.length >= 24 ? " (OT)" : "") : skipped ? " · Not needed" : "") + "</span></div>" + sideBlock(1) + "</div>" +
      ('<div class="vr-grid"><div class="vr-row nums"><span class="vr-lab"></span>' + row(null) + "</div>" +
        '<div class="vr-row"><span class="vr-lab">' + flag(m.t1) + " " + esc(m.t1.id) + "</span>" + row(1) + "</div>" +
        '<div class="vr-row"><span class="vr-lab">' + flag(m.t2) + " " + esc(m.t2.id) + "</span>" + row(2) + "</div></div>") +
      "</section>";
  }

  // The card is tinted with the higher seed's colour (m.hi, set by the build: the bracket seed, else the higher Elo; Team 1
  // when a file has none) for the whole match, and both
  // teams' emoji sit faintly behind the panels in an askew grey checkerboard (the Blaseball site's pattern: a square lattice
  // tilted about 18 degrees, steps (3,1) and (-1,3) x 25px, so it repeats seamlessly on a 250px tile).
  var U = 25, P = 10 * U, CELLS = [], tileCache = {};
  for (var ci = -4; ci <= 4; ci++) for (var cj = -4; cj <= 4; cj++) {
    var px = ((3 * ci - cj) * U % P + P) % P, py = ((ci + 3 * cj) * U % P + P) % P;
    if (!CELLS.some(function (c) { return c[0] === px && c[1] === py; })) CELLS.push([px, py, ((ci + cj) % 2 + 2) % 2]);
  }
  function glyph(e, x, y, r, z) { return '<text x="' + x + '" y="' + y + '" font-size="' + z + '" transform="rotate(' + r + " " + x + " " + y + ')">' + e + "</text>"; }
  // A team with a logo (commissioner 2026-12-13) draws its logo in the pattern instead of its emoji: defined once, then reused.
  function logoMark(id, x, y, r) { return '<use href="#' + id + '" transform="rotate(' + r + " " + x + " " + y + ") translate(" + (x - 18) + " " + (y - 18) + ')"/>'; }
  function tileOf(e1, e2, op, l1, l2) {
    var body = "", defs = "";
    if (l1) defs += '<image id="a" width="36" height="36" href="' + l1 + '"/>';
    if (l2) defs += '<image id="b" width="36" height="36" href="' + l2 + '"/>';
    CELLS.forEach(function (c) {
      var one = c[2] ? (e1 || l1 ? 1 : 2) : (e2 || l2 ? 2 : 1), e = one === 1 ? e1 : e2, l = one === 1 ? l1 : l2;
      for (var dx = -P; dx <= P; dx += P) for (var dy = -P; dy <= P; dy += P) {
        var x = c[0] + dx + U / 2, y = c[1] + dy + U / 2, r = c[2] ? -18 : 14;
        body += l ? logoMark(one === 1 ? "a" : "b", x, y, r) : e ? glyph(e, x, y, r, 44) : "";
      }
    });
    return "url(&quot;data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="' + P + '" height="' + P + '"><defs>' + defs + '</defs><filter id="g"><feColorMatrix type="saturate" values="0"/></filter>' +
      '<g filter="url(#g)" opacity="' + op + '" text-anchor="middle" dominant-baseline="central">' + body + "</g></svg>").replace(/'/g, "%27") + "&quot;)";
  }
  function tintStyle(m) {
    var key = m.t1.id + "|" + m.t2.id + "|" + (m.hi || 1);
    if (tileCache[key] !== undefined) return tileCache[key];
    var home = B.byId(m.t1.id), away = B.byId(m.t2.id), eh = home && home.emoji, ea = away && away.emoji, st = "";
    var top = m.hi === 2 ? away : home;
    if (top) {
      // A team with no colour in the Command Center yet takes the page's accent colour.
      st = "--tint:" + (top.primary ? esc(top.primary) : "var(--accent)");
      var lh = B.logoData ? B.logoData(m.t1.id) : "", la = B.logoData ? B.logoData(m.t2.id) : "";
      if (eh || ea || lh || la) st += ";--tile-l:" + tileOf(eh, ea, 0.2, lh, la) + ";--tile-d:" + tileOf(eh, ea, 0.08, lh, la);
    }
    return (tileCache[key] = st);
  }

  function card(m, t) {
    known[m.k] = m;
    var st = state(m, t), need = Math.floor(m.bo / 2) + 1, fol = B.followed && B.followed(), f = fol && (fol === m.t1.id || fol === m.t2.id);
    var n = m.veto.filter(function (v) { return v[1] !== "ban"; }).length, maps = "";
    for (var i = 0; i < n; i++) maps += mapBlock(m, m.m[i], i, t, need, st);
    var tint = tintStyle(m);
    var mv = st.done ? mvpOf(m) : null;
    var mvp = mv ? '<p class="lv-mvp">⭐ <b>MVP:</b> ' + flag(m.w === 1 ? m.t1 : m.t2) + " " + C.pname(mv.name) + ' <span class="muted">(' + esc(mv.agents.join(", ")) + ")</span> · <b>" + mv.r.toFixed(2) + "</b> R</p>" : "";
    return '<article class="lv-card game' + (tint ? " tinted" : "") + (f ? " followed-card" : "") + (B.colorblind() ? " cb" : "") + '"' + (tint ? ' style="' + tint + '"' : "") + ">" + header(m, st, t) + mvp + (t >= m.vt ? players(m, t) + maps : "") + "</article>";
  }
  function small(m, t) {
    var done = m.e <= t, sc = done ? " <b>" + m.wins[0] + "–" + m.wins[1] + "</b> " : " vs ";
    return '<span class="when">' + esc(C.when(m.s)) + "</span> " + flag(m.t1) + " " + tname(m.t1) + sc + flag(m.t2) + " " + tname(m.t2) + (m.label ? ' <span class="muted">· ' + esc(m.label) + "</span>" : "");
  }
  function render() {
    var t = C.now(), ms = data.matches || [];
    // A finished match stays up top (as FINAL) until the end of the hour it finished in.
    var HOUR = 3600000;
    function shown(m) { return m.s <= t && (m.e > t || Math.floor(m.e / HOUR + 1) * HOUR > t); }
    var liveNow = ms.filter(shown);
    var next = ms.filter(function (m) { return m.s > t; }).slice(0, 6);
    var recent = ms.filter(function (m) { return m.e <= t && !shown(m); }).slice(-8).reverse();
    if (!liveNow.length && recent.length && openRes[recent[0].k] === undefined) openRes[recent[0].k] = true;
    focusRender(t); boxRender(t);
    var h = '<div class="lv-top"><h2>Live now</h2></div>' + (liveNow.length ? '<div class="lv-list">' + liveNow.map(function (m) { return card(m, t); }).join("") + "</div>" : '<p class="muted">No match is being played right now.</p>');
    h += "<h2>Up next</h2>" + (next.length ? '<ul class="list">' + next.map(function (m) { return "<li>" + small(m, t) + "</li>"; }).join("") + "</ul>" : '<p class="muted">Nothing scheduled in the next day.</p>');
    h += "<h2>Recent results</h2>" + (recent.length ? '<ul class="list">' + recent.map(function (m) {
      return '<li><details class="lv-res" data-k="' + esc(m.k) + '"' + (openRes[m.k] ? " open" : "") + "><summary>" + small(m, t) + '</summary><div class="lv-list">' + card(m, t) + "</div></details></li>";
    }).join("") + "</ul>" : '<p class="muted">None yet.</p>');
    if (h !== lastHtml) {
      // Keep each sideways-scrolled table where the reader left it when a new round redraws the page.
      var sx = Array.prototype.map.call(view.querySelectorAll(".hscroll, .vr-grid"), function (e) { return e.scrollLeft; });
      view.innerHTML = h; lastHtml = h;
      startTimers(view);
      Array.prototype.forEach.call(view.querySelectorAll(".hscroll, .vr-grid"), function (e, i) { if (sx[i]) e.scrollLeft = sx[i]; });
    }
  }
  // ---- Focus view (Peridot 12/20): one match, full screen, everything on one screen with no scrolling, portrait too.
  // Opened from the ⛶ button at the top right of each match; stays on the match after it ends. Shows: the series score,
  // every map's score, the map being played (or the last one) with its round strip, and both line-ups on that map with
  // each player's R rating once the map is over.
  var focusDlg = null, focusHtml = "", focusK = "";
  function lineups(m) { return (m.lu && m.lu.length ? m.lu : m.m.map(function (x) { return [x.map, x.c1, x.c2, x.l1, x.l2]; })); }
  function tcol(side, fb) { var b = B.byId(side.id); return b && b.primary ? b.primary : fb; }
  function teamColours(m) {
    var c1 = tcol(m.t1, "#e05b5b"), c2 = tcol(m.t2, "#2fae95");
    // Two teams with nearly the same main colour: the second team uses its other colour (or teal) so the rounds read apart.
    if (near(c1, c2)) { var b2 = B.byId(m.t2.id); c2 = b2 && b2.secondary && !near(c1, b2.secondary) ? b2.secondary : near(c1, "#2fae95") ? "#e05b5b" : "#2fae95"; }
    return [c1, c2];
  }
  // MVP (Peridot 12/21, as in the Discord post): on the winning team, the best average R rating over the maps played;
  // a tie goes to the better single map, then the name.
  function mvpOf(m) {
    var by = {};
    m.m.forEach(function (x) {
      var r = rrOf(x, m.w - 1), l = m.w === 1 ? x.l1 : x.l2;
      (l || []).forEach(function (p, i) {
        var v = r[i]; if (typeof v !== "number" || !isFinite(v)) return;
        var e = by[p[0]] || (by[p[0]] = { name: p[0], sum: 0, n: 0, best: 0, agents: [] });
        e.sum += v; e.n++; e.best = Math.max(e.best, v); if (e.agents.indexOf(p[1]) < 0) e.agents.push(p[1]);
      });
    });
    var list = Object.keys(by).map(function (k) { var e = by[k]; e.r = Math.round(e.sum / e.n * 100) / 100; e.avg = e.sum / e.n; return e; });
    list.sort(function (a, b) { return b.avg - a.avg || b.best - a.best || (a.name < b.name ? -1 : 1); });
    return list[0] || null;
  }
  function rgb(h) { var m = /^#?([0-9a-f]{6})$/i.exec(String(h || "").trim()); if (!m) return null; var n = parseInt(m[1], 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
  function near(a, b) { var x = rgb(a), y = rgb(b); if (!x || !y) return false; return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) < 90; }
  // R rating (Peridot 12/23): the rounds set the team's average, 0.5 + its share of the rounds played, and each player's
  // map rating against their own team's average splits it; 1.00 = average. src/ratings.ts rRatings is the same sum.
  // It gives the score away, so it is shown only once the map is over.
  function rrOf(x, s) {
    var xs = (s ? x.p2 : x.p1) || [], avg = xs.reduce(function (a, b) { return a + b; }, 0) / (xs.length || 1);
    var rounds = x.sc[0] + x.sc[1], k = 0.5 + (rounds ? x.sc[s] / rounds : 0.5);
    return xs.map(function (v) { return (avg > 0 ? v / avg : 1) * k; });
  }
  function focusStage(m, t) {
    var st = state(m, t), need = Math.floor(m.bo / 2) + 1, lus = lineups(m), picks = m.veto.filter(function (v) { return v[1] !== "ban"; });
    var cc = teamColours(m), c1 = cc[0], c2 = cc[1];
    // The map on show: the one being played, else the last finished, else the first one up.
    var cur = st.cur, ci = -1;
    if (!cur) { var fin = m.m.filter(function (x) { return x.e <= t; }); cur = fin.length ? fin[fin.length - 1] : null; }
    m.m.forEach(function (x, j) { if (x === cur) ci = j; });
    var timer = st.cur ? roundTimer(cur, rs(cur, t).length, 12) : "";
    var curName = cur ? cur.map : (lus[0] ? lus[0][0] : picks[0] ? picks[0][2] : "");
    var w1 = st.done && m.w === 1, w2 = st.done && m.w === 2;
    function tm(side, s) {
      return '<div class="fs-team' + (s ? " r" : "") + ((s ? w2 : w1) ? " won" : "") + '"><span class="fs-flag">' + flag(side, "big") + '</span><span class="fs-tn">' + tname(side) + "</span></div>";
    }
    var head = '<div class="fs-score">' + tm(m.t1, 0) + '<div class="fs-mid"><div class="fs-state' + (st.done ? "" : " live") + '">' + (st.done ? "FINAL" : "LIVE") + '</div><div class="fs-sw"><span>' + st.w[0] + "</span>–<span>" + st.w[1] + '</span></div><div class="fs-bo">Bo' + m.bo + "</div></div>" + tm(m.t2, 1) + "</div>";
    var maps = picks.map(function (v, i) {
      var x = m.m[i], name = x ? x.map : v[2], r = x && x.s <= t ? rs(x, t) : [], sc = score(r), over = x && x.e <= t, now = x && x.s <= t && !over;
      var skipped = (st.done || st.w[0] >= need || st.w[1] >= need) && (!x || x.s > t);
      var txt = now || over ? '<b class="' + (over && x.w === 1 ? "w" : "") + '">' + sc[0] + "</b>–<b class=\"" + (over && x.w === 2 ? "w" : "") + '">' + sc[1] + "</b>" : skipped && st.done ? "not played" : "–";
      return '<li class="' + (now ? "now" : over ? "over" : "next") + (name === curName ? " sel" : "") + '"><span class="fs-mn">' + esc(name) + "</span>" + (now ? ' <i>LIVE</i>' : "") + '<span class="fs-ms">' + txt + "</span></li>";
    }).join("");
    var body;
    if (t < m.vt) body = '<p class="fs-wait">Map veto in progress…</p>';
    else {
      var r = cur ? rs(cur, t) : [], sc = score(r), over = cur && cur.e <= t, now = cur && !over;
      var side = now ? (cur.r[r.length] || cur.r[cur.r.length - 1])[2] : 0;
      var n = Math.max(24, cur ? (over ? cur.r.length : r.length) : 24), cells = "";
      for (var k = 0; k < n; k++) {
        if (k === 12 || (k >= 24 && k % 2 === 0)) cells += '<span class="fs-sw2"></span>';
        var q = r[k], cls = q ? (q[1] === 1 ? "t1" : "t2") + (q[2] === q[1] ? " atk" : " def") : "";
        cells += '<span class="fs-c ' + cls + '"' + (q ? ' title="Round ' + (k + 1) + ": " + esc(team(q[1] === 1 ? m.t1 : m.t2).name) + (q[2] === q[1] ? " (attack)" : " (defense)") + '"' : "") + ">" + (q ? (q[2] === q[1] ? "💣" : "🛡\uFE0F") : "") + "</span>";
      }
      var sub = cur ? (now ? "Round " + (r.length + 1) + (r.length >= 24 ? " · overtime" : "") + " · " + tname(side === 1 ? m.t1 : m.t2) + " attacking" : "Map " + (ci + 1) + " · final") : "Up next";
      var mapBox = '<div class="fs-map"><div class="fs-mscore"><span class="' + (over && cur.w === 1 ? "w" : "") + '">' + sc[0] + '</span><div class="fs-mname">' + esc(curName) + '<small>' + sub + '</small></div><span class="' + (over && cur.w === 2 ? "w" : "") + '">' + sc[1] + "</span></div>" +
        '<div class="fs-rounds" style="--c1:' + esc(c1) + ";--c2:" + esc(c2) + '">' + cells + "</div>" +
        '<p class="fs-key">Each round in the winner\u2019s color: 💣 won on attack · 🛡\uFE0F won on defense</p></div>';
      var lu = lus.filter(function (c) { return c[0] === curName; })[0], rr = over ? [rrOf(cur, 0), rrOf(cur, 1)] : null;
      function pl(s) {
        var sd = s ? m.t2 : m.t1, l = lu ? lu[3 + s] || [] : [];
        return '<div class="fs-side" style="--tc:' + esc(s ? c2 : c1) + '"><div class="fs-sh">' + flag(sd) + " " + esc(team(sd).id) + "</div>" + (l.length ? '<ul>' + l.map(function (p, i) {
          var v = rr && rr[s][i] !== undefined ? rr[s][i] : null;
          return '<li><span class="fs-ag" style="' + C.agentStyle(p[1]) + '">' + esc(p[1]) + '</span><span class="fs-pn">' + C.pname(p[0]) + "</span>" +
            (v !== null ? '<span class="fs-rt" style="background:' + heat(Math.max(0.5, Math.min(1.5, v)), 0.5, 1.5) + '" title="R rating: the team\'s rounds and the player\'s part in them (1.00 = average)">' + v.toFixed(2) + "</span>" : "") + "</li>";
        }).join("") + "</ul>" : '<p class="fs-wait">Line-up after the veto.</p>') + "</div>";
      }
      body = mapBox + '<div class="fs-lineups">' + pl(0) + pl(1) + "</div>";
    }
    var tint = tintStyle(m);
    // The pane sits on the viewer's own background (the site theme, light/dark, and the team-emoji pattern unless they
    // turned it off), tinted with the higher seed's colour as the live cards are; a stripe of both team colours tops it.
    return '<div class="fs-wrap' + (tint ? " tinted" : "") + '"' + (tint ? ' style="' + tint + '"' : "") + '><article class="fs' + (timer ? " timed" : "") + '" style="--c1:' + esc(c1) + ";--c2:" + esc(c2) + '">' + timer + '<div class="fs-bar"><span class="fs-comp">' + esc(m.comp || m.label || "Exhibition") + (m.stage ? " · " + esc(m.stage) : "") + " · " + esc(C.when(m.s)) + '</span><button type="button" class="fs-x" data-close aria-label="Close focus view">✕</button></div>' +
      head + '<ul class="fs-maps">' + maps + "</ul>" + body + "</article></div>";
  }
  function focusRender(t) {
    if (!focusDlg || !focusDlg.open) return;
    var m = (data.matches || []).filter(function (x) { return x.k === focusK; })[0];
    var h = m ? focusStage(m, t) : '<div class="fs-wrap"><article class="fs"><div class="fs-bar"><span></span><button type="button" class="fs-x" data-close aria-label="Close focus view">✕</button></div><p class="fs-wait">This match is no longer on the live page.</p></article></div>';
    if (h !== focusHtml) { focusDlg.innerHTML = h; focusHtml = h; startTimers(focusDlg); }
  }
  function openFocus(k) {
    if (!focusDlg) {
      focusDlg = document.createElement("dialog"); focusDlg.className = "fs-dialog"; focusDlg.setAttribute("aria-label", "Focus view");
      focusDlg.addEventListener("click", function (e) { if (!e.target.closest(".fs") || e.target.closest("[data-close]")) focusDlg.close(); });
      document.body.appendChild(focusDlg);
    }
    focusK = k; focusHtml = ""; focusDlg.showModal(); focusRender(C.now());
  }

  // ---- Box score (design bible, Peridot 12/23): the 📊 button left of ⛶, on Live and on a recap. The maps so far with each
  // team's attack and defense rounds, then every player's R rating per map and on average, best first. A map's ratings
  // appear once it is over, as on the card.
  var known = {}, boxDlg = null, boxHtml = "", boxK = "", boxFrom = null;
  function chip(v) { return '<span class="bx-r" style="background:' + heat(Math.max(0.5, Math.min(1.5, v)), 0.5, 1.5) + '">' + v.toFixed(2) + "</span>"; }
  function boxScore(m, t) {
    var st = state(m, t), maps = m.m.filter(function (x) { return x.s <= t; }), over = maps.filter(function (x) { return x.e <= t; });
    var top = '<div class="pr-head"><h2>📊 Box score</h2><button type="button" class="pr-x" data-close aria-label="Close">✕</button></div>' +
      '<p class="bx-sum">' + flag(m.t1) + " " + tname(m.t1) + " <b>" + st.w[0] + "–" + st.w[1] + "</b> " + flag(m.t2) + " " + tname(m.t2) + ' <span class="muted">· ' + (st.done ? "Final" : "Live") + "</span></p>";
    if (!maps.length) return top + '<p class="muted">No map has started yet.</p>';
    function heads() { return maps.map(function (x) { return "<th>" + esc(x.map) + (x.e > t ? '<small class="bx-live">Live</small>' : "") + "</th>"; }).join(""); }
    var rounds = '<h3>Rounds won</h3><div class="hscroll"><table class="bx"><thead><tr><th class="l">Team</th>' + heads() + "</tr></thead><tbody>" + [0, 1].map(function (s) {
      var sd = s ? m.t2 : m.t1;
      return '<tr><td class="l">' + flag(sd) + " " + tname(sd) + "</td>" + maps.map(function (x) {
        var won = rs(x, t).filter(function (q) { return q[1] === s + 1; }), atk = won.filter(function (q) { return q[2] === q[1]; }).length;
        return "<td>" + (x.e <= t && x.w === s + 1 ? "<b>" + won.length + "</b>" : won.length) + "<small>" + atk + " atk · " + (won.length - atk) + " def</small></td>";
      }).join("") + "</tr>";
    }).join("") + "</tbody></table></div>";
    var mv = st.done ? mvpOf(m) : null;
    function ratings(s) {
      var sd = s ? m.t2 : m.t1, by = {};
      maps.forEach(function (x, mi) {
        var done = x.e <= t, r = done ? rrOf(x, s) : [];
        (s ? x.l2 : x.l1).forEach(function (p, i) {
          var e = by[p[0]] || (by[p[0]] = { n: p[0], sum: 0, c: 0, maps: [] });
          e.maps[mi] = { a: p[1], v: typeof r[i] === "number" ? r[i] : null };
          if (typeof r[i] === "number") { e.sum += r[i]; e.c++; }
        });
      });
      var list = Object.keys(by).map(function (k) { return by[k]; });
      list.sort(function (a, b) { return (b.c ? b.sum / b.c : 0) - (a.c ? a.sum / a.c : 0) || (a.n < b.n ? -1 : 1); });
      return "<h3>" + flag(sd) + " " + tname(sd) + '</h3><div class="hscroll"><table class="bx"><thead><tr><th class="l">Player</th><th>Avg R</th>' + heads() + "</tr></thead><tbody>" + list.map(function (e) {
        return '<tr><td class="l">' + C.pname(e.n) + (mv && mv.name === e.n && m.w === s + 1 ? ' <span title="MVP" aria-label="MVP">⭐</span>' : "") + "</td><td>" + (e.c ? chip(e.sum / e.c) : "–") + "</td>" + maps.map(function (x, mi) {
          var c = e.maps[mi]; return c ? "<td>" + (c.v === null ? "–" : chip(c.v)) + '<small class="bx-ag" style="' + C.agentStyle(c.a) + '">' + esc(c.a) + "</small></td>" : '<td class="muted">bench</td>';
        }).join("") + "</tr>";
      }).join("") + "</tbody></table></div>";
    }
    return top + rounds + ratings(0) + ratings(1) + '<p class="muted small">R rating: 1.00 is average, and higher is better. ' + (over.length < maps.length ? "A map\u2019s ratings appear once it is over." : "") + "</p>";
  }
  function boxRender(t) {
    if (!boxDlg || !boxDlg.open || !known[boxK]) return;
    var h = '<div class="pr-body">' + boxScore(known[boxK], t) + "</div>";
    if (h === boxHtml) return;
    var sx = Array.prototype.map.call(boxDlg.querySelectorAll(".hscroll"), function (e) { return e.scrollLeft; });
    var inside = boxHtml && boxDlg.contains(document.activeElement);
    boxDlg.innerHTML = h; boxHtml = h;
    Array.prototype.forEach.call(boxDlg.querySelectorAll(".hscroll"), function (e, i) { if (sx[i]) e.scrollLeft = sx[i]; });
    if (inside) boxDlg.querySelector(".pr-x").focus();
  }
  function openBox(k) {
    if (!boxDlg) {
      boxDlg = document.createElement("dialog"); boxDlg.className = "pr-dialog box-dialog"; boxDlg.setAttribute("aria-label", "Box score");
      boxDlg.addEventListener("click", function (e) { if (e.target === boxDlg || e.target.closest("[data-close]")) boxDlg.close(); });
      // The card behind may have been redrawn since, so look its button up again.
      boxDlg.addEventListener("close", function () { Array.prototype.some.call(document.querySelectorAll("[data-box]"), function (b) { if (b.getAttribute("data-box") !== boxFrom) return false; b.focus(); return true; }); });
      document.body.appendChild(boxDlg);
    }
    boxK = boxFrom = k; boxHtml = ""; boxDlg.showModal(); boxRender(C.now()); boxDlg.querySelector(".pr-x").focus();
  }
  document.addEventListener("click", function (e) { var b = e.target.closest && e.target.closest("[data-box]"); if (b) { e.preventDefault(); openBox(b.getAttribute("data-box")); } });

  // The recap page borrows the match card.
  window.LiveCard = { card: card };
  if (!document.body.classList.contains("livepage")) return;
  view.addEventListener("click", function (e) { var b = e.target.closest && e.target.closest("[data-focus]"); if (b) { e.preventDefault(); e.stopPropagation(); openFocus(b.getAttribute("data-focus")); } });
  // The loop has closed: show the round straight away instead of on the next one-second check.
  document.addEventListener("animationend", function (e) { if (e.animationName === "roundTimer") setTimeout(render, 20); });
  view.addEventListener("toggle", function (e) { var d = e.target; if (d.classList && d.classList.contains("lv-res")) { openRes[d.getAttribute("data-k")] = d.open; lastHtml = ""; } }, true);
  // The Main Event bracket on top is drawn apart from the matches, so a new round never redraws it.
  window.OffSeason.livePanel(document.getElementById("mainevent"));
  function load() { return C.live().then(function (d) { data = d; loadedAt = Date.now(); lastHtml = ""; }); }
  B.ready.then(function () { return C.playersReady; }).then(load).then(function () {
    render();
    setInterval(function () { if (Date.now() - loadedAt > 5 * 60 * 1000) load().then(render); else render(); }, 1000);
    window.addEventListener("prefs", function () { lastHtml = ""; render(); });
  });
})();
