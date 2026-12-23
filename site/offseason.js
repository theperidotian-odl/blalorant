// OFF//SEASON, a view on the Schedule page (schedule.js draws it): events outside the league season. First one, the Saturnalia Showdown: prizes, the seeding table and the 12/23 bracket (data/saturnalia.json, made by src/saturnalia.ts
// from finished matches only). The table is live standings; the bracket names a group's teams once its seeding matches are done.
(function () {
  "use strict";
  var C = window.Common, B = window.Brand, esc = C.esc, data = null;
  function name(id) { var t = B.byId(id); return t ? t.name : id; }
  function tl(id) { var mk = B.mark(id); return (mk ? mk + " " : "") + (B.colorblind() ? '<span class="abbr">' + esc(id) + "</span> " : "") + esc(name(id)); }
  function diff(a, b) { var d = a - b; return d > 0 ? "+" + d : d < 0 ? "−" + -d : "0"; }

  var PRIZES = '<section class="prizes" aria-label="Prizes">' +
    '<div class="prize"><h3>🥇 Grand Prize</h3><p>Choose first in the Olympics nation draft, then decide with the commissioner how the draft order is chosen.</p></div>' +
    '<div class="prize"><h3>🥈 Second Prize</h3><p>Choose second in the Olympics nation draft.</p></div></section>';

  function seeding(d) {
    var h = d.human, n = d.npc, fol = B.followed && B.followed();
    var row = function (r) {
      return '<tr class="' + (r.id === fol ? "followed" : "") + '"><td class="sd">' + r.seed + '</td><td class="l">' + tl(r.id) + "</td><td>" + r.w + "–" + r.l + "</td><td>" + r.mw + "–" + r.ml + "</td><td>" + diff(r.mw, r.ml) + "</td><td>" + r.rw + "–" + r.rl + "</td><td>" + diff(r.rw, r.rl) + "</td></tr>";
    };
    // One heading row per group: final, or provisional with how many matches are in.
    var part = function (label, g) {
      return g.rows.length ? '<tr class="grp"><td class="l" colspan="7"><b>' + label + "</b> · " + (g.done ? "final" : "provisional, " + g.played + " of " + g.total + " matches finished") + "</td></tr>" + g.rows.map(row).join("") : "";
    };
    return '<div class="hscroll"><table class="seeds"><thead><tr><th>Seed</th><th class="l">Team</th><th>Series</th><th>Maps</th><th>Map diff</th><th>Rounds</th><th>Round diff</th></tr></thead><tbody>' +
      part("Human teams", h) + part("NPC teams", n) + "</tbody></table></div>" +
      '<p class="muted small">' + (h.done && n.done ? "" : "Live standings: they update a few minutes after each match finishes, and seeds are provisional until a group has played all its matches. ") +
      "Ranked by series wins, then map diff, then round diff. Human teams still level are split by exhibition win %, NPC teams by a random draw." + (h.done ? tied(h.rows) : "") + "</p>";
  }

  function tied(rows) {
    var t = rows.filter(function (r) { return r.exh !== undefined; });
    return t.length ? " Exhibition win % decided: " + t.map(function (r) { return esc(name(r.id)) + " " + (100 * r.exh).toFixed(1) + "%" + (r.noExh ? " (no exhibitions played)" : ""); }).join(", ") + "." : "";
  }

  // A place in the bracket: the team, or the seed or the match it comes from while the team isn't known.
  function place(s) { return s.id ? tl(s.id) : '<span class="tbd">' + (s.seed ? "Seed " + s.seed : s.from ? "Winner of match " + s.from : "TBD") + "</span>"; }

  // ---- The two full schedules (Peridot 12/21): every match with its time, by round; scores and Recaps as they finish ----
  // m: { k, s, bo, n (bracket match number), a, b (places) }
  function srow(m, res, fol) {
    var r = res[m.k], x = r && m.a.id && r.t1.id !== m.a.id ? 1 : 0, w = r ? (r.w - 1 === x ? 1 : 2) : 0;
    var live = !r && m.a.id && m.b.id && m.s <= C.now();
    var act = r ? '<button type="button" class="pill recap" data-k="' + esc(m.k) + '">Recap</button>' : live ? '<a class="pill livenow" href="live.html">Live now</a>' : '<span class="muted">Bo' + m.bo + "</span>";
    var seed = function (s) { return m.n && s.id && s.seed ? ' <span class="sn">' + s.seed + "</span> " : ""; };
    return '<tr class="' + (fol && (m.a.id === fol || m.b.id === fol) ? "mine" : "") + '"><td class="st">' + esc(C.clock(m.s)) + (m.n ? '<span class="mn">Match ' + m.n + "</span>" : "") + "</td>" +
      '<td class="t1' + (w === 1 ? " won" : "") + '">' + seed(m.a) + place(m.a) + '</td><td class="sc">' + (r ? "<b>" + r.wins[x] + "–" + r.wins[1 - x] + "</b>" : '<span class="muted">vs</span>') +
      '</td><td class="t2' + (w === 2 ? " won" : "") + '">' + seed(m.b) + place(m.b) + '</td><td class="act">' + act + "</td></tr>";
  }
  function lists(groups, res) {
    var fol = B.followed && B.followed();
    return '<p class="muted small">' + esc(C.day(groups[0].ms[0].s)) + ". Times are in your time zone.</p>" + '<div class="slists">' + groups.map(function (g) {
      return '<details class="mday" open><summary><b>' + esc(g.name) + "</b> · " + g.ms.length + (g.ms.length === 1 ? " match" : " matches") + '</summary><div class="hscroll"><table class="slist"><tbody>' +
        g.ms.map(function (m) { return srow(m, res, fol); }).join("") + "</tbody></table></div></details>";
    }).join("") + "</div>";
  }
  function seedingSchedule(ctx) {
    var groups = [];
    ctx.ms.filter(function (m) { return m.comp === "Saturnalia Showdown" && /seeding/i.test(m.stage); }).forEach(function (m) {
      var g = groups.filter(function (x) { return x.name === m.stage; })[0];
      if (!g) groups.push(g = { name: m.stage, ms: [] });
      g.ms.push({ k: m.k, s: m.s, bo: m.bo, a: { id: m.t1 }, b: { id: m.t2 } });
    });
    return groups.length ? "<h2>Seeding schedule</h2>" + lists(groups, ctx.res) : "";
  }
  function bracketSchedule(d, ctx) {
    if (!d.rounds) return "";
    return "<h2>Main Event schedule</h2>" + lists(d.rounds.map(function (r) { return { name: r.name, ms: r.matches.slice().sort(function (a, b) { return a.n - b.n; }) }; }), ctx.res);
  }

  function side(s, m, i, fol) {
    var won = m.w === i + 1, lost = m.w && !won, st = s.id ? B.rowStyle(s.id) : "";
    return '<div class="side' + (won ? " won" : lost ? " lost" : "") + (s.id && s.id === fol ? " mine" : "") + (st ? " tc" : "") + '"' + (st ? ' style="' + st + '"' : "") + '><span class="sd">' + (s.id && s.seed ? s.seed : "") + '</span><span class="tn"' + (s.id ? ' title="' + esc(name(s.id)) + '"' : "") + ">" + place(s) + "</span>" +
      (m.wins ? '<span class="sc">' + m.wins[i] + "</span>" : "") + "</div>";
  }
  // The bracket itself. On the Live page (onLive) "Live now" is plain text, since the match is already on that page.
  function grid(d, onLive) {
    var fol = B.followed && B.followed(), t = C.now();
    var cols = d.rounds.map(function (r, ri) {
      return '<section class="round" aria-label="' + esc(r.name) + '"><h3>' + esc(r.name) + ' <span class="muted">Bo' + r.matches[0].bo + '</span></h3><div class="ms">' + r.matches.map(function (m) {
        var live = !m.w && m.a.id && m.b.id && m.s <= t;
        var when = "Match " + m.n + " · " + esc(C.clock(m.s)) + (m.w ? " · Final" : live ? (onLive ? " · <b>Live now</b>" : ' · <a href="live.html">Live now</a>') : "");
        return '<div class="mwrap"><div class="match' + (live ? " live" : "") + '"><div class="when">' + when + "</div>" + side(m.a, m, 0, fol) + side(m.b, m, 1, fol) + "</div></div>";
      }).join("") + "</div></section>";
    });
    return '<div class="hscroll brk" tabindex="0" role="region" aria-label="Bracket"><div class="bracket">' + cols.join("") + "</div></div>";
  }
  function champion(d) {
    var gf = d.rounds[d.rounds.length - 1].matches[0];
    if (!gf.w) return "";
    var w = gf.w === 1 ? gf.a : gf.b, l = gf.w === 1 ? gf.b : gf.a; 
    return '<p class="champ" style="' + B.cardStyle(w.id) + '">🏆 ' + tl(w.id) + " won the Saturnalia Showdown. Runner-up: " + tl(l.id) + ".</p>";
  }
  function bracket(d) {
    if (!d.rounds) return '<p class="wait">The bracket needs 32 teams on the seeding schedule.</p>';
    return champion(d) + '<p class="muted small">' + esc(C.day(d.rounds[0].matches[0].s)) + ". Single elimination. Human teams take their places once their seeding matches are finished, NPC teams once theirs are. Times are in your time zone.<span class='swipe'> Swipe sideways for the later rounds.</span></p>" + grid(d, false);
  }

  // ---- A copy of the bracket at the top of the Live page (Peridot 12/23), with a button that hides it; the choice is kept
  // on this device. It sits in a box that scrolls both ways and opens at the match being played, so the live matches stay
  // close below. It leaves the page AFTER ms after the grand final starts.
  var HKEY = "blalorant.hidebracket", AFTER = 6 * 3600000, hiddenNow = null;
  function hidden() { if (hiddenNow === null) { try { hiddenNow = localStorage.getItem(HKEY) === "1"; } catch (e) { hiddenNow = false; } } return hiddenNow; }
  function livePanel(el) {
    var last = "", placed = false;
    function toCurrent(box) {
      var all = box.querySelectorAll(".match"), i = 0, list = [];
      data.rounds.forEach(function (r) { r.matches.forEach(function (m) { list.push({ m: m, el: all[i++] }); }); });
      var open = list.filter(function (x) { return !x.m.w; }).sort(function (a, b) { return a.m.n - b.m.n; })[0] || list[list.length - 1];
      var b = box.getBoundingClientRect(), r = open.el.getBoundingClientRect();
      box.scrollLeft += r.left - b.left - 12; box.scrollTop += r.top - b.top - 56;
    }
    function draw() {
      var gf = data && data.rounds && data.rounds[data.rounds.length - 1].matches[0];
      if (!gf || C.now() > gf.s + AFTER) { el.hidden = true; return; }
      var off = hidden();
      var h = '<div class="mehead"><h2>Main Event bracket</h2><button type="button" class="metoggle" aria-expanded="' + !off + '">' + (off ? "Show bracket" : "Hide bracket") + "</button></div>" + (off ? "" : champion(data) + grid(data, true));
      el.hidden = false;
      if (h === last) return;
      var box = el.querySelector(".brk"), at = box && [box.scrollLeft, box.scrollTop];
      el.innerHTML = last = h;
      box = el.querySelector(".brk");
      if (!box) { placed = false; return; }
      if (placed && at) { box.scrollLeft = at[0]; box.scrollTop = at[1]; } else { toCurrent(box); placed = true; }
    }
    el.addEventListener("click", function (e) {
      if (!e.target.closest(".metoggle")) return;
      hiddenNow = !hidden(); try { localStorage.setItem(HKEY, hiddenNow ? "1" : "0"); } catch (x) { /* private mode: kept for this page only */ }
      draw(); el.querySelector(".metoggle").focus();
    });
    window.addEventListener("prefs", draw);
    function refresh() { return load().catch(function () { /* keep the last bracket */ }).then(draw); }
    setInterval(refresh, 60000);
    return B.ready.then(refresh);
  }

  function html(ctx) {
    return '<div class="offs"><h2 class="ev">❄️ Saturnalia Showdown</h2>' + PRIZES +
      (data && data.human ? seedingSchedule(ctx) + "<h2>Saturnalia Showdown Seeding</h2>" + seeding(data) + bracketSchedule(data, ctx) + "<h2>Main Event bracket</h2>" + bracket(data) : '<p class="wait">The seeding matches are not on the schedule yet.</p>') + "</div>";
  }
  function load() { return C.getJson("data/saturnalia.json").then(function (d) { if (d) data = d; }); }
  window.OffSeason = { html: html, load: load, livePanel: livePanel };
})();
