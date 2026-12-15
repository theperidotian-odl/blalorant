// The schedule: completed matches first (newest first: official results plus recent exhibitions), each with a Recap
// button that opens the full Live match card in a pop-up; then every official match on the Schedule tab, day by day
// (in the viewer's time zone), with the result once it has finished.
(function () {
  "use strict";
  var C = window.Common, B = window.Brand, esc = C.esc, view = document.getElementById("view");
  function tl(id) { var t = B.byId(id), mk = B.mark(id), code = B.colorblind() ? '<span class="abbr">' + esc(id) + "</span> " : ""; return (mk ? mk + " " : "") + code + esc(t ? t.name : id); }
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
    dlg.innerHTML = '<div class="pr-body"><div class="pr-head"><h2>Recap: ' + esc(team(m.t1)) + " " + m.wins[0] + "–" + m.wins[1] + " " + esc(team(m.t2)) + '</h2><button type="button" class="pr-x" data-close aria-label="Close">✕</button></div>' +
      '<div class="lv-list">' + window.LiveCard.card(m, C.now()) + "</div></div>";
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
    var x = dlg.querySelector(".pr-x"); if (x) x.focus();
  }
  function team(side) { var t = B.byId(side.id); return t ? t.name : side.n; }
  view.addEventListener("click", function (e) { var b = e.target.closest && e.target.closest("button.recap"); if (b) recap(b.getAttribute("data-k")); });
  function completed(done) {
    var list = done.slice().sort(function (a, b) { return b.e - a.e; });
    list.forEach(function (m) { recaps[m.k] = m; });
    if (!list.length) return "<h2>Completed</h2><p class=\"muted\">No completed matches yet.</p>";
    return "<h2>Completed</h2><ul class=\"sched done\">" + list.map(function (m) {
      var w1 = m.w === 1, w2 = m.w === 2;
      return '<li><span class="when">' + esc(C.day(m.e).split(",")[0] + " " + C.clock(m.s)) + '</span><span class="stg">' + esc(m.label === "Exhibition" ? "Exhibition" : [m.comp, m.stage].filter(Boolean).join(" · ")) + "</span>" +
        '<span class="tm' + (w1 ? " won" : "") + '">' + tl(m.t1.id) + '</span><span class="vs"><b>' + m.wins[0] + "–" + m.wins[1] + '</b></span><span class="tm' + (w2 ? " won" : "") + '">' + tl(m.t2.id) + "</span>" +
        '<span class="res"><button type="button" class="pill recap" data-k="' + esc(m.k) + '">Recap</button></span></li>';
    }).join("") + "</ul>";
  }
  function render(sched, done) {
    var byK = {}; done.forEach(function (m) { byK[m.k] = m; });
    var ms = (sched && sched.matches) || [], fol = B.followed && B.followed();
    var top = completed(done);
    done = done.filter(function (m) { return m.label !== "Exhibition"; });
    byK = {}; done.forEach(function (m) { byK[m.k] = m; });
    if (!ms.length) { view.innerHTML = top + "<h2>Schedule</h2><p class=\"muted\">No matches are scheduled yet.</p>"; return; }
    var days = [], cur = null;
    ms.forEach(function (m) { var d = C.day(m.s); if (!cur || cur.d !== d) { cur = { d: d, ms: [] }; days.push(cur); } cur.ms.push(m); });
    view.innerHTML = top + "<h2>Schedule</h2><p class=\"muted\">Times are in your time zone. Team 1 (listed first) is the higher seed.</p>" + days.map(function (d) {
      return '<section class="day"><h3>' + esc(d.d) + '</h3><ul class="sched">' + d.ms.map(function (m) {
        var r = byK[m.k], f = fol && (fol === m.t1 || fol === m.t2);
        var res = r ? '<span class="res"><b>' + r.wins[0] + "–" + r.wins[1] + "</b> <span class=\"muted\">(" + r.m.map(function (x) { return esc(x.map) + " " + x.sc[0] + "–" + x.sc[1]; }).join(", ") + ")</span></span>"
          : m.s <= C.now() ? '<a class="res" href="live.html">Live now</a>' : '<span class="res muted">Best of ' + m.bo + "</span>";
        var w1 = r && r.w === 1, w2 = r && r.w === 2;
        return '<li class="' + (f ? "followed-card" : "") + '"><span class="when">' + esc(C.clock(m.s)) + '</span><span class="stg">' + esc([m.comp, m.stage].filter(Boolean).join(" · ")) + "</span>" +
          '<span class="tm' + (w1 ? " won" : "") + '">' + tl(m.t1) + '</span><span class="vs">vs</span><span class="tm' + (w2 ? " won" : "") + '">' + tl(m.t2) + "</span>" + res + "</li>";
      }).join("") + "</ul></section>";
    }).join("");
  }
  B.ready.then(function () { return C.playersReady; }).then(function () { return Promise.all([C.getJson("data/schedule.json"), C.finished(true)]); }).then(function (r) {
    render(r[0], r[1]);
    window.addEventListener("prefs", function () { render(r[0], r[1]); });
  });
})();
