// Live games, laid out like the "Live" tab of the ODL Blalorant sheet: a header block (date, competition, first to N,
// start, veto), big flags with the map score, a player table with each player's map rating, and one block per map with
// a round grid (1-12 | 13-24, then overtime). data/live.dat holds every map and round with the moment it ends; this page
// shows a round only once its time has come on the viewer's clock, and a map's ratings once the map is over.
(function () {
  "use strict";
  var C = window.Common, B = window.Brand, esc = C.esc, view = document.getElementById("view");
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
  function day(ms) { return new Date(ms).toLocaleDateString(undefined, { weekday: "short", month: "numeric", day: "numeric" }); }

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
    var d = new Date(m.s).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
    var tm = new Date(m.s).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", timeZoneName: "short" });
    function tside(side, r) { return '<div class="vh-team' + (r ? " r" : "") + '"><span class="vh-tn">' + esc(team(side).name) + '</span><span class="vh-flag">' + flag(side, "big") + "</span></div>"; }
    return '<div class="lv-head vh">' +
      '<div class="vh-top"><div><div class="vh-comp">🏟 ' + esc(m.comp || m.label || "Exhibition") + "</div>" + (m.stage ? '<div class="vh-stage">' + esc(m.stage) + "</div>" : "") + "</div>" +
        '<div class="vh-when"><div>' + esc(d) + "</div><div>" + esc(tm) + "</div>" + (m.label && m.label !== m.comp ? "<div><i>" + esc(m.label) + "</i></div>" : "") + "</div></div>" +
      '<div class="vh-mid">' + tside(m.t1, 0) +
        '<div class="vh-score"><div class="vh-state' + (st.done ? "" : " live") + '">' + (st.done ? "FINAL" : "LIVE") + '</div><div class="vh-num"><span class="' + (w1 ? "win" : w2 ? "lose" : "") + '">' + st.w[0] + '</span><span class="vh-colon">:</span><span class="' + (w2 ? "win" : w1 ? "lose" : "") + '">' + st.w[1] + '</span></div><div class="vh-bo">BO' + m.bo + "</div></div>" +
        tside(m.t2, 1).replace(/(<span class="vh-tn">.*?<\/span>)(<span class="vh-flag">.*<\/span>)<\/div>$/, "$2$1</div>") + "</div>" +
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
    // R rating (like VLR's): the player's map rating / the average map rating of all ten players on that map; 1.00 = average.
    function rr(x, s) {
      var all = (x.p1 || []).concat(x.p2 || []), avg = all.reduce(function (a, b) { return a + b; }, 0) / (all.length || 1);
      return ((s ? x.p2 : x.p1) || []).map(function (v) { return avg > 0 ? v / avg : 1; });
    }
    var lo = 0.5, hi = 1.5;
    function table(side, s) {
      var names = [];
      cols.forEach(function (c) { c.l[s].forEach(function (p) { if (names.indexOf(p[0]) < 0) names.push(p[0]); }); });
      var h = '<div class="lv-plwrap hscroll"><table class="lv-pl"><thead><tr><th colspan="2">' + flag(side) + " " + esc(team(side).name) + "</th>" +
        cols.map(function (c) { var st = !c.x && decided ? " (not played)" : ""; return '<th class="' + (c.x && c.x.s <= t && c.x.e > t ? "now" : "") + '">' + esc(c.map) + (st ? '<span class="lv-np">' + st + "</span>" : "") + "</th>"; }).join("") + "</tr></thead><tbody>";
      names.forEach(function (n) {
        h += '<tr><td class="lv-pf">' + flag(side) + '</td><td class="lv-pn">' + C.pname(n) + "</td>";
        cols.forEach(function (c) {
          var l = c.l[s], i = -1;
          l.forEach(function (p, j) { if (p[0] === n) i = j; });
          if (i < 0) { h += '<td class="lv-bench">bench</td>'; return; }
          var ps = c.x ? rr(c.x, s) : [], done = c.x && c.x.e <= t && ps[i] !== undefined;
                    h += '<td class="lv-r" style="' + C.agentStyle(l[i][1]) + '"><span class="lv-cw"><span class="lv-ag">'  + esc(l[i][1]) + (C.prof(l[i][0], l[i][1], l[i][2]) != null ? ' <span class="lv-pv" title="Proficiency">' + esc(C.prof(l[i][0], l[i][1], l[i][2])) + "</span>" : "") + "</span>" +
            (c.x ? '<span class="lv-rt"' + (done ? ' style="background:' + heat(Math.max(lo, Math.min(hi, ps[i])), lo, hi) + '"' : "") + ' title="R rating: this map\'s rating / the map average (1.00 = average)">' + (done ? ps[i].toFixed(2) : "–") + "</span>" : "") + "</span></td>";
        });
        h += "</tr>";
      });
      return h + "</tbody></table></div>";
    }
    return '<div class="lv-players">' + table(m.t1, 0) + table(m.t2, 1) + "</div>";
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
    var who = veto ? (veto[0] ? team(veto[0] === 1 ? m.t1 : m.t2).name + " pick" : "Decider") : "";
    var now = x && x.s <= t && !over, side = now ? (x.r[r.length] || x.r[x.r.length - 1])[2] : 0;
    // A new round keeps its flash class for the whole animation (three flashes), so redraws in between don't cut it short.
    var key = m.k + "|" + i, prev = prevRounds[key];
    if (prev !== undefined && r.length > prev) flashUntil[key] = Date.now() + 2300;
    var flash = Date.now() < (flashUntil[key] || 0);
    prevRounds[key] = r.length;
    function sideBlock(s) {
      var won = over && x.w === s + 1, sd = s ? m.t2 : m.t1;
      var info = '<div class="vr-ti"><div class="vr-tn">' + esc(team(sd).name) + (now ? '<span class="vr-on">' + (side === s + 1 ? "attacking" : "defending") + "</span>" : "") + "</div>" +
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
        var won = q && q[1] === s, tip = q ? ' title="Round ' + (k + 1) + ": " + esc(team(q[1] === 1 ? m.t1 : m.t2).name) + (q[2] === q[1] ? " win on attack" : " win on defence") + " · " + esc(C.clock(q[0])) + '"' : "";
        if (won) cls += q[2] === q[1] ? " atk" : " def";
        h += '<span class="' + cls + '"' + tip + ">" + (won ? "✕" : "") + "</span>";
      }
      return h;
    }
    return '<section class="lv-map vr' + (now ? " now" : "") + (skipped ? " skip" : "") + '">' +
      '<div class="vr-head">' + sideBlock(0) + '<div class="vr-map">' + esc(name) + '<span class="vr-sub">Map ' + (i + 1) + (who ? " · " + esc(who) : "") +
        (now ? " · Round " + (r.length + 1) + (r.length >= 24 ? " (OT)" : "") : skipped ? " · Not needed" : "") + "</span></div>" + sideBlock(1) + "</div>" +
      ('<div class="vr-grid"><div class="vr-row nums"><span class="vr-lab"></span>' + row(null) + "</div>" +
        '<div class="vr-row"><span class="vr-lab">' + flag(m.t1) + " " + esc(m.t1.id) + "</span>" + row(1) + "</div>" +
        '<div class="vr-row"><span class="vr-lab">' + flag(m.t2) + " " + esc(m.t2.id) + "</span>" + row(2) + "</div></div>") +
      "</section>";
  }

  // The card is tinted with the home team's colour (Team 1: the higher seed, listed first) for the whole match, and both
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
    var key = m.t1.id + "|" + m.t2.id;
    if (tileCache[key] !== undefined) return tileCache[key];
    var home = B.byId(m.t1.id), away = B.byId(m.t2.id), eh = home && home.emoji, ea = away && away.emoji, st = "";
    if (home) {
      // A team with no colour in the Command Center yet takes the page's accent colour.
      st = "--tint:" + (home.primary ? esc(home.primary) : "var(--accent)");
      var lh = B.logoData ? B.logoData(m.t1.id) : "", la = B.logoData ? B.logoData(m.t2.id) : "";
      if (eh || ea || lh || la) st += ";--tile-l:" + tileOf(eh, ea, 0.2, lh, la) + ";--tile-d:" + tileOf(eh, ea, 0.08, lh, la);
    }
    return (tileCache[key] = st);
  }

  function card(m, t) {
    var st = state(m, t), need = Math.floor(m.bo / 2) + 1, fol = B.followed && B.followed(), f = fol && (fol === m.t1.id || fol === m.t2.id);
    var n = m.veto.filter(function (v) { return v[1] !== "ban"; }).length, maps = "";
    for (var i = 0; i < n; i++) maps += mapBlock(m, m.m[i], i, t, need, st);
    var tint = tintStyle(m);
    return '<article class="lv-card game' + (tint ? " tinted" : "") + (f ? " followed-card" : "") + (B.colorblind() ? " cb" : "") + '"' + (tint ? ' style="' + tint + '"' : "") + ">" + header(m, st, t) + (t >= m.vt ? players(m, t) + maps : "") + "</article>";
  }
  function small(m, t) {
    var done = m.e <= t, sc = done ? " <b>" + m.wins[0] + " : " + m.wins[1] + "</b> " : " vs ";
    return '<span class="when">' + esc(C.clock(m.s)) + "</span> " + flag(m.t1) + " " + esc(team(m.t1).name) + sc + flag(m.t2) + " " + esc(team(m.t2).name) + (m.label ? ' <span class="muted">· ' + esc(m.label) + "</span>" : "");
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
    focusRender(liveNow, t);
    var h = '<div class="lv-top"><h2>Live now</h2>' + (liveNow.length ? '<button type="button" class="pill fv-open" data-focus>⛶ Focus view</button>' : "") + "</div>" + (liveNow.length ? '<div class="lv-list">' + liveNow.map(function (m) { return card(m, t); }).join("") + "</div>" : '<p class="muted">No match is being played right now.</p>');
    h += "<h2>Up next</h2>" + (next.length ? '<ul class="list">' + next.map(function (m) { return "<li>" + small(m, t) + "</li>"; }).join("") + "</ul>" : '<p class="muted">Nothing scheduled in the next day.</p>');
    h += "<h2>Recent results</h2>" + (recent.length ? '<ul class="list">' + recent.map(function (m) {
      return '<li><details class="lv-res" data-k="' + esc(m.k) + '"' + (openRes[m.k] ? " open" : "") + "><summary>" + small(m, t) + '</summary><div class="lv-list">' + card(m, t) + "</div></details></li>";
    }).join("") + "</ul>" : '<p class="muted">None yet.</p>');
    if (h !== lastHtml) {
      // Keep each sideways-scrolled table where the reader left it when a new round redraws the page.
      var sx = Array.prototype.map.call(view.querySelectorAll(".hscroll, .vr-grid"), function (e) { return e.scrollLeft; });
      view.innerHTML = h; lastHtml = h;
      Array.prototype.forEach.call(view.querySelectorAll(".hscroll, .vr-grid"), function (e, i) { if (sx[i]) e.scrollLeft = sx[i]; });
    }
  }
  // ---- Focus view: every live match at once in a pop-up (series score, each map's progress, who plays what agent). ----
  var focusDlg = null, focusHtml = "";
  function lineups(m) { return (m.lu && m.lu.length ? m.lu : m.m.map(function (x) { return [x.map, x.c1, x.c2, x.l1, x.l2]; })); }
  function focusCard(m, t) {
    var st = state(m, t), need = Math.floor(m.bo / 2) + 1, lus = lineups(m);
    var picks = m.veto.filter(function (v) { return v[1] !== "ban"; });
    // The map to show agents for: the one being played, else the last one finished, else the first one up.
    var curName = st.cur ? st.cur.map : null;
    if (!curName) { var fin = m.m.filter(function (x) { return x.e <= t; }); curName = fin.length ? fin[fin.length - 1].map : (lus[0] ? lus[0][0] : ""); }
    var maps = picks.map(function (v, i) {
      var x = m.m[i], name = x ? x.map : v[2], r = x && x.s <= t ? rs(x, t) : [], sc = score(r), over = x && x.e <= t, now = x && x.s <= t && !over;
      // "Not needed" only once the series is decided, never earlier (an unplayed map must not give the result away).
      var skipped = (st.done || st.w[0] >= need || st.w[1] >= need) && (!x || x.s > t);
      var cls = now ? "now" : over ? "over" : skipped ? "skip" : "next";
      var txt = now ? sc[0] + "–" + sc[1] : over ? '<b class="' + (x.w === 1 ? "w" : "") + '">' + sc[0] + "</b>–<b class=\"" + (x.w === 2 ? "w" : "") + '">' + sc[1] + "</b>" : skipped && st.done ? "not played" : "up next";
      return '<li class="fv-map ' + cls + (name === curName ? " sel" : "") + '"><span class="fv-mn">' + esc(name) + "</span> " + (now ? '<span class="fv-live">LIVE</span> ' : "") + '<span class="fv-ms">' + txt + "</span></li>";
    }).join("");
    var lu = lus.filter(function (c) { return c[0] === curName; })[0];
    function side(s) {
      var sd = s ? m.t2 : m.t1, l = lu ? lu[3 + s] || [] : [];
      // Five players, then a sixth slot kept hidden for a coach (to come later).
      return '<div class="fv-side"><div class="fv-tn">' + flag(sd) + " " + esc(team(sd).name) + "</div>" + (l.length ? '<ul class="fv-pl">' + l.map(function (p) {
        return "<li>" + C.agentChip(p[1]) + '<span class="fv-pn">' + C.pname(p[0]) + "</span></li>";
      }).join("") + '<li class="fv-coach" hidden></li></ul>' : '<p class="muted small">Line-up after the veto.</p>') + "</div>";
    }
    var fol = B.followed && B.followed(), f = fol && (fol === m.t1.id || fol === m.t2.id);
    return '<article class="fv-card' + (f ? " followed-card" : "") + '"><div class="fv-head">' +
      '<span class="fv-t">' + flag(m.t1) + " " + esc(team(m.t1).name) + "</span>" +
      '<span class="fv-sc"><span class="fv-state' + (st.done ? "" : " live") + '">' + (st.done ? "FINAL" : "LIVE") + "</span><b>" + st.w[0] + " : " + st.w[1] + '</b><span class="fv-bo">Bo' + m.bo + " · " + esc(m.comp || m.label || "Exhibition") + (m.stage ? " · " + esc(m.stage) : "") + "</span></span>" +
      '<span class="fv-t r">' + esc(team(m.t2).name) + " " + flag(m.t2) + "</span></div>" +
      (t < m.vt ? '<p class="muted small">Map veto in progress…</p>' : '<ul class="fv-maps">' + maps + "</ul>" + progress(m, t, st, need, curName) +
        '<div class="fv-agents"><div class="fv-on">Agents on ' + esc(curName) + "</div>" + side(0) + side(1) + "</div>") + "</article>";
  }
  // The full round-by-round block (as on Live) for the map on show; desktop only (hidden on phones by CSS).
  function progress(m, t, st, need, curName) {
    var i = -1; m.m.forEach(function (x, j) { if (x.map === curName) i = j; });
    if (i < 0) return "";
    var key = m.k + "|" + i, saved = prevRounds[key], h = mapBlock(m, m.m[i], i, t, need, st);
    prevRounds[key] = saved; // the Live page's own redraw decides when a new round flashes
    return '<div class="fv-prog">' + h + "</div>";
  }
  function focusRender(liveNow, t) {
    if (!focusDlg || !focusDlg.open) return;
    var h = liveNow.length ? '<div class="fv-grid">' + liveNow.map(function (m) { return focusCard(m, t); }).join("") + "</div>" : '<p class="muted">No match is being played right now.</p>';
    if (h !== focusHtml) { focusDlg.querySelector(".fv-body").innerHTML = h; focusHtml = h; }
  }
  function openFocus() {
    if (!focusDlg) {
      focusDlg = document.createElement("dialog"); focusDlg.className = "fv-dialog"; focusDlg.setAttribute("aria-labelledby", "fv-title");
      focusDlg.innerHTML = '<div class="pr-body"><div class="pr-head"><h2 id="fv-title">Focus view: all live matches</h2><button type="button" class="pr-x" data-close aria-label="Close">✕</button></div><div class="fv-body"></div></div>';
      focusDlg.addEventListener("click", function (e) { if (e.target === focusDlg || e.target.closest("[data-close]")) focusDlg.close(); });
      document.body.appendChild(focusDlg);
    }
    focusHtml = ""; focusDlg.showModal(); render();
  }

  // The Schedule page borrows the match card for its recaps.
  window.LiveCard = { card: card };
  if (!document.body.classList.contains("livepage")) return;
  view.addEventListener("click", function (e) { if (e.target.closest && e.target.closest("[data-focus]")) openFocus(); });
  view.addEventListener("toggle", function (e) { var d = e.target; if (d.classList && d.classList.contains("lv-res")) { openRes[d.getAttribute("data-k")] = d.open; lastHtml = ""; } }, true);
  function load() { return C.live().then(function (d) { data = d; loadedAt = Date.now(); lastHtml = ""; }); }
  B.ready.then(function () { return C.playersReady; }).then(load).then(function () {
    render();
    setInterval(function () { if (Date.now() - loadedAt > 5 * 60 * 1000) load().then(render); else render(); }, 1000);
    window.addEventListener("prefs", function () { lastHtml = ""; render(); });
  });
})();
