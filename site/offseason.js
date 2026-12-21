// OFF//SEASON: events outside the league season. First one, the Saturnalia Showdown: prizes, the seeding table and the 12/23 bracket (data/saturnalia.json, made by src/saturnalia.ts
// from finished matches only). Human teams appear once all their seeding matches are done, NPC teams once theirs are.
(function () {
  "use strict";
  var C = window.Common, B = window.Brand, esc = C.esc, view = document.getElementById("view"), data = null, sig = "";
  function name(id) { var t = B.byId(id); return t ? t.name : id; }
  function tl(id) { var mk = B.mark(id); return (mk ? mk + " " : "") + (B.colorblind() ? '<span class="abbr">' + esc(id) + "</span> " : "") + esc(name(id)); }
  function diff(a, b) { var d = a - b; return d > 0 ? "+" + d : d < 0 ? "−" + -d : "0"; }

  var PRIZES = '<section class="prizes" aria-label="Prizes">' +
    '<div class="prize"><h3>🥇 Grand Prize</h3><p>Choose first in the Olympics nation draft, then decide with the commissioner how the draft order is chosen.</p></div>' +
    '<div class="prize"><h3>🥈 Second Prize</h3><p>Choose second in the Olympics nation draft.</p></div></section>';

  function seeding(d) {
    var h = d.human, n = d.npc, fol = B.followed && B.followed();
    if (!h.done) return '<p class="wait">The seeding table appears once every human team has played its seeding matches. <b>' + h.played + " of " + h.total + "</b> are finished.</p>";
    var row = function (r) {
      return '<tr class="' + (r.id === fol ? "followed" : "") + '"><td class="sd">' + r.seed + '</td><td class="l">' + tl(r.id) + "</td><td>" + r.w + "–" + r.l + "</td><td>" + r.mw + "–" + r.ml + "</td><td>" + diff(r.mw, r.ml) + "</td><td>" + r.rw + "–" + r.rl + "</td><td>" + diff(r.rw, r.rl) + "</td></tr>";
    };
    return '<div class="hscroll"><table class="seeds"><thead><tr><th>Seed</th><th class="l">Team</th><th>Series</th><th>Maps</th><th>Map diff</th><th>Rounds</th><th>Round diff</th></tr></thead><tbody>' +
      h.rows.concat(n.rows).map(row).join("") + "</tbody></table></div>" +
      '<p class="muted small">Ranked by series wins, then map diff, then round diff. Human teams still level are split by exhibition win %, NPC teams by a random draw.' + tied(h.rows) +
      (n.done || !n.total ? "" : " Seeds " + (h.rows.length + 1) + " to 32 go to the NPC teams once their seeding matches are finished (" + n.played + " of " + n.total + " so far).") + "</p>";
  }

  function tied(rows) {
    var t = rows.filter(function (r) { return r.exh !== undefined; });
    return t.length ? " Exhibition win % decided: " + t.map(function (r) { return esc(name(r.id)) + " " + (100 * r.exh).toFixed(1) + "%"; }).join(", ") + "." : "";
  }

  function side(s, m, i, fol, prev) {
    var won = m.w === i + 1, lost = m.w && !won;
    var who = s.id ? tl(s.id) : '<span class="tbd">' + (s.seed ? "Seed " + s.seed : prev) + "</span>";
    return '<div class="side' + (won ? " won" : lost ? " lost" : "") + (s.id && s.id === fol ? " mine" : "") + '"><span class="sd">' + (s.id && s.seed ? s.seed : "") + '</span><span class="tn"' + (s.id ? ' title="' + esc(name(s.id)) + '"' : "") + ">" + who + "</span>" +
      (m.wins ? '<span class="sc">' + m.wins[i] + "</span>" : "") + "</div>";
  }
  function bracket(d) {
    if (!d.rounds) return '<p class="wait">The bracket appears once every human team has played its seeding matches.</p>';
    var fol = B.followed && B.followed(), t = C.now(), day = 0;
    var cols = d.rounds.map(function (r, ri) {
      return '<section class="round" aria-label="' + esc(r.name) + '"><h3>' + esc(r.name) + ' <span class="muted">Bo' + r.matches[0].bo + '</span></h3><div class="ms">' + r.matches.map(function (m) {
        var live = !m.w && m.a.id && m.b.id && m.s <= t;
        var when = esc(C.clock(m.s)) + (m.w ? " · Final" : live ? ' · <a href="live.html">Live now</a>' : "");
        return '<div class="mwrap"><div class="match' + (live ? " live" : "") + '"><div class="when">' + when + "</div>" + side(m.a, m, 0, fol, "TBD") + side(m.b, m, 1, fol, "TBD") + "</div></div>";
      }).join("") + "</div></section>";
    });
    day = d.rounds[0].matches[0].s;
    var gf = d.rounds[d.rounds.length - 1].matches[0], top = "";
    if (gf.w) { var w = gf.w === 1 ? gf.a : gf.b, l = gf.w === 1 ? gf.b : gf.a; top = '<p class="champ" style="' + B.cardStyle(w.id) + '">🏆 ' + tl(w.id) + " won the Saturnalia Showdown. Runner-up: " + tl(l.id) + ".</p>"; }
    return top + '<p class="muted small">' + esc(C.day(day)) + ". Single elimination. Times are in your time zone.<span class='swipe'> Swipe sideways for the later rounds.</span></p>" +
      '<div class="hscroll brk" tabindex="0" role="region" aria-label="Bracket"><div class="bracket">' + cols.join("") + "</div></div>";
  }

  function render() {
    var box = view.querySelector(".brk"), x = box ? box.scrollLeft : 0;
    view.innerHTML = '<h2 class="sect">OFF//SEASON</h2><h2 class="ev">❄️ Saturnalia Showdown</h2>' + PRIZES +
      (data && data.human ? "<h2>Saturnalia Showdown Seeding</h2>" + seeding(data) + "<h2>Main Event bracket</h2>" + bracket(data) : '<p class="wait">The seeding matches are not on the schedule yet.</p>');
    box = view.querySelector(".brk"); if (box) box.scrollLeft = x;
  }
  function load() {
    return C.getJson("data/saturnalia.json").then(function (d) {
      if (d) data = d;
      // Redraw only when something changed or a match may have gone live.
      var s = JSON.stringify([data && data.human, data && data.npc, data && data.rounds, Math.floor(C.now() / 300000)]);
      if (s !== sig) { sig = s; render(); }
    });
  }
  B.ready.then(load).then(function () { window.addEventListener("prefs", render); window.addEventListener("logos", render); setInterval(load, 60000); });
})();
