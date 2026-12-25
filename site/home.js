// Home: a countdown to the Saturnalia Showdown, and every team in the sim as it joins (from the Teams tab and Rosters).
(function () {
  "use strict";
  var C = window.Common, B = window.Brand, esc = C.esc;
  var EVENT_START = Date.UTC(2026, 11, 22, 5), EVENT_END = Date.UTC(2026, 11, 24, 5); // Dec 22-23, Eastern
  var cd = document.getElementById("countdown"), teamsBox = document.getElementById("teams"), start = EVENT_START, known = false, over = false, kicker = document.getElementById("ev-kicker");

  function tick() {
    var t = C.now(), d = start - t;
    if (over || t >= EVENT_END) { kicker.textContent = "Latest event"; cd.innerHTML = '<span class="cd-done">The Showdown is over. See the <a href="schedule.html">results</a>.</span>'; return; }
    kicker.textContent = d <= 0 ? "On now" : "Next event";
    if (d <= 0) { cd.innerHTML = '<a class="btn" href="live.html">🔴 The Showdown is on: watch live</a>'; return; }
    var s = Math.floor(d / 1000), parts = [[Math.floor(s / 86400), "days"], [Math.floor(s / 3600) % 24, "hours"], [Math.floor(s / 60) % 60, "minutes"], [s % 60, "seconds"]];
    cd.innerHTML = parts.map(function (p) { return '<div class="cd-unit"><b>' + p[0] + "</b><span>" + (p[0] === 1 ? p[1].slice(0, -1) : p[1]) + "</span></div>"; }).join("") +
      '<p class="cd-at muted">' + (known ? "First match " + esc(C.when(start)) : "Counting down to the start of Tue, Dec 22 (Eastern). Match times come with the schedule.") + "</p>";
  }

  function teams(r, brand) {
    var ts = ((brand && brand.teams) || []).filter(function (t) { return !t.national; }).map(function (t) { return B.byId(t.id) || t; }), byId = {};
    ((r && r.teams) || []).forEach(function (t) { byId[t.id] = t; });
    if (!ts.length) ts = ((r && r.teams) || []).map(function (t) { return B.byId(t.id) || { id: t.id, name: t.id }; });
    if (!ts.length) { teamsBox.innerHTML = '<p class="muted">No teams yet. Be the first: sign up above.</p>'; return; }
    teamsBox.innerHTML = '<p class="muted small">' + ts.length + (ts.length === 1 ? " team has" : " teams have") + ' joined. <a href="rosters.html">See every roster</a>.</p><ul class="tgrid">' + ts.map(function (t) {
      var n = byId[t.id] ? byId[t.id].players.length : 0, mk = B.mark(t.id);
      return '<li style="' + B.cardStyle(t.id) + '"><span class="tn">' + (mk ? mk + " " : "") + esc(t.name) + '</span><span class="tm">Manager: ' + esc(t.manager || "–") + " · " + n + "/5 players</span></li>";
    }).join("") + "</ul>";
  }

  B.ready.then(function () { return Promise.all([C.getJson("data/schedule.json"), C.getJson("rosters.json"), C.getJson("branding.json"), C.getJson("data/saturnalia.json")]); }).then(function (r) {
    // Count down to the first official match of the event once it is on the Schedule tab.
    var first = ((r[0] && r[0].matches) || []).map(function (m) { return m.s; }).filter(function (s) { return s >= EVENT_START - 86400000 && s < EVENT_END; }).sort()[0];
    if (first) { start = first; known = true; }
    // Over as soon as the grand final has a winner.
    var rounds = r[3] && r[3].rounds; over = !!(rounds && rounds[rounds.length - 1].matches[0].w);
    tick(); setInterval(tick, 1000);
    teams(r[1], r[2]); window.addEventListener("prefs", function () { teams(r[1], r[2]); });
  });
})();
