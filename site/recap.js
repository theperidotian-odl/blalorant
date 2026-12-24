// One finished match, at its own address (recap.html?m=<match id>), so a Discord post or a message can link straight to it
// (design bible, Peridot 12/23; it replaced the pop-up on Schedule). The same card as on Live, once the match is over.
// A match that isn't over yet never shows its result here.
(function () {
  "use strict";
  var C = window.Common, B = window.Brand, esc = C.esc, view = document.getElementById("view");
  var k = new URLSearchParams(location.search).get("m") || "", back = '<p class="rc-back"><a href="schedule.html">← Schedule</a></p>';
  function name(side) { var t = B.byId(side.id); return t ? t.name : side.n; }

  // An official match is in the results (or, just finished, in the live data); an exhibition is in its day's file.
  function find() {
    return C.finished(true).then(function (ms) {
      var m = ms.filter(function (x) { return x.k === k; })[0], d = /^EXH-(\d{4}-\d{2}-\d{2})T/.exec(k);
      if (m || !d) return m;
      return Promise.all([d[1], "recent"].map(function (f) { return C.getJson("data/exh/" + f + ".json"); })).then(function (r) {
        return r.reduce(function (a, j) { return a.concat((j && j.matches) || []); }, []).filter(function (x) { return x.k === k && x.e <= C.now(); })[0];
      });
    });
  }
  function missing() {
    return Promise.all([C.getJson("data/schedule.json"), C.live()]).then(function (r) {
      var all = ((r[0] && r[0].matches) || []).concat(r[1].matches || []), s = all.filter(function (m) { return m.k === k; })[0];
      view.innerHTML = back + (!s ? '<h2>Match not found</h2><p class="muted">No finished match has this address.</p>'
        : s.s <= C.now() ? '<h2>This match is being played</h2><p class="muted">Its recap appears here when it ends. <a href="live.html">Watch it live</a>.</p>'
        : '<h2>This match hasn\u2019t been played yet</h2><p class="muted">It starts ' + esc(C.when(s.s)) + ". Its recap appears here when it ends.</p>");
    });
  }
  function render(m) {
    var title = name(m.t1) + " " + m.wins[0] + "–" + m.wins[1] + " " + name(m.t2), h1 = document.querySelector("h1.site-title");
    document.title = title + " · " + (h1 ? h1.textContent : "Blalorant");
    // Commissioner only (Peridot 12/22): 🎲 shows what every player rolled on each map.
    var rr = C.rollsFor(k), old = view.querySelector(".recap-rolls"), open = !!old && !old.hidden;
    view.innerHTML = back + '<div class="rc-head"><h2>' + esc(title) + "</h2>" +
      (rr ? '<button type="button" class="pill dice" data-dice aria-expanded="' + open + '" title="What every player rolled">🎲 Rolls</button>' : "") + "</div>" +
      (rr ? '<div class="recap-rolls"' + (open ? "" : " hidden") + ">" + (!rr.length ? '<p class="muted">Not recorded yet: rolls appear within a few minutes of a match finishing.</p>' : !rr[0][2] ? '<p class="muted">' + esc(rr[0][4]) + "</p>" : C.rollGrid(rr, B.mark)) + "</div>" : "") +
      '<div class="lv-list">' + window.LiveCard.card(m, C.now()) + "</div>";
  }
  view.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-dice]"); if (!b) return;
    var box = view.querySelector(".recap-rolls"); box.hidden = !box.hidden; b.setAttribute("aria-expanded", String(!box.hidden));
  });
  B.ready.then(function () { return C.playersReady; }).then(find).then(function (m) {
    if (!m) return missing();
    render(m); window.addEventListener("prefs", function () { render(m); });
  });
})();
