// Stats. From finished matches: team records (matches, maps, rounds), maps (how often played, attack vs defence round wins)
// and agent picks; official matches only, unless "Include recent exhibitions" is on (the last few hours of exhibitions in
// the live data). Player ratings come from data/ratings.json (every official match and every exhibition, kept as they
// finish): each player's average R rating (as in the box on Live once a map ends) on each agent, for
// all maps and for each map, plus a leaderboard per meta agent. Ratings are public; proficiency is not.
// Every table sorts by clicking a column header.
(function () {
  "use strict";
  var C = window.Common, B = window.Brand, esc = C.esc, view = document.getElementById("view");
  var withExh = false, ratingsData = null, meta = [], poolMaps = [];
  function tname(id) { var t = id && B.byId(id); return t ? t.name : id || "Free agent"; }
  function tl(id) { if (!id) return '<span class="muted">Free agent</span>'; var t = B.byId(id), mk = B.mark(id); return (mk ? mk + " " : "") + C.teamName(id); }
  function pct(a, b) { return b ? Math.round((100 * a) / b) + "%" : "–"; }
  function table(head, rows, cls) {
    return '<div class="wrap"><table class="st' + (cls ? " " + cls : "") + '"><thead><tr>' + head.map(function (h) { return "<th>" + h + "</th>"; }).join("") + "</tr></thead><tbody>" +
      rows.map(function (r) { return "<tr>" + r.map(function (c) { return "<td>" + c + "</td>"; }).join("") + "</tr>"; }).join("") + "</tbody></table></div>";
  }

  // ---------- match stats (teams, maps, agents) ----------
  // avg (Peridot 12/21): the combined view across a season's competitions shows averages, not totals.
  function matchStats(ms, avg) {
    var T = {}, M = {}, A = {};
    function tm(id) { return T[id] || (T[id] = { mw: 0, ml: 0, pw: 0, pl: 0, rw: 0, rl: 0 }); }
    ms.forEach(function (m) {
      var a = tm(m.t1.id), b = tm(m.t2.id);
      if (m.w === 1) { a.mw++; b.ml++; } else { b.mw++; a.ml++; }
      m.m.forEach(function (x) {
        if (x.w === 1) { a.pw++; b.pl++; } else { b.pw++; a.pl++; }
        a.rw += x.sc[0]; a.rl += x.sc[1]; b.rw += x.sc[1]; b.rl += x.sc[0];
        var mp = M[x.map] || (M[x.map] = { n: 0, atk: 0, rounds: 0, ot: 0 });
        mp.n++; if (x.sc[0] + x.sc[1] > 24) mp.ot++;
        (x.r || []).forEach(function (r) { mp.rounds++; if (r[1] === r[2]) mp.atk++; });
        x.l1.concat(x.l2).forEach(function (p) { A[p[1]] = (A[p[1]] || 0) + 1; });
      });
    });
    var h = "";
    if (!ms.length) return h + '<p class="muted">No finished matches yet.</p>';
    var teams = Object.keys(T).sort(function (x, y) { var a = T[x], b = T[y]; return (b.mw - a.mw) || ((b.pw - b.pl) - (a.pw - a.pl)) || ((b.rw - b.rl) - (a.rw - a.rl)); });
    h += '<p class="muted small">From ' + ms.length + " finished match" + (ms.length === 1 ? "" : "es") + ".</p>";
    var per = function (v, n) { var x = n ? v / n : 0; return (x > 0 ? "+" : "") + x.toFixed(2); };
    if (avg) h += "<h3>Teams</h3>" + table(["Team", "Matches", "Win %", "Map diff per match", "Round diff per map"], teams.map(function (id) {
      var t = T[id], n = t.mw + t.ml, mp = t.pw + t.pl; return [tl(id), n, pct(t.mw, n), per(t.pw - t.pl, n), per(t.rw - t.rl, mp)];
    }));
    else h += "<h3>Teams</h3>" + table(["Team", "Matches", "Maps", "Map diff", "Rounds", "Round diff"], teams.map(function (id) {
      var t = T[id]; return [tl(id), t.mw + "–" + t.ml, t.pw + "–" + t.pl, (t.pw - t.pl > 0 ? "+" : "") + (t.pw - t.pl), t.rw + "–" + t.rl, (t.rw - t.rl > 0 ? "+" : "") + (t.rw - t.rl)];
    }));
    h += "<h3>Maps</h3>" + table(["Map", "Played", "Rounds won by attackers", avg ? "Overtime rate" : "Went to overtime"], Object.keys(M).sort().map(function (k) {
      var x = M[k]; return [esc(k), x.n, x.rounds ? pct(x.atk, x.rounds) : '<span class="muted">–</span>', avg ? pct(x.ot, x.n) : x.ot];
    }));
    var lineups = 2 * ms.reduce(function (s, m) { return s + m.m.length; }, 0);
    h += "<h3>Agents</h3>" + table(avg ? ["Agent", "Pick rate (share of line-ups)"] : ["Agent", "Times played", "Pick rate (share of line-ups)"], Object.keys(A).sort(function (a, b) { return A[b] - A[a]; }).map(function (k) { return avg ? [C.agentChip ? C.agentChip(k) : esc(k), pct(A[k], lineups)] : [C.agentChip ? C.agentChip(k) : esc(k), A[k], pct(A[k], lineups)]; }));
    return h;
  }

  // ---------- player ratings ----------
  // players: [{n, t, r: {map: {agent: [sum, maps]}}}]
  function sumOf(p, map, agent) {
    var s = 0, c = 0;
    Object.keys(p.r).forEach(function (m) {
      if (map && m !== map) return;
      Object.keys(p.r[m]).forEach(function (a) { if (agent && a !== agent) return; s += p.r[m][a][0]; c += p.r[m][a][1]; });
    });
    return c ? [s, c] : null;
  }
  function heatCell(x, lo, hi) {
    if (!x) return '<td class="rt none">–</td>';
    var v = x[0] / x[1], f = hi > lo ? Math.max(0, Math.min(1, (v - lo) / (hi - lo))) : .5;
    return '<td class="rt" data-v="' + v.toFixed(3) + '" style="background:hsl(' + Math.round(f * 120) + ",65%," + (90 - f * 20) + '%);color:#111">' + v.toFixed(2) + "</td>";
  }
  function grid(players, map, agents, lo, hi) {
    var rows = players.filter(function (p) { return sumOf(p, map, null); });
    if (!rows.length) return '<p class="muted pad">No ratings on this map yet.</p>';
    var cols = agents.filter(function (a) { return rows.some(function (p) { return sumOf(p, map, a); }); });
    var head = '<tr><th class="rowh">Player</th><th>Team</th><th>Maps</th><th>Avg</th>' + cols.map(function (a) { return '<th class="rth" style="' + C.agentStyle(a) + '">' + esc(a) + "</th>"; }).join("") + "</tr>";
    var body = rows.map(function (p) {
      var all = sumOf(p, map, null);
      return '<tr><th class="rowh">' + C.pname(p.n) + "</th><td>" + tl(p.t) + '</td><td data-v="' + all[1] + '">' + all[1] + "</td>" + heatCell(all, lo, hi) +
        cols.map(function (a) { return heatCell(sumOf(p, map, a), lo, hi); }).join("") + "</tr>";
    }).join("");
    return '<div class="wrap"><table class="st ratings"><thead>' + head + "</thead><tbody>" + body + "</tbody></table></div>";
  }
  // Overall R across every agent (Peridot 12/23): the plain average over every map played, so an agent played more counts
  // for more. Only players with MIN_MAPS maps get a rank; the rest follow without one.
  var ALL = "all", MIN_MAPS = 5;
  function byR(u, v) { return (v.x[0] / v.x[1]) - (u.x[0] / u.x[1]) || v.x[1] - u.x[1]; }
  function overall(players) {
    var list = players.map(function (p) { return { p: p, x: sumOf(p, null, null) }; }).filter(function (e) { return e.x; }).sort(byR);
    return { ranked: list.filter(function (e) { return e.x[1] >= MIN_MAPS; }), rest: list.filter(function (e) { return e.x[1] < MIN_MAPS; }) };
  }
  function agentsPlayed(p) {
    var n = {};
    Object.keys(p.r).forEach(function (m) { Object.keys(p.r[m]).forEach(function (a) { n[a] = (n[a] || 0) + p.r[m][a][1]; }); });
    return Object.keys(n).sort(function (a, b) { return n[b] - n[a] || a.localeCompare(b); }).map(function (a) { return [a, n[a]]; });
  }
  function allAgents(players, maps, lo, hi) {
    var o = overall(players);
    var head = '<tr><th>#</th><th class="rowh">Player</th><th>Team</th><th>Maps</th><th>Overall R</th><th>Agents played</th>' + maps.map(function (m) { return "<th>" + esc(m) + "</th>"; }).join("") + "</tr>";
    var body = o.ranked.concat(o.rest).map(function (e, i) {
      var ags = agentsPlayed(e.p), rank = i < o.ranked.length ? '<td data-v="' + (i + 1) + '">' + (i + 1) + "</td>" : '<td class="muted">–</td>';
      return "<tr>" + rank + '<th class="rowh">' + C.pname(e.p.n) + '</th><td class="tm cut" title="' + esc(tname(e.p.t)) + '">' + tl(e.p.t) + '</td><td data-v="' + e.x[1] + '">' + e.x[1] + "</td>" + heatCell(e.x, lo, hi) +
        '<td class="ags" data-v="' + ags.length + '">' + ags.map(function (a) { return C.agentChip(a[0], "×" + a[1]); }).join(" ") + "</td>" +
        maps.map(function (m) { return heatCell(sumOf(e.p, m, null), lo, hi); }).join("") + "</tr>";
    }).join("");
    return '<section class="agcol"><h3 class="agtitle">All agents player ratings</h3><div class="wrap"><table class="st ratings overall"><thead>' + head + "</thead><tbody>" + body + "</tbody></table></div></section>";
  }
  function leaderboards(players, lo, hi) {
    var ags = meta.length ? meta : [];
    if (!ags.length) return "";
    return '<p class="muted small">Players ranked by average rating across all agents (at least ' + MIN_MAPS + ' maps played), then on each agent in the comps (all maps). Top 10.</p><div class="lboards">' +
      [ALL].concat(ags).map(function (a) {
        var all = a === ALL, list = (all ? overall(players).ranked : players.map(function (p) { return { p: p, x: sumOf(p, null, a) }; }).filter(function (e) { return e.x; }).sort(byR)).slice(0, 10);
        var body = list.length ? list.map(function (e, i) { return '<tr><td data-v="' + (i + 1) + '">' + (i + 1) + '</td><th class="rowh">' + C.pname(e.p.n) + '</th><td class="tm" title="' + esc(tname(e.p.t)) + '">' + tl(e.p.t) + "</td>" + heatCell(e.x, lo, hi) + "</tr>"; }).join("")
          : '<tr><td colspan="4" class="muted">Nobody has played ' + (all ? MIN_MAPS + " maps" : esc(a)) + " yet.</td></tr>";
        return '<section class="lb"><h4' + (all ? ' class="allag">All agents' : ' style="' + C.agentStyle(a) + '">' + esc(a)) + '</h4><div class="wrap"><table class="st ratings fixed"><colgroup><col class="c-n"><col class="c-p"><col><col class="c-a"></colgroup><thead><tr><th>#</th><th class="rowh">Player</th><th>Team</th><th>Avg</th></tr></thead><tbody>' + body + "</tbody></table></div></section>";
      }).join("") + "</div>";
  }
  // "Player Ratings by Agent" (Peridot 12/22): pick a meta agent, see every player who has played it, best first, with
  // their average on each map. "All agents" (Peridot 12/23) opens first: every player's overall R.
  var AKEY = "blalorant.statagent";
  function byAgent(players, mapList, lo, hi) {
    var ags = meta.length ? meta : [];
    if (!ags.length) return '<p class="muted">No meta agents yet.</p>';
    try { if (!agentSel.length) agentSel = (sessionStorage.getItem(AKEY) || "").split(",").filter(Boolean); } catch (e) {}
    agentSel = agentSel.filter(function (a) { return ags.indexOf(a) >= 0; });
    if (!agentSel.length) agentSel = [ALL];
    var every = agentSel[0] === ALL;
    var btns = '<div class="agpick" aria-label="Agents: all, or turn on one or several"><button type="button" class="agbtn allag' + (every ? " on" : "") + '" aria-pressed="' + every + '" data-agent="' + ALL + '">All agents</button>' + ags.map(function (a) { var on = agentSel.indexOf(a) >= 0; return '<button type="button" class="agbtn' + (on ? " on" : "") + '" aria-pressed="' + on + '" data-agent="' + esc(a) + '" style="' + C.agentStyle(a) + '">' + esc(a) + "</button>"; }).join("") + "</div>" +
      '<p class="muted small">' + (every ? "Every player’s average R rating over all the maps they played, on any agent (1.00 = average), best first. Players with fewer than " + MIN_MAPS + " maps are listed last, without a rank. Turn on an agent for its own page. Click a column header to sort."
        : "Turn on one agent for its own page, or several to compare them side by side. Average R rating (1.00 = map average), best first. Click a column header to sort.") + "</p>";
    if (every) return btns + allAgents(players, mapList, lo, hi);
    var one = agentSel.length === 1;
    function table(ag) {
      var list = players.map(function (p) { return { p: p, x: sumOf(p, null, ag) }; }).filter(function (e) { return e.x; }).sort(byR);
      var title = '<h3 class="agtitle"><span class="agent-chip" style="' + C.agentStyle(ag) + '">' + esc(ag) + "</span> player ratings</h3>";
      if (!list.length) return '<section class="agcol">' + title + '<p class="muted">Nobody has played ' + esc(ag) + " yet.</p></section>";
      var maps = one ? mapList : [];
      var head = '<tr><th>#</th><th class="rowh">Player</th><th>Team</th><th>Maps</th><th>' + (one ? "All maps" : "Avg") + "</th>" + maps.map(function (m) { return "<th>" + esc(m) + "</th>"; }).join("") + "</tr>";
      var body = list.map(function (e, i) {
        return '<tr><td data-v="' + (i + 1) + '">' + (i + 1) + '</td><th class="rowh">' + C.pname(e.p.n) + '</th><td class="tm" title="' + esc(tname(e.p.t)) + '">' + tl(e.p.t) + '</td><td data-v="' + e.x[1] + '">' + e.x[1] + "</td>" + heatCell(e.x, lo, hi) +
          maps.map(function (m) { return heatCell(sumOf(e.p, m, ag), lo, hi); }).join("") + "</tr>";
      }).join("");
      return '<section class="agcol">' + title + '<div class="wrap"><table class="st ratings' + (one ? '"' : ' fixed"><colgroup><col class="c-n"><col class="c-p"><col><col class="c-m"><col class="c-a"></colgroup') + '><thead>' + head + "</thead><tbody>" + body + "</tbody></table></div></section>";
    }
    return btns + '<div class="agcols' + (one ? " one" : "") + '">' + agentSel.map(table).join("") + "</div>";
  }
  function ratings(sub) {
    var players = (ratingsData && ratingsData.players) || [];
    if (!players.length) return '<p class="muted">No ratings yet: they start with the first finished official match.</p>';
    players.sort(function (a, b) { var x = B.byId(a.t), y = B.byId(b.t); return (x ? x.name : a.t || "~").localeCompare(y ? y.name : b.t || "~") || a.n.localeCompare(b.n); });
    var maps = {}, agentN = {}, avgs = [];
    players.forEach(function (p) {
      Object.keys(p.r).forEach(function (m) { maps[m] = 1; Object.keys(p.r[m]).forEach(function (a) { agentN[a] = (agentN[a] || 0) + p.r[m][a][1]; }); });
      var t = sumOf(p, null, null); if (t) avgs.push(t[0] / t[1]);
    });
    // One colour scale for every grid: from the lowest to the highest single average a player has.
    var lo = 0.5, hi = 1.5; // R rating: 1.00 = average
    var agents = Object.keys(agentN).sort(function (a, b) { return agentN[b] - agentN[a] || a.localeCompare(b); });
    poolMaps.forEach(function (m) { maps[m] = 1; }); // every map in the pool gets a grid, played or not yet
    var mapList = Object.keys(maps).sort();
    var h = "<h3>Player ratings</h3>" + '<p class="muted small">Average R rating (the box next to the agent on Live: it goes up with the rounds the team won and the player’s part in them; 1.00 is average and higher is better), from every official match in the competition shown. Click a column header to sort.</p>';
    h += '<details class="rgrid" open><summary>All maps</summary>' + grid(players, null, agents, lo, hi) + "</details>";
    mapList.forEach(function (m) { h += '<details class="rgrid"><summary>' + esc(m) + "</summary>" + grid(players, m, agents, lo, hi) + "</details>"; });
    if (sub === "agent") return byAgent(players, mapList, lo, hi);
    if (sub === "teams") return h;
    return leaderboards(players, lo, hi);
  }

  // ---------- sorting ----------
  function cellValue(td) {
    if (!td) return null;
    var d = td.getAttribute("data-v"); if (d !== null) return Number(d);
    var t = td.textContent.trim(); if (t === "–" || t === "") return null;
    var n = parseFloat(t.replace(/[^\d.+-]/g, "")); return /^[+-]?\d/.test(t) && isFinite(n) ? n : t.toLowerCase();
  }
  document.addEventListener("click", function (e) {
    var th = e.target.closest && e.target.closest("table.st thead th"); if (!th) return;
    var table = th.closest("table"), i = Array.prototype.indexOf.call(th.parentNode.children, th), tb = table.tBodies[0];
    var dir = th.getAttribute("aria-sort") === "descending" ? 1 : -1; // first click: high to low
    Array.prototype.forEach.call(th.parentNode.children, function (x) { x.removeAttribute("aria-sort"); });
    th.setAttribute("aria-sort", dir === 1 ? "ascending" : "descending");
    var rows = Array.prototype.slice.call(tb.rows);
    if (rows.length < 2) return;
    rows.sort(function (a, b) {
      var x = cellValue(a.cells[i]), y = cellValue(b.cells[i]);
      if (x === null && y === null) return 0; if (x === null) return 1; if (y === null) return -1;
      if (typeof x === "number" && typeof y === "number") return dir * (x - y);
      return dir === -1 ? String(x).localeCompare(String(y)) : String(y).localeCompare(String(x)); // text: A to Z first
    });
    rows.forEach(function (r) { tb.appendChild(r); });
  });

  // Seasons and competitions (Peridot 12/21): Season 0 holds the Saturnalia Showdown, the first of its competitions; later
  // ones sit beside it. Pick a season, then "All" or one competition.
  var sub = "", agentSel = [], BKEY = "blalorant.statsub";
  // Each view, and each agent's page, has its own address (stats.html?view=agent&agent=Neon) that can be shared.
  (function () { var q = new URLSearchParams(location.search); if (q.get("view")) sub = q.get("view"); if (q.get("agent")) agentSel = q.get("agent").split(",").filter(Boolean); })();
  function syncUrl() {
    var q = new URLSearchParams(location.search); q.set("view", sub); if (sub === "agent" && agentSel.length) q.set("agent", agentSel.join(",")); else q.delete("agent");
    var u = location.pathname + "?" + q.toString(); if (u !== location.pathname + location.search) history.replaceState(null, "", u);
  }
  var season = "", comp = "", SKEY = "blalorant.statseason", CKEY = "blalorant.statcomp";
  function seasonOf(m) { return m.season || (m.nat ? (m.comp || "Matches") + " (national teams)" : "") || (!m.comp || /saturnalia/i.test(m.comp) ? "Season 0" : m.comp); }
  function compOf(m) { return m.comp || "Other matches"; }
  function render(all) {
    all = all || [];
    var seasons = [];
    all.forEach(function (m) { var s = seasonOf(m); if (seasons.indexOf(s) < 0) seasons.push(s); });
    if (!seasons.length) seasons = ["Season 0"];
    try { season = season || sessionStorage.getItem(SKEY) || ""; comp = comp || sessionStorage.getItem(CKEY) || ""; } catch (e) {}
    if (seasons.indexOf(season) < 0) season = seasons[seasons.length - 1];
    var inSeason = all.filter(function (m) { return seasonOf(m) === season; }), comps = [];
    inSeason.forEach(function (m) { var c = compOf(m); if (comps.indexOf(c) < 0) comps.push(c); });
    if (season === "Season 0" && comps.indexOf("Saturnalia Showdown") < 0) comps.unshift("Saturnalia Showdown");
    if (comp !== "all" && comps.indexOf(comp) < 0) comp = comps.length === 1 ? comps[0] : "all";
    var ms = comp === "all" ? inSeason : inSeason.filter(function (m) { return compOf(m) === comp; });
    var full = ratingsData;
    if (ratingsData && ratingsData.seasons) ratingsData = { players: (comp === "all" ? ratingsData.seasons[season] : (ratingsData.comps || {})[season + "|" + comp]) || [] };
    var pill = function (kind, v, label, on) { return '<button type="button" class="pill' + (on ? " on" : "") + '" data-' + kind + '="' + esc(v) + '">' + esc(label) + "</button>"; };
    var nav = '<div class="views stseasons" role="tablist" aria-label="Seasons">' + seasons.map(function (x) { return pill("season", x, x, x === season); }).join("") + "</div>" +
      '<div class="views stcomps" aria-label="Competitions">' + (comps.length > 1 ? pill("comp", "all", "All of " + season, comp === "all") : "") + comps.map(function (x) { return pill("comp", x, x, x === comp); }).join("") + "</div>";
    try { sub = sub || sessionStorage.getItem(BKEY) || "top"; } catch (e) { sub = sub || "top"; }
    var subs = [["top", "Top 10 by Agent"], ["agent", "Player Ratings by Agent"], ["teams", "Teams & Maps"]];
    nav += '<div class="views stsubs" role="tablist" aria-label="Views">' + subs.map(function (x) { return '<button type="button" role="tab" class="pill' + (x[0] === sub ? " on" : "") + '" aria-selected="' + (x[0] === sub) + '" data-sub="' + x[0] + '">' + esc(x[1]) + "</button>"; }).join("") + "</div>";
    if (!/^(top|agent|teams)$/.test(sub)) sub = "top";
    var body = ratings(sub); ratingsData = full; syncUrl();
    if (sub === "teams") body = "<h3>Matches</h3>" + matchStats(ms, comp === "all") + "<h3>Player ratings by map</h3>" + body;
    view.innerHTML = '<h2>Stats</h2>' + nav + '<h2 class="sttitle">' + esc(season) + " · " + esc(comp === "all" ? "All competitions" : comp) + " · " + esc(subs.filter(function (x) { return x[0] === sub; })[0][1]) + "</h2>" + body;
    view.onclick = function (ev) {
      var b = ev.target.closest && ev.target.closest("button[data-season], button[data-comp], button[data-sub], button[data-agent]"); if (!b) return;
      if (b.hasAttribute("data-season")) { season = b.getAttribute("data-season"); comp = ""; }
      else if (b.hasAttribute("data-comp")) comp = b.getAttribute("data-comp");
      else if (b.hasAttribute("data-sub")) sub = b.getAttribute("data-sub");
      else { var ag = b.getAttribute("data-agent"), i = agentSel.indexOf(ag);
        // "All agents" stands alone: it turns the others off, an agent turns it off, and turning the last agent off brings it back.
        if (ag === ALL) agentSel = [ALL]; else if (i < 0) agentSel = agentSel.filter(function (a) { return a !== ALL; }).concat(ag); else { agentSel.splice(i, 1); if (!agentSel.length) agentSel = [ALL]; } }
      try { sessionStorage.setItem(SKEY, season); sessionStorage.setItem(CKEY, comp); sessionStorage.setItem(BKEY, sub); sessionStorage.setItem(AKEY, agentSel.join(",")); } catch (x) {}
      render(all);
    };
    var c = document.getElementById("exh"); if (c) c.onchange = function () { withExh = c.checked; load(); };
  }
  function load() { return C.finished(withExh).then(render); }
  B.ready.then(function () { return C.playersReady; })
    .then(function () { return Promise.all([C.getJson("data/ratings.json").catch(function () { return null; }), C.getJson("rosters.json").catch(function () { return null; })]); })
    .then(function (r) { ratingsData = r[0]; meta = ((r[1] && r[1].meta) || []).map(function (m) { return m[0]; });
      var pm = {}; ((r[1] && r[1].teams) || []).forEach(function (t) { (t.comps || []).forEach(function (c) { pm[c.map] = 1; }); }); poolMaps = Object.keys(pm);
      return load(); });
})();
