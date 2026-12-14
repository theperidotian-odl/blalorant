// The schedule: every official match on the Schedule tab, day by day (in the viewer's time zone), with the result once it
// has finished (data/results.json, plus anything finished since in the live data).
(function () {
  "use strict";
  var C = window.Common, B = window.Brand, esc = C.esc, view = document.getElementById("view");
  function tl(id) { var t = B.byId(id), mk = B.mark(id), code = B.colorblind() ? '<span class="abbr">' + esc(id) + "</span> " : ""; return (mk ? mk + " " : "") + code + esc(t ? t.name : id); }
  function render(sched, done) {
    var byK = {}; done.forEach(function (m) { byK[m.k] = m; });
    var ms = (sched && sched.matches) || [], fol = B.followed && B.followed();
    if (!ms.length) { view.innerHTML = "<h2>Schedule</h2><p class=\"muted\">No matches are scheduled yet.</p>"; return; }
    var days = [], cur = null;
    ms.forEach(function (m) { var d = C.day(m.s); if (!cur || cur.d !== d) { cur = { d: d, ms: [] }; days.push(cur); } cur.ms.push(m); });
    view.innerHTML = "<h2>Schedule</h2><p class=\"muted\">Times are in your time zone. Team 1 (listed first) is the higher seed.</p>" + days.map(function (d) {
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
  B.ready.then(function () { return Promise.all([C.getJson("data/schedule.json"), C.finished(false)]); }).then(function (r) {
    render(r[0], r[1]);
    window.addEventListener("prefs", function () { render(r[0], r[1]); });
  });
})();
