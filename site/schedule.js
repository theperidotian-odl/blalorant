// The schedule, Blaseball style (Peridot 12/16): official matches only (the Schedule tab).
//  - Pinned at the top: the matches of the team this browser follows and of the team logged in on My Team (both, if
//    they differ).
//  - Two views: By match day (one fold per day; finished days folded, today or the next match day open) and By team
//    (pick a team, see all its matches).
//  - Match history (Peridot 12/19): pick any team (NPC teams too) for every finished match, official and exhibition
//    (tagged), newest first: result, series score, each map's score, a record line, and Recap.
//  - OFF//SEASON (Peridot 12/21): the Saturnalia Showdown seeding table and bracket (offseason.js). schedule.html?view=off
//    opens it.
//  - Every finished match has a Recap button that opens the full Live card in a pop-up.
// Times are in the viewer's time zone.
(function () {
  "use strict";
  var C = window.Common, B = window.Brand, esc = C.esc, view = document.getElementById("view");
  // The page always opens on OFF//SEASON (Peridot 12/21). The view picked goes in the address, so a reload or Back keeps it.
  function keepView() { try { var q = new URLSearchParams(location.search); q.set("view", view_); window.history.replaceState(null, "", "?" + q); } catch (e) {} }
  var TKEY = "blalorant.schedteam";
  function tl(id) { var t = B.byId(id), mk = B.mark(id), code = B.colorblind() ? '<span class="abbr">' + esc(id) + "</span> " : ""; return (mk ? mk + " " : "") + code + esc(t ? t.name : id); }
  function shortDay(ms) { return new Date(ms).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }); }
  function tname(id) { var t = B.byId(id); return t ? t.name : id; }
  function store(k, v) { try { if (v === undefined) return sessionStorage.getItem(k) || ""; sessionStorage.setItem(k, v); } catch (e) { return ""; } }

  // ---- Recap pop-up: the full Live card of a finished match ----
  var recaps = {}, dlg = null, lastFocus = null;
  function recap(k) {
    var m = recaps[k];
    if (!m && hist.byK[k]) { loadExh(hist.byK[k].s).then(function () { if (recaps[k]) recap(k); }); return; }
    if (!m || !window.LiveCard) return;
    if (!dlg) {
      dlg = document.createElement("dialog"); dlg.className = "pr-dialog recap-dialog"; dlg.setAttribute("aria-label", "Match recap");
      dlg.addEventListener("click", function (e) { if (e.target === dlg || (e.target.closest && e.target.closest("[data-close]"))) dlg.close(); });
      dlg.addEventListener("close", function () { if (lastFocus && lastFocus.focus) lastFocus.focus(); });
      document.body.appendChild(dlg);
    }
    lastFocus = document.activeElement;
    // Commissioner only (Peridot 12/22): 🎲 shows what every player rolled on each map.
    var rr = C.rollsFor(k), dice = rr ? '<button type="button" class="pill dice" data-dice aria-expanded="false" title="What every player rolled">🎲 Rolls</button>' : "";
    dlg.innerHTML = '<div class="pr-body"><div class="pr-head"><h2>Recap: ' + esc(tname(m.t1.id)) + " " + m.wins[0] + "–" + m.wins[1] + " " + esc(tname(m.t2.id)) + '</h2>' + dice + '<button type="button" class="pr-x" data-close aria-label="Close">✕</button></div>' +
      (rr ? '<div class="recap-rolls" hidden>' + (!rr.length ? '<p class="muted pad">Not recorded yet: rolls appear within a few minutes of a match finishing.</p>' : !rr[0][2] ? '<p class="muted pad">' + esc(rr[0][4]) + "</p>" : C.rollGrid(rr, B.mark)) + "</div>" : "") +
      '<div class="lv-list">' + window.LiveCard.card(m, C.now()) + "</div></div>";
    var db = dlg.querySelector("[data-dice]"), rb = dlg.querySelector(".recap-rolls");
    if (db && rb) db.addEventListener("click", function () { rb.hidden = !rb.hidden; db.setAttribute("aria-expanded", String(!rb.hidden)); });
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
    var x = dlg.querySelector(".pr-x"); if (x) x.focus();
  }

  // Kept exhibitions for Recaps: one file per UTC day (data/exh/<day>.json) plus the ones finished since the last job run.
  var exhLoaded = {};
  function loadExh(s) {
    var d = new Date(s).toISOString().slice(0, 10), files = [d, "recent"];
    return Promise.all(files.map(function (f) {
      if (exhLoaded[f]) return exhLoaded[f];
      return (exhLoaded[f] = C.getJson("data/exh/" + f + ".json").then(function (j) { ((j && j.matches) || []).forEach(function (m) { recaps[m.k] = m; }); }).catch(function () {}));
    }));
  }

  var data = { ms: [], res: {} }, view_ = (/[?&]view=(day|team|hist|off)\b/.exec(location.search) || [])[1] || "off", pick = store(TKEY);

  // One match as a table row: start, team 1, score (or vs), team 2, stage, and Recap / Live now / Best of.
  function row(m, mark) {
    var r = data.res[m.k], t = C.now(), live = !r && m.s <= t, w1 = r && r.w === 1, w2 = r && r.w === 2;
    var sc = r ? "<b>" + r.wins[0] + "–" + r.wins[1] + "</b>" : '<span class="muted">vs</span>';
    var act = r ? '<button type="button" class="pill recap" data-k="' + esc(m.k) + '">Recap</button>'
      : live ? '<a class="pill livenow" href="live.html">Live now</a>' : '<span class="muted">Bo' + esc(m.bo) + "</span>";
    var f = mark && (mark.indexOf(m.t1) >= 0 || mark.indexOf(m.t2) >= 0);
    var stg = [m.comp, m.stage].filter(Boolean).join(" · ");
    return '<tr class="' + (f ? "mine" : "") + (live ? " live" : "") + '"><td class="st">' + esc(C.clock(m.s)) + '<span class="stg-m">' + esc(m.stage || m.comp || "") + "</span></td>" +
      '<td class="tm t1' + (w1 ? " won" : "") + '">' + tl(m.t1) + '</td><td class="sc">' + sc + '</td><td class="tm t2' + (w2 ? " won" : "") + '">' + tl(m.t2) + "</td>" +
      '<td class="stg">' + esc(stg) + '</td><td class="act">' + act + "</td></tr>";
  }
  function table(ms, mark, withDay) {
    return '<div class="hscroll"><table class="sched2"><thead><tr><th>' + (withDay ? "When" : "Start") + '</th><th class="t1">Team 1</th><th></th><th class="t2">Team 2</th><th>Stage</th><th></th></tr></thead><tbody>' +
      ms.map(function (m) { var h = row(m, mark); return withDay ? h.replace('<td class="st">', '<td class="st"><span class="dd">' + esc(shortDay(m.s)) + "</span> ") : h; }).join("") + "</tbody></table></div>";
  }

  // The browser's teams: the followed team and the team logged in on My Team (both when they differ).
  function myTeams() {
    var out = [], fol = B.followed && B.followed(), mgr = "";
    try { mgr = sessionStorage.getItem("blalorant.mgrteam") || localStorage.getItem("blalorant.mgrteam") || ""; } catch (e) {}
    if (fol) out.push([fol, "Following"]);
    if (mgr && mgr !== fol) out.push([mgr, "My Team"]); else if (mgr && out[0]) out[0][1] = "Following · My Team";
    return out;
  }
  function pinned(mine) {
    if (!mine.length) return "";
    return '<section class="pinned">' + mine.map(function (x) {
      var ms = data.ms.filter(function (m) { return m.t1 === x[0] || m.t2 === x[0]; });
      return '<div class="pin team"><h2 style="' + B.cardStyle(x[0]) + '">' + tl(x[0]) + ' <span class="tag">' + esc(x[1]) + "</span></h2>" +
        (ms.length ? table(ms, null, true) : '<p class="muted pad">No official matches scheduled yet.</p>') + "</div>";
    }).join("") + "</section>";
  }

  function byDay(mark) {
    if (!data.ms.length) return '<p class="muted">No official matches are scheduled yet.</p>';
    var days = [], cur = null, t = C.now();
    data.ms.forEach(function (m) { var d = C.day(m.s); if (!cur || cur.d !== d) { cur = { d: d, ms: [] }; days.push(cur); } cur.ms.push(m); });
    var today = C.day(t), openI = -1;
    days.forEach(function (d, i) { d.played = d.ms.every(function (m) { return data.res[m.k]; }); if (d.d === today) openI = i; });
    if (openI < 0) days.some(function (d, i) { if (!d.played) { openI = i; return true; } return false; });
    if (openI < 0) openI = days.length - 1;
    return days.map(function (d, i) {
      var comps = d.ms.map(function (m) { return m.comp; }).filter(function (c, j, a) { return c && a.indexOf(c) === j; }).join(", ");
      var live = d.ms.some(function (m) { return !data.res[m.k] && m.s <= t; });
      var badge = d.d === today ? '<a class="badge today" href="live.html">' + (live ? "Today · watch live" : "Today") + "</a>" : d.played ? '<span class="badge">Played</span>' : "";
      return '<details class="mday"' + (i === openI ? " open" : "") + "><summary><b>" + esc(d.d) + "</b>" + (comps ? " · " + esc(comps) : "") + " · " + d.ms.length + (d.ms.length === 1 ? " match" : " matches") + " " + badge + "</summary>" +
        table(d.ms, mark, false) + "</details>";
    }).join("");
  }

  function byTeam(mark) {
    var ids = []; data.ms.forEach(function (m) { [m.t1, m.t2].forEach(function (id) { if (ids.indexOf(id) < 0) ids.push(id); }); });
    if (!ids.length) return '<p class="muted">No official matches are scheduled yet.</p>';
    ids.sort(function (a, b) { return tname(a).localeCompare(tname(b)); });
    var sel = ids.indexOf(pick) >= 0 ? pick : (mark.filter(function (x) { return ids.indexOf(x) >= 0; })[0] || ids[0]);
    var ms = data.ms.filter(function (m) { return m.t1 === sel || m.t2 === sel; });
    var played = ms.filter(function (m) { return data.res[m.k]; }), wins = played.filter(function (m) { var r = data.res[m.k]; return (r.w === 1 && m.t1 === sel) || (r.w === 2 && m.t2 === sel); }).length;
    return '<label class="tpick">Team <select id="tpick">' + ids.map(function (id) { return '<option value="' + esc(id) + '"' + (id === sel ? " selected" : "") + ">" + esc(tname(id)) + "</option>"; }).join("") + "</select></label>" +
      '<p class="muted">' + (played.length ? "Series record " + wins + "–" + (played.length - wins) + ". " : "") + ms.length + (ms.length === 1 ? " match" : " matches") + ".</p>" + table(ms, null, true);
  }

  // ---- Match history by team ----
  var hist = { ms: [], byK: {}, teams: [] }, HKEY = "blalorant.histteam", hpick = store(HKEY), HPAGE = 40, hshown = HPAGE;
  function history(mark) {
    // Exhibitions leave Match history after the Saturnalia seeding (Peridot 12/21): then no exhibition columns either.
    var ids = hist.teams.slice(), anyX = hist.ms.some(function (m) { return m.x; });
    hist.ms.forEach(function (m) { [m.t1, m.t2].forEach(function (id) { if (ids.indexOf(id) < 0) ids.push(id); }); });
    if (!ids.length) return '<p class="muted">No teams yet.</p>';
    ids.sort(function (a, b) { return tname(a).localeCompare(tname(b)); });
    var sel = ids.indexOf(hpick) >= 0 ? hpick : (mark.filter(function (x) { return ids.indexOf(x) >= 0; })[0] || ids[0]);
    var ms = hist.ms.filter(function (m) { return m.t1 === sel || m.t2 === sel; });
    function rec(list) {
      var w = 0, l = 0, mw = 0, ml = 0;
      list.forEach(function (m) {
        var me = m.t1 === sel ? 0 : 1;
        if (m.w === me + 1) w++; else l++;
        m.m.forEach(function (x) { if (x[1 + me] > x[2 - me]) mw++; else ml++; });
      });
      return [w, l, mw, ml];
    }
    var all = rec(ms), off = rec(ms.filter(function (m) { return !m.x; })), ex = rec(ms.filter(function (m) { return m.x; }));
    var line = ms.length ? '<p class="hrec"><b>Record ' + all[0] + "–" + all[1] + "</b> <span class=\"muted\">(maps " + all[2] + "–" + all[3] + ")</span>" +
      (anyX ? ' · Official ' + off[0] + "–" + off[1] + " · Exhibitions " + ex[0] + "–" + ex[1] : "") + "</p>" : "";
    var rows = ms.slice(0, hshown).map(function (m) {
      var me = m.t1 === sel ? 0 : 1, opp = me ? m.t1 : m.t2, won = m.w === me + 1;
      var maps = m.m.map(function (x) { var a = x[1 + me], b = x[2 - me]; return '<span class="hmap ' + (a > b ? "w" : "l") + '">' + esc(x[0]) + " " + a + "–" + b + "</span>"; }).join("");
      var tag = m.x ? '<span class="htag exh">Exhibition</span>' : '<span class="htag off">' + esc(m.stage || m.comp || "Official") + "</span>";
      return '<tr><td class="st"><span class="dd">' + esc(shortDay(m.s)) + "</span> " + esc(C.clock(m.s)) + "</td><td>" + tag + '</td><td class="tm">vs ' + tl(opp) + "</td>" +
        '<td class="hres ' + (won ? "w" : "l") + '"><b>' + (won ? "W" : "L") + "</b> " + m.wins[me] + "–" + m.wins[1 - me] + '</td><td class="hmaps">' + maps + "</td>" +
        '<td class="act"><button type="button" class="pill recap" data-k="' + esc(m.k) + '">Recap</button></td></tr>';
    }).join("");
    var more = ms.length > hshown ? '<p><button type="button" class="pill hmore">Show more (' + (ms.length - hshown) + " older)</button></p>" : "";
    // Win/loss table for every team (Peridot 12/19), best record first.
    var stand = ids.map(function (id) { var mine = hist.ms.filter(function (m) { return m.t1 === id || m.t2 === id; }); var save = sel; sel = id; var r = [rec(mine), rec(mine.filter(function (m) { return !m.x; })), rec(mine.filter(function (m) { return m.x; }))]; sel = save; return { id: id, r: r }; });
    stand.sort(function (a, b) { var pa = a.r[0][0] / ((a.r[0][0] + a.r[0][1]) || 1), pb = b.r[0][0] / ((b.r[0][0] + b.r[0][1]) || 1); return pb - pa || b.r[0][0] - a.r[0][0] || tname(a.id).localeCompare(tname(b.id)); });
    var pct = function (x) { var n = x[0] + x[1]; return n ? (x[0] / n).toFixed(3).replace(/^0/, "") : "–"; };
    var standings = '<details class="mday hstand" open><summary><b>Win/loss records</b> · all teams</summary><div class="hscroll"><table class="sched2 hist hst"><thead><tr><th>Team</th><th>W–L</th><th>Win %</th><th>Maps</th>' + (anyX ? "<th>Official</th><th>Exhibitions</th>" : "") + '</tr></thead><tbody>' +
      stand.map(function (t) { return '<tr class="' + (t.id === sel ? "mine" : "") + '"><td class="tm"><a href="#" class="hteam" data-id="' + esc(t.id) + '">' + tl(t.id) + "</a></td><td><b>" + t.r[0][0] + "–" + t.r[0][1] + "</b></td><td>" + pct(t.r[0]) + "</td><td>" + t.r[0][2] + "–" + t.r[0][3] + "</td>" + (anyX ? "<td>" + t.r[1][0] + "–" + t.r[1][1] + "</td><td>" + t.r[2][0] + "–" + t.r[2][1] + "</td>" : "") + "</tr>"; }).join("") +
      "</tbody></table></div></details>";
    return standings + '<label class="tpick">Team <select id="hpick">' + ids.map(function (id) { return '<option value="' + esc(id) + '"' + (id === sel ? " selected" : "") + ">" + esc(tname(id)) + "</option>"; }).join("") + "</select></label>" + line +
      (ms.length ? '<div class="hscroll"><table class="sched2 hist"><thead><tr><th>When</th><th>Type</th><th>Opponent</th><th>Result</th><th>Maps</th><th></th></tr></thead><tbody>' + rows + "</tbody></table></div>" + more
        : '<p class="muted">No finished matches yet.</p>');
  }

  function render() {
    var mine = myTeams(), mark = mine.map(function (x) { return x[0]; }), brk = view.querySelector(".brk"), brkX = brk ? brk.scrollLeft : 0;
    view.innerHTML = '<h2 class="vh2">Schedule</h2>' + pinned(mine) +
      '<div class="views" role="tablist" aria-label="Schedule views">' +
        '<button type="button" role="tab" class="pill' + (view_ === "off" ? " on" : "") + '" aria-selected="' + (view_ === "off") + '" data-v="off">OFF//SEASON</button>' +
        '<button type="button" role="tab" class="pill' + (view_ === "day" ? " on" : "") + '" aria-selected="' + (view_ === "day") + '" data-v="day">By match day</button>' +
        '<button type="button" role="tab" class="pill' + (view_ === "team" ? " on" : "") + '" aria-selected="' + (view_ === "team") + '" data-v="team">By team</button>' +
        '<button type="button" role="tab" class="pill' + (view_ === "hist" ? " on" : "") + '" aria-selected="' + (view_ === "hist") + '" data-v="hist">Match history</button></div>' +
      (view_ === "off" ? "" : '<p class="muted small">' + (view_ === "hist" ? (hist.ms.some(function (m) { return m.x; }) ? "Every finished match, official and exhibition, newest first." : "Every finished official match, newest first.") + " Times are in your time zone." : "Official matches only. Times are in your time zone; Team 1 is the higher seed.") + "</p>") +
      '<div class="vbody">' + (view_ === "off" ? window.OffSeason.html({ ms: data.ms, res: data.res }) : view_ === "hist" ? history(mark) : view_ === "team" ? byTeam(mark) : byDay(mark)) + "</div>";
    brk = view.querySelector(".brk"); if (brk) brk.scrollLeft = brkX;
  }
  view.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("button.recap"); if (b) { recap(b.getAttribute("data-k")); return; }
    var v = e.target.closest && e.target.closest(".views button"); if (v) { view_ = v.getAttribute("data-v"); keepView(); render(); return; }
    if (e.target.closest && e.target.closest("button.hmore")) { hshown += HPAGE; render(); return; }
    var ht = e.target.closest && e.target.closest("a.hteam"); if (ht) { e.preventDefault(); hpick = ht.getAttribute("data-id"); store(HKEY, hpick); hshown = HPAGE; render(); var sp = document.getElementById("hpick"); if (sp) sp.scrollIntoView({ block: "start", behavior: "smooth" }); }
  });
  view.addEventListener("change", function (e) { if (e.target.id === "tpick") { pick = e.target.value; store(TKEY, pick); render(); }
    if (e.target.id === "hpick") { hpick = e.target.value; store(HKEY, hpick); hshown = HPAGE; render(); } });

  B.ready.then(function () { return C.playersReady; }).then(function () {
    return Promise.all([C.getJson("data/schedule.json"), C.finished(false), C.getJson("data/history.json").catch(function () { return null; }), C.getJson("branding.json").catch(function () { return null; }), window.OffSeason.load()]);
  }).then(function (r) {
    hist.ms = (r[2] && r[2].matches) || []; hist.ms.forEach(function (m) { hist.byK[m.k] = m; });
    hist.teams = ((r[3] && r[3].teams) || []).map(function (t) { return t.id; });
    data.ms = ((r[0] && r[0].matches) || []).slice().sort(function (a, b) { return a.s - b.s; });
    (r[1] || []).forEach(function (m) { if (m.label !== "Exhibition") { data.res[m.k] = m; recaps[m.k] = m; } });
    render();
    window.addEventListener("prefs", render);
    // Keep "Live now" / results fresh while the page is open.
    setInterval(function () { Promise.all([C.finished(false), window.OffSeason.load()]).then(function (r) { var d = r[0]; (d || []).forEach(function (m) { if (m.label !== "Exhibition") { data.res[m.k] = m; recaps[m.k] = m; } }); if (!document.querySelector("dialog[open]")) { var o = Array.prototype.map.call(view.querySelectorAll("details.mday"), function (x) { return x.open; }); render(); view.querySelectorAll("details.mday").forEach(function (x, i) { if (o[i] !== undefined) x.open = o[i]; }); } }); }, 60000);
  });
})();
