// OFF//SEASON, a view on the Schedule page (schedule.js draws it): events outside the league season. The Olympics come first
// (group tables, schedules and the knockout bracket, data/olympics.json). Before them, the Saturnalia Showdown: prizes, the seeding table and the 12/23 bracket (data/saturnalia.json, made by src/saturnalia.ts
// from finished matches only). The table is live standings; the bracket names a group's teams once its seeding matches are done.
(function () {
  "use strict";
  var C = window.Common, B = window.Brand, esc = C.esc, data = null;
  function name(id) { var t = B.byId(id); return t ? t.name : id; }
  function tl(id) { var mk = B.mark(id); return (mk ? mk + " " : "") + (B.colorblind() ? '<span class="abbr">' + esc(id) + "</span> " : "") + C.teamName(id); }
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

  // ---- The two full schedules (Peridot 12/21): every match with its time, by round; scores and recap links as they finish ----
  // m: { k, s, bo, n (bracket match number), a, b (places) }
  function srow(m, res, fol) {
    var r = res[m.k], x = r && m.a.id && r.t1.id !== m.a.id ? 1 : 0, w = r ? (r.w - 1 === x ? 1 : 2) : 0;
    var live = !r && m.a.id && m.b.id && m.s <= C.now();
    var act = r ? C.recapLink(m.k, m.a.id, m.b.id) : live ? '<a class="pill livenow" href="live.html">Live now</a>' : '<span class="muted">Bo' + m.bo + "</span>";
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

  // ---- The Olympics (Peridot 12/30): group tables, the group and knockout schedules, the knockout bracket (data/olympics.json,
  // made by src/olympics.ts from finished matches only). Shown above the Saturnalia Showdown, which is now a past event. ----
  var oly = null;
  function olyPlace(s) { return s.id ? tl(s.id) : '<span class="tbd">' + esc(s.ph) + "</span>"; }
  // short: the Live page's copy, with fewer columns so the four groups stay close above the matches.
  function olyTables(d, short) {
    var fol = B.followed && B.followed(), h2h = [];
    var tables = d.groups.map(function (g) {
      g.rows.forEach(function (r) { if (r.h2h !== undefined) h2h.push(r); });
      return '<div class="hscroll"><table class="seeds oly-t"><thead><tr><th>Pos</th><th class="l">Group ' + esc(g.g) + ' <span class="gs">· ' + (g.done ? "final" : g.played + " of " + g.total + " played") + "</span></th><th>Series</th><th>Maps</th>" + (short ? "" : "<th>Map diff</th><th>Rounds</th>") + "<th>Round diff</th></tr></thead><tbody>" +
        g.rows.map(function (r) {
          return '<tr class="' + (r.id === fol ? "followed" : "") + (r.pos <= 2 ? " thru" : "") + '"><td class="sd">' + r.pos + '</td><td class="l">' + tl(r.id) + "</td><td>" + r.w + "–" + r.l + "</td><td>" + r.mw + "–" + r.ml + "</td>" + (short ? "" : "<td>" + diff(r.mw, r.ml) + "</td><td>" + r.rw + "–" + r.rl + "</td>") + "<td>" + diff(r.rw, r.rl) + "</td></tr>";
        }).join("") + "</tbody></table></div>";
    });
    if (short) return '<div class="oly-groups short">' + tables.join("") + "</div>";
    return '<div class="oly-groups">' + tables.join("") + "</div>" +
      '<p class="muted small">Top two in each group go through to the quarterfinals. Ranked by series wins, then map diff, then round diff, then head-to-head between the teams still level, then a random draw. ' +
      (d.groups.every(function (g) { return g.done; }) ? "" : "Live standings: they update a few minutes after each match finishes.") +
      (h2h.length ? " Head-to-head used: " + h2h.map(function (r) { return esc(name(r.id)) + " " + r.h2h + (r.h2h === 1 ? " win" : " wins"); }).join(", ") + "." : "") + "</p>";
  }
  // One fold per match day; open while it has matches still to play.
  function olyDays(days, res) {
    var fol = B.followed && B.followed(), t = C.now();
    return '<div class="slists">' + days.map(function (g) {
      var open = g.ms.some(function (m) { return !res[m.k] && m.s + 3 * 3600000 > t; });
      return '<details class="mday"' + (open ? " open" : "") + "><summary><b>" + esc(g.name) + "</b> · " + esc(C.day(g.ms[0].s)) + " · " + g.ms.length + (g.ms.length === 1 ? " match" : " matches") + '</summary><div class="hscroll"><table class="slist"><tbody>' +
        g.ms.map(function (m) { return olyRow(m, res, fol); }).join("") + "</tbody></table></div></details>";
    }).join("") + "</div>";
  }
  function olyRow(m, res, fol) {
    var r = res[m.k], x = r && m.a.id && r.t1.id !== m.a.id ? 1 : 0, w = r ? (r.w - 1 === x ? 1 : 2) : 0;
    var live = !r && m.a.id && m.b.id && m.s <= C.now();
    var act = r ? C.recapLink(m.k, m.a.id, m.b.id) : live ? '<a class="pill livenow" href="live.html">Live now</a>' : '<span class="muted">Bo' + m.bo + "</span>";
    return '<tr class="' + (fol && (m.a.id === fol || m.b.id === fol) ? "mine" : "") + '"><td class="st">' + esc(C.clock(m.s)) + (m.label ? '<span class="mn">' + esc(m.label) + "</span>" : "") + "</td>" +
      '<td class="t1' + (w === 1 ? " won" : "") + '">' + olyPlace(m.a) + '</td><td class="sc">' + (r ? "<b>" + r.wins[x] + "–" + r.wins[1 - x] + "</b>" : '<span class="muted">vs</span>') +
      '</td><td class="t2' + (w === 2 ? " won" : "") + '">' + olyPlace(m.b) + '</td><td class="act">' + act + "</td></tr>";
  }
  function olyGroupDays(ctx) {
    var days = [];
    ctx.ms.filter(function (m) { return m.comp === "Olympics" && /^group [a-d]\b/i.test(m.stage); }).forEach(function (m) {
      var n = (/game (\d+)/i.exec(m.stage) || [])[1], label = n ? "Group game " + n : "Group stage", d = days.filter(function (x) { return x.name === label; })[0];
      if (!d) days.push(d = { name: label, ms: [] });
      d.ms.push({ k: m.k, s: m.s, bo: m.bo, label: (/^group [a-d]/i.exec(m.stage) || [""])[0], a: { id: m.t1 }, b: { id: m.t2 } });
    });
    return days;
  }
  var MEDAL = { gold: "🥇 Gold medal match", bronze: "🥉 Bronze medal match" };
  function olyKoDays(d) {
    return d.rounds.map(function (r) {
      return { name: r.name, ms: r.matches.map(function (m) { return { k: m.k, s: m.s, bo: m.bo, label: m.medal ? MEDAL[m.medal] : "Match " + m.n, a: m.a, b: m.b }; }) };
    });
  }
  function olySide(s, m, i, fol) {
    var won = m.w === i + 1, lost = m.w && !won, st = s.id ? B.rowStyle(s.id) : "";
    return '<div class="side' + (won ? " won" : lost ? " lost" : "") + (s.id && s.id === fol ? " mine" : "") + (st ? " tc" : "") + '"' + (st ? ' style="' + st + '"' : "") + '><span class="tn"' + (s.id ? ' title="' + esc(name(s.id)) + '"' : "") + ">" + olyPlace(s) + "</span>" +
      (m.wins ? '<span class="sc">' + m.wins[i] + "</span>" : "") + "</div>";
  }
  // On the Live page (onLive) "Live now" is plain text, since the match is already on that page.
  function olyGrid(d, onLive) {
    var fol = B.followed && B.followed(), t = C.now();
    var cols = d.rounds.map(function (r) {
      // Gold above bronze.
      var ms = r.matches.slice().sort(function (a, b) { return (a.medal === "gold" ? 0 : 1) - (b.medal === "gold" ? 0 : 1); });
      return '<section class="round" aria-label="' + esc(r.name) + '"><h3>' + esc(r.name) + "</h3><div class=\"ms\">" + ms.map(function (m) {
        var live = !m.w && m.a.id && m.b.id && m.s <= t;
        var when = (m.medal ? MEDAL[m.medal] : "Match " + m.n) + " · Bo" + m.bo + " · " + esc(C.day(m.s)) + " " + esc(C.clock(m.s)) + (m.w ? " · Final" : live ? (onLive ? " · <b>Live now</b>" : ' · <a href="live.html">Live now</a>') : "");
        return '<div class="mwrap"><div class="match' + (live ? " live" : "") + (m.w ? " done" : "") + '"><div class="when">' + when + "</div>" + olySide(m.a, m, 0, fol) + olySide(m.b, m, 1, fol) + "</div></div>";
      }).join("") + "</div></section>";
    });
    return '<div class="hscroll brk" tabindex="0" role="region" aria-label="Olympics knockout bracket"><div class="bracket oly-b">' + cols.join("") + "</div></div>";
  }
  function olyPodium(d) {
    var md = d.rounds[d.rounds.length - 1].matches, g = md.filter(function (m) { return m.medal === "gold"; })[0], b = md.filter(function (m) { return m.medal === "bronze"; })[0];
    if (!g || !g.w) return "";
    var w = g.w === 1 ? g.a : g.b, l = g.w === 1 ? g.b : g.a, br = b && b.w ? (b.w === 1 ? b.a : b.b) : null;
    return '<p class="champ" style="' + B.cardStyle(w.id) + '">🥇 ' + tl(w.id) + " won Olympic gold. 🥈 " + tl(l.id) + (br ? ". 🥉 " + tl(br.id) : "") + ".</p>";
  }
  function olympicsHtml(ctx) {
    if (!oly || !oly.groups) return "";
    var gd = olyGroupDays(ctx);
    return '<div class="offs oly"><h2 class="ev">🏅 Olympics</h2>' + olyPodium(oly) +
      "<h2>Group tables</h2>" + olyTables(oly) +
      (gd.length ? "<h2>Group stage schedule</h2><p class=\"muted small\">All Bo3. Times are in your time zone.</p>" + olyDays(gd, ctx.res) : "") +
      "<h2>Knockout schedule</h2><p class=\"muted small\">Quarterfinals, semifinals and the bronze medal match are Bo3, the gold medal match Bo5. Teams take their places once their group has played all its games. Times are in your time zone.</p>" + olyDays(olyKoDays(oly), ctx.res) +
      "<h2>Knockout bracket</h2><p class=\"muted small\">Single elimination. Semifinal losers play for bronze.<span class='swipe'> Swipe sideways for the later rounds.</span></p>" + olyGrid(oly, false) + "</div>";
  }

  // ---- The Olympics at the top of the Live page (Peridot 12/31): the group tables until every group has finished, then the
  // knockout bracket, with a button that hides it (the choice is kept on this device). It sits in a box that scrolls, so the
  // live matches stay close below. It leaves the page AFTER ms after the gold medal match starts.
  var HKEY = "blalorant.hideolympics", AFTER = 6 * 3600000, hiddenNow = null;
  function hidden() { if (hiddenNow === null) { try { hiddenNow = localStorage.getItem(HKEY) === "1"; } catch (e) { hiddenNow = false; } } return hiddenNow; }
  function livePanel(el) {
    var last = "", shown = "";
    function draw() {
      var md = oly && oly.rounds && oly.rounds[oly.rounds.length - 1].matches, gold = md && md.filter(function (m) { return m.medal === "gold"; })[0];
      if (!gold || C.now() > gold.s + AFTER) { el.hidden = true; return; }
      var off = hidden(), ko = oly.groups.every(function (g) { return g.done; }), what = ko ? "bracket" : "groups";
      var h = '<div class="mehead"><h2>🏅 Olympics ' + (ko ? "bracket" : "group tables") + '</h2><button type="button" class="metoggle" aria-expanded="' + !off + '">' + (off ? "Show " : "Hide ") + what + "</button></div>" +
        (off ? "" : ko ? olyPodium(oly) + olyGrid(oly, true) : '<div class="olybox" tabindex="0" role="region" aria-label="Olympics group tables">' + olyTables(oly, true) + "</div>");
      el.hidden = false;
      el.setAttribute("aria-label", "Olympics " + (ko ? "bracket" : "group tables"));
      if (h === last) return;
      var sel = ko ? ".brk" : ".olybox", box = el.querySelector(sel), at = box && shown === what && [box.scrollLeft, box.scrollTop];
      el.innerHTML = last = h;
      box = el.querySelector(sel);
      shown = box ? what : "";
      if (!box) return;
      if (at) { box.scrollLeft = at[0]; box.scrollTop = at[1]; return; }
      // The bracket opens at the match to be played next.
      var next = ko && box.querySelector(".match:not(.done)");
      if (next) { var b = box.getBoundingClientRect(), r = next.getBoundingClientRect(); box.scrollLeft += r.left - b.left - 12; box.scrollTop += r.top - b.top - 56; }
    }
    el.addEventListener("click", function (e) {
      if (!e.target.closest(".metoggle")) return;
      hiddenNow = !hidden(); try { localStorage.setItem(HKEY, hiddenNow ? "1" : "0"); } catch (x) { /* private mode: kept for this page only */ }
      draw(); el.querySelector(".metoggle").focus();
    });
    window.addEventListener("prefs", draw);
    function refresh() { return load().catch(function () { /* keep the last tables */ }).then(draw); }
    setInterval(refresh, 60000);
    return B.ready.then(refresh);
  }

  function html(ctx) {
    return olympicsHtml(ctx) + '<div class="offs"><h2 class="ev">❄️ Saturnalia Showdown</h2>' + PRIZES +
      (data && data.human ? seedingSchedule(ctx) + "<h2>Saturnalia Showdown Seeding</h2>" + seeding(data) + bracketSchedule(data, ctx) + "<h2>Main Event bracket</h2>" + bracket(data) : '<p class="wait">The seeding matches are not on the schedule yet.</p>') + "</div>";
  }
  function load() {
    return Promise.all([C.getJson("data/saturnalia.json").then(function (d) { if (d) data = d; }),
      C.getJson("data/olympics.json").then(function (d) { if (d) oly = d; }).catch(function () { /* no Olympics file yet */ })]);
  }
  window.OffSeason = { html: html, load: load, livePanel: livePanel };
})();
