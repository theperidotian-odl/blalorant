// The schedule, Blaseball style (Peridot 12/16): official matches only (the Schedule tab).
//  - Pinned at the top: the matches of the team this browser follows and of the team logged in on My Team (both, if
//    they differ).
//  - Two views: By match day (one fold per day; finished days folded, today or the next match day open) and By team
//    (pick a team, see all its matches).
//  - Every finished match has a Recap button that opens the full Live card in a pop-up.
// Times are in the viewer's time zone.
(function () {
  "use strict";
  var C = window.Common, B = window.Brand, esc = C.esc, view = document.getElementById("view");
  var VKEY = "blalorant.schedview", TKEY = "blalorant.schedteam";
  function tl(id) { var t = B.byId(id), mk = B.mark(id), code = B.colorblind() ? '<span class="abbr">' + esc(id) + "</span> " : ""; return (mk ? mk + " " : "") + code + esc(t ? t.name : id); }
  function shortDay(ms) { return new Date(ms).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }); }
  function tname(id) { var t = B.byId(id); return t ? t.name : id; }
  function store(k, v) { try { if (v === undefined) return sessionStorage.getItem(k) || ""; sessionStorage.setItem(k, v); } catch (e) { return ""; } }

  // ---- Recap pop-up: the full Live card of a finished match ----
  var recaps = {}, dlg = null, lastFocus = null;
  function recap(k) {
    var m = recaps[k]; if (!m || !window.LiveCard) return;
    if (!dlg) {
      dlg = document.createElement("dialog"); dlg.className = "pr-dialog recap-dialog"; dlg.setAttribute("aria-label", "Match recap");
      dlg.addEventListener("click", function (e) { if (e.target === dlg || (e.target.closest && e.target.closest("[data-close]"))) dlg.close(); });
      dlg.addEventListener("close", function () { if (lastFocus && lastFocus.focus) lastFocus.focus(); });
      document.body.appendChild(dlg);
    }
    lastFocus = document.activeElement;
    dlg.innerHTML = '<div class="pr-body"><div class="pr-head"><h2>Recap: ' + esc(tname(m.t1.id)) + " " + m.wins[0] + "–" + m.wins[1] + " " + esc(tname(m.t2.id)) + '</h2><button type="button" class="pr-x" data-close aria-label="Close">✕</button></div>' +
      '<div class="lv-list">' + window.LiveCard.card(m, C.now()) + "</div></div>";
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
    var x = dlg.querySelector(".pr-x"); if (x) x.focus();
  }

  var data = { ms: [], res: {} }, view_ = store(VKEY) || "day", pick = store(TKEY);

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

  function render() {
    var mine = myTeams(), mark = mine.map(function (x) { return x[0]; });
    view.innerHTML = '<h2 class="vh2">Schedule</h2>' + pinned(mine) +
      '<div class="views" role="tablist" aria-label="Schedule views">' +
        '<button type="button" role="tab" class="pill' + (view_ === "day" ? " on" : "") + '" aria-selected="' + (view_ === "day") + '" data-v="day">By match day</button>' +
        '<button type="button" role="tab" class="pill' + (view_ === "team" ? " on" : "") + '" aria-selected="' + (view_ === "team") + '" data-v="team">By team</button></div>' +
      '<p class="muted small">Official matches only. Times are in your time zone; Team 1 is the higher seed.</p>' +
      '<div class="vbody">' + (view_ === "team" ? byTeam(mark) : byDay(mark)) + "</div>";
  }
  view.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("button.recap"); if (b) { recap(b.getAttribute("data-k")); return; }
    var v = e.target.closest && e.target.closest(".views button"); if (v) { view_ = v.getAttribute("data-v"); store(VKEY, view_); render(); }
  });
  view.addEventListener("change", function (e) { if (e.target.id === "tpick") { pick = e.target.value; store(TKEY, pick); render(); } });

  B.ready.then(function () { return C.playersReady; }).then(function () {
    return Promise.all([C.getJson("data/schedule.json"), C.finished(false)]);
  }).then(function (r) {
    data.ms = ((r[0] && r[0].matches) || []).slice().sort(function (a, b) { return a.s - b.s; });
    (r[1] || []).forEach(function (m) { if (m.label !== "Exhibition") { data.res[m.k] = m; recaps[m.k] = m; } });
    render();
    window.addEventListener("prefs", render);
    // Keep "Live now" / results fresh while the page is open.
    setInterval(function () { C.finished(false).then(function (d) { (d || []).forEach(function (m) { if (m.label !== "Exhibition") { data.res[m.k] = m; recaps[m.k] = m; } }); if (!document.querySelector("dialog[open]")) { var o = Array.prototype.map.call(view.querySelectorAll("details.mday"), function (x) { return x.open; }); render(); view.querySelectorAll("details.mday").forEach(function (x, i) { if (o[i] !== undefined) x.open = o[i]; }); } }); }, 60000);
  });
})();
