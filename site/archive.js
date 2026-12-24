// The Archive page (Peridot 12/24): every finished event, newest first (data/archive.json, from the frozen files in
// data/archive): champion, prizes, most played map and comp, final placings with the rosters at the start of the event, the
// seeding table, and every match with its map scores and MVP. One event shows at a time; pills pick it (?event=<id>).
(function () {
  "use strict";
  var C = window.Common, B = window.Brand, esc = C.esc, view = document.getElementById("view"), events = null, pick = new URLSearchParams(location.search).get("event") || "";

  function team(e, id) { return e.teams.filter(function (t) { return t.id === id; })[0]; }
  function tl(e, id) { var mk = B.mark(id); return (mk ? mk + " " : "") + (B.colorblind() ? '<span class="abbr">' + esc(id) + "</span> " : "") + C.teamName(id, team(e, id).n); }
  // On the champion and runner-up cards a phone has room for the full name, so no code there.
  function full(e, id) { var t = B.byId(id), mk = B.mark(id); return (mk ? mk + " " : "") + esc(t ? t.name : team(e, id).n); }
  function rec(p) { return p[0] + "–" + p[1]; }
  function diff(p) { var d = p[0] - p[1]; return d > 0 ? "+" + d : d < 0 ? "−" + -d : "0"; }
  function mine(id) { return id === (B.followed && B.followed()) ? ' class="followed"' : ""; }
  function mgr(t) { return t.mgr === "NPC" ? '<span class="muted">NPC</span>' : esc(t.mgr); }
  function chips(c) { return '<span class="ar-comp">' + c.agents.map(function (a) { return C.agentChip(a); }).join("") + "</span>"; }
  function range(p) { return p[0] === p[1] ? String(p[0]) : p[0] + "–" + p[1]; }
  function year(ms) { return new Date(ms).getFullYear(); }
  function fold(title, note, body, open) { return '<details class="mday"' + (open ? " open" : "") + "><summary><b>" + title + "</b>" + (note ? " · " + note : "") + "</summary>" + body + "</details>"; }

  function top(e) {
    var by = function (n) { return e.teams.filter(function (t) { return t.place[0] === n && t.place[1] === n; })[0]; }, w = by(1), l = by(2);
    var gf = e.matches[e.matches.length - 1], flip = gf.t1 !== w.id, d1 = C.day(e.matches[0].s), d2 = C.day(gf.s), maps = e.maps.reduce(function (n, m) { return n + m.n; }, 0);
    var most = e.maps.filter(function (m) { return m.n === e.maps[0].n; });
    var who = function (t) { return "Seed " + t.seed + " · " + (t.mgr === "NPC" ? "NPC team" : "Manager: " + esc(t.mgr)); };
    return "<h2 class='ev'>" + esc(e.icon) + " " + esc(e.name) + '</h2><p class="muted">' + esc(d1 === d2 ? d1 : d1 + " – " + d2) + ", " + year(gf.s) + '</p><p class="ar-format">' + esc(e.format) + "</p>" +
      '<div class="ar-facts">' +
      '<div class="prize"><h3>🏆 Champion</h3><p><b>' + full(e, w.id) + '</b></p><p class="muted">' + who(w) + '</p><p class="muted">Won the grand final ' + (flip ? gf.wins[1] + "–" + gf.wins[0] : gf.wins[0] + "–" + gf.wins[1]) + "</p></div>" +
      '<div class="prize"><h3>🥈 Runner-up</h3><p><b>' + full(e, l.id) + '</b></p><p class="muted">' + who(l) + "</p></div>" +
      '<div class="prize"><h3>🗺️ Most played map</h3><p><b>' + most.map(function (m) { return esc(m.map); }).join(", ") + '</b></p><p class="muted">' + most[0].n + " of " + maps + " maps</p></div>" +
      '<div class="prize wide"><h3>🧩 Most played comp</h3>' + e.comps.map(chips).join("") + '<p class="muted">Played ' + e.comps[0].used + " times" + (e.comps.length === 1 ? ", won " + e.comps[0].won : " each") + ". Counts each team’s comp on each map.</p></div>" +
      "</div>" + (e.prizes.length ? '<section class="prizes" aria-label="Prizes">' + e.prizes.map(function (p) { return '<div class="prize"><h3>' + esc(p[0]) + "</h3><p>" + esc(p[1]) + "</p></div>"; }).join("") + "</section>" : "");
  }

  function placings(e) {
    var ts = e.teams.slice().sort(function (a, b) { return a.place[0] - b.place[0] || a.seed - b.seed; });
    return '<div class="hscroll"><table class="seeds ar-ros"><thead><tr><th>Place</th><th class="l">Team</th><th>Seed</th><th class="l mg">Manager</th><th class="l">Players</th></tr></thead><tbody>' +
      ts.map(function (t) { return "<tr" + mine(t.id) + '><td class="sd">' + range(t.place) + '</td><td class="l">' + tl(e, t.id) + '<span class="mg-m">' + mgr(t) + "</span></td><td>" + t.seed + '</td><td class="l mg">' + mgr(t) + '</td><td class="l pl">' + t.players.map(function (p) { return "<span>" + C.pname(p) + "</span>"; }).join("") + "</td></tr>"; }).join("") + "</tbody></table></div>";
  }
  function seeding(e) {
    return '<div class="hscroll"><table class="seeds"><thead><tr><th>Seed</th><th class="l">Team</th><th>Series</th><th>Maps</th><th>Map diff</th><th>Rounds</th><th>Round diff</th></tr></thead><tbody>' +
      e.teams.map(function (t) { return "<tr" + mine(t.id) + '><td class="sd">' + t.seed + '</td><td class="l">' + tl(e, t.id) + "</td><td>" + rec(t.series) + "</td><td>" + rec(t.maps) + "</td><td>" + diff(t.maps) + "</td><td>" + rec(t.rounds) + "</td><td>" + diff(t.rounds) + "</td></tr>"; }).join("") + "</tbody></table></div>";
  }
  function match(e, m) {
    var w = m.wins[0] > m.wins[1] ? 1 : 2, f = B.followed && B.followed();
    return '<li class="ar-m' + (f && (m.t1 === f || m.t2 === f) ? " mine" : "") + '"><div class="ar-line"><span class="a' + (w === 1 ? " won" : "") + '">' + tl(e, m.t1) + '</span><b class="sc">' + rec(m.wins) + '</b><span class="b' + (w === 2 ? " won" : "") + '">' + tl(e, m.t2) + "</span>" + C.recapLink(m.k, m.t1, m.t2) + "</div>" +
      '<div class="ar-sub"><span class="muted">' + esc(C.when(m.s)) + "</span>" + m.maps.map(function (x) { return '<span class="hmap">' + esc(x[0]) + " " + x[1] + "–" + x[2] + "</span>"; }).join("") + '<span class="mvp">⭐ MVP ' + C.pname(m.mvp) + " " + m.r.toFixed(2) + "</span></div></li>";
  }
  function matches(e) {
    var stages = [];
    e.matches.forEach(function (m) { var g = stages.filter(function (x) { return x.name === m.stage; })[0]; if (!g) stages.push(g = { name: m.stage, ms: [] }); g.ms.push(m); });
    // The final first, back to the first seeding round; only the last rounds start open.
    return stages.reverse().map(function (g) { return fold(esc(g.name), g.ms.length + (g.ms.length === 1 ? " match" : " matches"), '<ul class="ar-ms">' + g.ms.map(function (m) { return match(e, m); }).join("") + "</ul>", g.ms.length <= 4); }).join("");
  }
  function maps(e) {
    return '<div class="hscroll"><table class="seeds ar-maps"><thead><tr><th class="l">Map</th><th>Played</th><th class="l">Most played comp</th><th>Times</th></tr></thead><tbody>' +
      e.maps.map(function (m) { return '<tr><td class="l">' + esc(m.map) + "</td><td>" + m.n + '</td><td class="l">' + m.comps.map(chips).join("") + "</td><td>" + m.comps[0].used + (m.comps.length > 1 ? " each" : "") + "</td></tr>"; }).join("") + "</tbody></table></div>";
  }

  function render() {
    if (!events.length) { view.innerHTML = '<h2>Archive</h2><p class="muted">No event has finished yet. Each one is added here when it is over.</p>'; return; }
    var e = events.filter(function (x) { return x.id === pick; })[0] || events[0], was = {};
    Array.prototype.forEach.call(view.querySelectorAll("details"), function (d, i) { was[i] = d.open; });
    view.innerHTML = '<div class="offs arch"><h2>Archive</h2>' +
      (events.length > 1 ? '<div class="views" role="group" aria-label="Event">' + events.map(function (x) { return '<button type="button" class="pill' + (x === e ? " on" : "") + '" aria-pressed="' + (x === e) + '" data-event="' + esc(x.id) + '">' + esc(x.icon + " " + x.name) + "</button>"; }).join("") + "</div>" : "") +
      top(e) +
      "<h2>Final placings and starting rosters</h2>" + '<p class="muted small">Rosters are from the start of the event, with players’ current names.</p>' + placings(e) +
      "<h2>Matches</h2>" + '<p class="muted small">Times are in your time zone. The number after the MVP is their average R rating for the match.</p>' + matches(e) +
      "<h2>Seeding table</h2>" + fold("Seeds and seeding results", e.teams.length + " teams", seeding(e), false) +
      "<h2>Maps and comps</h2>" + maps(e) + "</div>";
    Array.prototype.forEach.call(view.querySelectorAll("details"), function (d, i) { if (was[i] !== undefined) d.open = was[i]; });
  }
  view.addEventListener("click", function (ev) {
    var b = ev.target.closest && ev.target.closest("[data-event]"); if (!b) return;
    pick = b.getAttribute("data-event"); history.replaceState(null, "", "?event=" + encodeURIComponent(pick));
    view.innerHTML = ""; render(); view.querySelector('[aria-pressed="true"]').focus();
  });
  Promise.all([C.getJson("data/archive.json"), B.ready, C.playersReady]).then(function (r) {
    if (!r[0]) { view.innerHTML = '<h2>Archive</h2><p class="muted">The archive could not be loaded. Try again in a few minutes.</p>'; return; }
    events = r[0].events; render(); window.addEventListener("prefs", render);
  });
})();
