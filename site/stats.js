// Players (was Stats; Peridot 12/28). Opens on one table of every player in the league: their average R rating (as in the
// box on Live once a map ends; 1.00 = average) over the maps that pass five filters, Agent, Map, Competition, Country and
// Meta.
// Each filter is a drop-down of on/off toggles holding every option there is (all on at first; All and None at the top).
// Players with fewer than MIN_MAPS maps have no rank, players with no maps in the filters show –, and free agents always
// show – and sit at the bottom. 20 players a page. "Top 10 by Agent" and "Teams & Maps" use the same filters. Ratings
// come from data/ratings.json (official matches, by "season|competition"); team records from the finished matches.
// Ratings are public; proficiency is not. Every table sorts by clicking a column header.
(function () {
  "use strict";
  var C = window.Common, B = window.Brand, esc = C.esc, view = document.getElementById("view");
  var ratingsData = null, meta = [], poolMaps = [], all = [];
  function tname(id) { var t = id && B.byId(id); return t ? t.name : id || "Free agent"; }
  function tl(id) { if (!id) return '<span class="muted">Free agent</span>'; var mk = B.mark(id); return (mk ? mk + " " : "") + C.teamName(id); }
  function pct(a, b) { return b ? Math.round((100 * a) / b) + "%" : "–"; }
  function table(head, rows, cls) {
    return '<div class="wrap"><table class="st' + (cls ? " " + cls : "") + '"><thead><tr>' + head.map(function (h) { return "<th>" + h + "</th>"; }).join("") + "</tr></thead><tbody>" +
      rows.map(function (r) { return "<tr>" + r.map(function (c) { return "<td>" + c + "</td>"; }).join("") + "</tr>"; }).join("") + "</tbody></table></div>";
  }
  var DASH = '<td class="muted none">–</td>';

  // ---------- match stats (teams, maps, agents) ----------
  // avg (Peridot 12/21): the combined view across a season's competitions shows averages, not totals.
  function matchStats(ms, avg, F) {
    var T = {}, M = {}, A = {};
    function tm(id) { return T[id] || (T[id] = { mw: 0, ml: 0, pw: 0, pl: 0, rw: 0, rl: 0 }); }
    ms.forEach(function (m) {
      var a = tm(m.t1.id), b = tm(m.t2.id);
      if (m.w === 1) { a.mw++; b.ml++; } else { b.mw++; a.ml++; }
      m.m.forEach(function (x) {
        if (x.w === 1) { a.pw++; b.pl++; } else { b.pw++; a.pl++; }
        a.rw += x.sc[0]; a.rl += x.sc[1]; b.rw += x.sc[1]; b.rl += x.sc[0];
        if (!F.mp.on(x.map)) return;
        var mp = M[x.map] || (M[x.map] = { n: 0, atk: 0, rounds: 0, ot: 0 });
        mp.n++; if (x.sc[0] + x.sc[1] > 24) mp.ot++;
        (x.r || []).forEach(function (r) { mp.rounds++; if (r[1] === r[2]) mp.atk++; });
        x.l1.concat(x.l2).forEach(function (p) { if (F.ag.on(p[1])) A[p[1]] = (A[p[1]] || 0) + 1; });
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
    var lineups = 2 * ms.reduce(function (s, m) { return s + m.m.filter(function (x) { return F.mp.on(x.map); }).length; }, 0);
    h += "<h3>Agents</h3>" + table(avg ? ["Agent", "Pick rate (share of line-ups)"] : ["Agent", "Times played", "Pick rate (share of line-ups)"], Object.keys(A).sort(function (a, b) { return A[b] - A[a]; }).map(function (k) { return avg ? [C.agentChip ? C.agentChip(k) : esc(k), pct(A[k], lineups)] : [C.agentChip ? C.agentChip(k) : esc(k), A[k], pct(A[k], lineups)]; }));
    return h;
  }

  function heatCell(x, lo, hi) {
    if (!x) return '<td class="rt none">–</td>';
    var v = x[0] / x[1], f = hi > lo ? Math.max(0, Math.min(1, (v - lo) / (hi - lo))) : .5;
    return '<td class="rt" data-v="' + v.toFixed(3) + '" style="background:hsl(' + Math.round(f * 120) + ",65%," + (90 - f * 20) + '%);color:#111">' + v.toFixed(2) + "</td>";
  }
  // ---------- filters ----------
  // Each filter keeps the options turned OFF, so an option that appears later (a new map, country or competition) starts on.
  function Filter(key, label, opts, show) { this.key = key; this.label = label; this.opts = opts; this.show = show || esc; this.off = {}; }
  Filter.prototype.on = function (x) { return !this.off[x]; };
  Filter.prototype.onList = function () { var f = this; return this.opts.filter(function (o) { return f.on(o); }); };
  Filter.prototype.allOn = function () { return this.onList().length === this.opts.length; };
  Filter.prototype.summary = function () {
    var on = this.onList();
    return on.length === this.opts.length ? "All" : !on.length ? "None" : on.length <= 2 ? on.map(this.show === esc ? esc : this.text).join(", ") : on.length + " of " + this.opts.length;
  };
  var F = null, FKEY = "blalorant.playerfilters", openKey = "";
  function compLabel(k) {
    var sp = k.split("|"), season = sp[0], comp = sp.slice(1).join("|");
    var twice = F && F.cp.opts.filter(function (o) { return o.split("|").slice(1).join("|") === comp; }).length > 1;
    return (twice ? season + " · " : "") + comp + (/national teams/i.test(season) && !/national/i.test(comp) ? " (national teams)" : "");
  }
  function setupFilters() {
    var cards = C.cards(), maps = {}, comps = {}, nats = {};
    poolMaps.forEach(function (m) { maps[m] = 1; });
    var rs = (ratingsData && ratingsData.comps) || {};
    Object.keys(rs).forEach(function (k) { comps[k] = 1; rs[k].forEach(function (p) { Object.keys(p.r).forEach(function (m) { maps[m] = 1; }); }); });
    all.forEach(function (m) { comps[seasonOf(m) + "|" + compOf(m)] = 1; });
    comps["Season 0|Saturnalia Showdown"] = 1;
    cards.forEach(function (c) { if (c.nat) nats[c.nat] = 1; });
    var ags = C.allAgents().sort(function (a, b) { return a.localeCompare(b); });
    F = {
      ag: new Filter("agent", "Agent", ags, function (a) { return '<span class="agent-chip" style="' + C.agentStyle(a) + '">' + esc(a) + "</span>"; }),
      mp: new Filter("map", "Map", Object.keys(maps).sort()),
      cp: new Filter("comp", "Competition", Object.keys(comps).sort(function (a, b) { return (a.indexOf("Season 0|") === 0 ? 0 : 1) - (b.indexOf("Season 0|") === 0 ? 0 : 1) || a.localeCompare(b); })),
      ct: new Filter("country", "Country", Object.keys(nats).sort()),
      mt: new Filter("meta", "Meta", metaList())
    };
    F.ag.text = function (a) { return esc(a); };
    F.cp.show = function (k) { return esc(compLabel(k)); }; F.cp.text = function (k) { return esc(compLabel(k)); };
    F.list = [F.ag, F.mp, F.cp, F.ct, F.mt];
    // Saved in this tab, and in the address (only filters that aren't All), so a filtered table can be shared.
    try { var saved = JSON.parse(sessionStorage.getItem(FKEY) || "{}"); F.list.forEach(function (f) { (saved[f.key] || []).forEach(function (o) { f.off[o] = 1; }); }); } catch (e) {}
    var q = new URLSearchParams(location.search);
    F.list.forEach(function (f) {
      if (!q.has(f.key)) return;
      var want = q.get(f.key).split(",").filter(Boolean);
      // Old links named a competition without its season ("Saturnalia Showdown"): match either.
      f.off = {}; f.opts.forEach(function (o) { if (want.indexOf(o) < 0 && want.indexOf(o.split("|").slice(1).join("|")) < 0) f.off[o] = 1; });
    });
  }
  function saveFilters() {
    var o = {}; F.list.forEach(function (f) { o[f.key] = Object.keys(f.off); });
    try { sessionStorage.setItem(FKEY, JSON.stringify(o)); sessionStorage.setItem(BKEY, sub); } catch (e) {}
    var q = new URLSearchParams(); q.set("view", sub);
    F.list.forEach(function (f) { if (!f.allOn()) q.set(f.key, f.onList().join(",")); });
    var u = location.pathname + "?" + q.toString(); if (u !== location.pathname + location.search) history.replaceState(null, "", u);
  }
  function filterBar() {
    return '<div class="pfilters" role="group" aria-label="Filters">' + F.list.map(function (f) {
      var open = openKey === f.key;
      return '<div class="pfilter"><button type="button" class="pill fbtn' + (f.allOn() ? "" : " narrowed") + '" aria-expanded="' + open + '" aria-controls="fm-' + f.key + '" data-open="' + f.key + '">' +
        '<span class="flabel">' + esc(f.label) + ':</span> <span class="fsum">' + f.summary() + '</span> <span aria-hidden="true">▾</span></button>' +
        '<div class="menu fmenu" id="fm-' + f.key + '"' + (open ? "" : " hidden") + '><div class="fall"><button type="button" data-all="' + f.key + '">All</button><button type="button" data-none="' + f.key + '">None</button></div>' +
        '<div class="fopts">' + f.opts.map(function (o) { var on = f.on(o); return '<button type="button" class="fopt' + (on ? " on" : "") + '" aria-pressed="' + on + '" data-f="' + f.key + '" data-o="' + esc(o) + '">' + f.show(o) + "</button>"; }).join("") + "</div></div></div>";
    }).join("") + (F.list.some(function (f) { return !f.allOn(); }) ? '<button type="button" class="pill freset" data-reset="1">Clear filters</button>' : "") + "</div>";
  }

  // ---------- player ratings ----------
  // players: [{n, t, r: {map: {agent: [sum, maps]}}}], added up over the ticked competitions.
  // Metas (Peridot 12/28): the comps in play, named Meta #01, #02, …; a match belongs to the meta it was played in.
  function metaList() { var l = (ratingsData && ratingsData.metas) || []; return l.length ? l.slice() : ["Meta #01"]; }
  function metaOf(m) { return m.meta || metaList()[metaList().length - 1]; }
  function pooled() {
    var bm = ratingsData && ratingsData.byMeta, rs = bm || (ratingsData && ratingsData.comps), out = {};
    if (!rs) return (ratingsData && ratingsData.players) || [];
    // byMeta keys are "meta|season|competition"; older files have only "season|competition" (all one meta).
    Object.keys(rs).filter(function (k) { if (!bm) return F.cp.on(k); var i = k.indexOf("|"); return F.mt.on(k.slice(0, i)) && F.cp.on(k.slice(i + 1)); }).forEach(function (k) {
      (rs[k] || []).forEach(function (p) {
        var o = out[p.n] || (out[p.n] = { n: p.n, t: p.t, r: {} });
        Object.keys(p.r).forEach(function (m) { Object.keys(p.r[m]).forEach(function (a) { var c = ((o.r[m] = o.r[m] || {})[a] = o.r[m][a] || [0, 0]); c[0] += p.r[m][a][0]; c[1] += p.r[m][a][1]; }); });
      });
    });
    return Object.keys(out).map(function (n) { return out[n]; });
  }
  // A player's [sum, maps] over the maps and agents that pass the filters (one map, or one agent, when given).
  function sumOf(p, map, agent) {
    var s = 0, c = 0;
    Object.keys(p.r).forEach(function (m) {
      if (map ? m !== map : !F.mp.on(m)) return;
      Object.keys(p.r[m]).forEach(function (a) { if (agent ? a !== agent : !F.ag.on(a)) return; s += p.r[m][a][0]; c += p.r[m][a][1]; });
    });
    return c ? [s, c] : null;
  }
  var MIN_MAPS = 5, lo = 0.5, hi = 1.5; // R rating: 1.00 = average
  function byR(u, v) { return (v.x[0] / v.x[1]) - (u.x[0] / u.x[1]) || v.x[1] - u.x[1]; }
  function agentsPlayed(p) {
    var n = {};
    Object.keys(p.r).forEach(function (m) { if (!F.mp.on(m)) return; Object.keys(p.r[m]).forEach(function (a) { if (F.ag.on(a)) n[a] = (n[a] || 0) + p.r[m][a][1]; }); });
    return Object.keys(n).sort(function (a, b) { return n[b] - n[a] || a.localeCompare(b); }).map(function (a) { return [a, n[a]]; });
  }
  // Everyone: each card on players.json (team, nationality, free agent), plus anyone rated who has no card any more.
  function roster(rated) {
    var byN = {}, list = [];
    C.cards().forEach(function (c) { byN[c.n] = { n: c.n, t: c.fa ? "" : c.t, nat: c.nat || "", fa: !!c.fa || !c.t, r: {} }; });
    rated.forEach(function (p) { var e = byN[p.n] || (byN[p.n] = { n: p.n, t: p.t, nat: "", fa: !p.t, r: {} }); e.r = p.r; });
    Object.keys(byN).forEach(function (n) { var e = byN[n]; if (F.ct.on(e.nat) || (!e.nat && F.ct.allOn())) list.push(e); });
    return list;
  }
  // 20 players a page (Peridot 12/28), the page scrolls rather than the table, with page buttons under it. Sorting by a
  // column header sorts the whole list, not just the page shown; free agents and – stay at the bottom either way.
  var PER = 20, page = 0, psort = { col: "", dir: -1 };
  function playersTable() {
    var list = roster(pooled()).map(function (p) { return { p: p, x: p.fa ? null : sumOf(p, null, null) }; });
    if (!list.length) return '<p class="muted">No players match these filters.</p>';
    var name = function (e) { return e.p.n.toLowerCase(); };
    var ranked = list.filter(function (e) { return e.x && e.x[1] >= MIN_MAPS; }).sort(byR),
      few = list.filter(function (e) { return e.x && e.x[1] < MIN_MAPS; }).sort(byR),
      none = list.filter(function (e) { return !e.x && !e.p.fa; }).sort(function (a, b) { return tname(a.p.t).localeCompare(tname(b.p.t)) || name(a).localeCompare(name(b)); }),
      fas = list.filter(function (e) { return e.p.fa; }).sort(function (a, b) { return name(a).localeCompare(name(b)); });
    ranked.forEach(function (e, i) { e.rank = i + 1; });
    var maps = F.mp.onList(), rows = ranked.concat(few, none, fas);
    var COLS = [["rank", "#"], ["name", "Player"], ["team", "Team"], ["nat", "Country"], ["maps", "Maps"], ["r", "R"], ["ags", "Agents played"]].concat(maps.map(function (m) { return ["m:" + m, m]; }));
    if (psort.col) {
      var key = function (e) {
        var c = psort.col;
        if (c === "rank") return e.rank || null; if (c === "name") return name(e); if (c === "team") return e.p.fa ? null : tname(e.p.t).toLowerCase(); if (c === "nat") return e.p.nat ? e.p.nat.toLowerCase() : null;
        if (!e.x) return null; if (c === "maps") return e.x[1]; if (c === "r") return e.x[0] / e.x[1]; if (c === "ags") return agentsPlayed(e.p).length;
        var y = sumOf(e.p, c.slice(2), null); return y ? y[0] / y[1] : null;
      };
      var d = psort.dir;
      rows = rows.map(function (e, i) { return { e: e, k: key(e), i: i }; }).sort(function (a, b) {
        if (a.e.p.fa !== b.e.p.fa) return a.e.p.fa ? 1 : -1; // free agents always last
        if (a.k === null && b.k === null) return a.i - b.i; if (a.k === null) return 1; if (b.k === null) return -1;
        var v = typeof a.k === "number" ? d * (a.k - b.k) : (d === -1 ? a.k.localeCompare(b.k) : b.k.localeCompare(a.k));
        return v || a.i - b.i;
      }).map(function (x) { return x.e; });
    }
    var pages = Math.max(1, Math.ceil(rows.length / PER)); if (page >= pages) page = pages - 1; if (page < 0) page = 0;
    var shown = rows.slice(page * PER, page * PER + PER);
    var head = "<tr>" + COLS.map(function (c) { var s = psort.col === c[0] ? ' aria-sort="' + (psort.dir === -1 ? "descending" : "ascending") + '"' : ""; return '<th data-psort="' + esc(c[0]) + '"' + (c[0] === "name" ? ' class="rowh"' : "") + s + ">" + esc(c[1]) + "</th>"; }).join("") + "</tr>";
    var row = function (e) {
      var p = e.p, rank = e.rank ? "<td>" + e.rank + "</td>" : DASH, ags = e.x ? agentsPlayed(p) : [];
      return "<tr" + (p.fa ? ' class="fa"' : "") + ">" + rank + '<th class="rowh">' + C.pname(p.n) + '</th><td class="tm cut" title="' + esc(tname(p.t)) + '">' + tl(p.t) + "</td><td>" + (p.nat ? esc(p.nat) : '<span class="muted">–</span>') + "</td>" +
        (e.x ? "<td>" + e.x[1] + "</td>" + heatCell(e.x, lo, hi) + '<td class="ags">' + ags.map(function (a) { return C.agentChip(a[0], "×" + a[1]); }).join(" ") + "</td>" +
          maps.map(function (m) { return heatCell(sumOf(p, m, null), lo, hi); }).join("")
          : DASH + DASH + DASH + maps.map(function () { return DASH; }).join("")) + "</tr>";
    };
    var n = rows.length, from = page * PER + 1, to = Math.min(n, from + PER - 1);
    return '<p class="muted small">R is each player’s average rating over the maps that pass the filters (1.00 = average), best first. Players with fewer than ' + MIN_MAPS +
      " maps have no rank; players with no maps in these filters, then free agents, show – at the bottom. Click a column header to sort.</p>" +
      '<p class="pcount">Players ' + from + "–" + to + " of " + n + "</p>" +
      '<div class="pwrap"><table class="st ratings overall players"><thead>' + head + "</thead><tbody>" + shown.map(row).join("") + "</tbody></table></div>" + pager(pages);
  }
  // Page buttons: ‹ Previous, 1–20, 21–40, …, Next ›.
  function pager(pages) {
    if (pages < 2) return "";
    var b = function (i, label, aria) { return '<button type="button" class="pill' + (i === page ? " on" : "") + '"' + (i === page ? ' aria-current="page"' : "") + ' data-page="' + i + '"' + (aria ? ' aria-label="' + aria + '"' : "") + ">" + label + "</button>"; };
    var h = '<nav class="pager" aria-label="Pages of players">' + (page > 0 ? b(page - 1, "‹ Previous", "Previous page") : "");
    for (var i = 0; i < pages; i++) h += b(i, (i * PER + 1) + "–" + (i * PER + PER));
    return h + (page < pages - 1 ? b(page + 1, "Next ›", "Next page") : "") + "</nav>";
  }
  // Top 10 boards: all ticked agents together, then each meta agent that is ticked.
  function leaderboards() {
    var players = roster(pooled()).filter(function (p) { return !p.fa; });
    var ags = meta.filter(function (a) { return F.ag.on(a); }), ALL = "all";
    return '<p class="muted small">Top 10 by average R over the maps that pass the filters: first on every ticked agent together (at least ' + MIN_MAPS + " maps played), then on each ticked agent in the comps.</p><div class=\"lboards\">" +
      [ALL].concat(ags).map(function (a) {
        var every = a === ALL, list = players.map(function (p) { return { p: p, x: every ? sumOf(p, null, null) : sumOfAgent(p, a) }; })
          .filter(function (e) { return e.x && (!every || e.x[1] >= MIN_MAPS); }).sort(byR).slice(0, 10);
        var body = list.length ? list.map(function (e, i) { return '<tr><td data-v="' + (i + 1) + '">' + (i + 1) + '</td><th class="rowh">' + C.pname(e.p.n) + '</th><td class="tm" title="' + esc(tname(e.p.t)) + '">' + tl(e.p.t) + "</td>" + heatCell(e.x, lo, hi) + "</tr>"; }).join("")
          : '<tr><td colspan="4" class="muted">Nobody has played ' + (every ? MIN_MAPS + " maps" : esc(a)) + " in these filters yet.</td></tr>";
        return '<section class="lb"><h4' + (every ? ' class="allag">' + (F.ag.allOn() ? "All agents" : "Ticked agents") : ' style="' + C.agentStyle(a) + '">' + esc(a)) + '</h4><div class="wrap"><table class="st ratings fixed"><colgroup><col class="c-n"><col class="c-p"><col><col class="c-a"></colgroup><thead><tr><th>#</th><th class="rowh">Player</th><th>Team</th><th>Avg</th></tr></thead><tbody>' + body + "</tbody></table></div></section>";
      }).join("") + "</div>";
  }
  function sumOfAgent(p, agent) {
    var s = 0, c = 0;
    Object.keys(p.r).forEach(function (m) { if (!F.mp.on(m) || !p.r[m][agent]) return; s += p.r[m][agent][0]; c += p.r[m][agent][1]; });
    return c ? [s, c] : null;
  }
  function teamsView() {
    var ms = all.filter(function (m) { return F.cp.on(seasonOf(m) + "|" + compOf(m)) && F.mt.on(metaOf(m)); });
    return '<p class="muted small">Competition and Meta pick the matches. Team records count every map; Map and Agent filter the Maps and Agents tables. Country doesn’t apply here.</p>' +
      matchStats(ms, F.cp.onList().length > 1 || F.mt.onList().length > 1, F);
  }

  // ---------- sorting ----------
  function cellValue(td) {
    if (!td) return null;
    var d = td.getAttribute("data-v"); if (d !== null) return Number(d);
    var t = td.textContent.trim(); if (t === "–" || t === "") return null;
    var n = parseFloat(t.replace(/[^\d.+-]/g, "")); return /^[+-]?\d/.test(t) && isFinite(n) ? n : t.toLowerCase();
  }
  document.addEventListener("click", function (e) {
    var th = e.target.closest && e.target.closest("table.st thead th"); if (!th || th.hasAttribute("data-psort")) return;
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

  // ---------- page ----------
  // Old addresses still work: stats.html?view=agent&agent=Neon opens Players with only Neon ticked.
  var sub = "", BKEY = "blalorant.statsub";
  (function () { var q = new URLSearchParams(location.search); if (q.get("view")) sub = q.get("view"); })();
  function seasonOf(m) { return m.season || (m.nat ? (m.comp || "Matches") + " (national teams)" : "") || (!m.comp || /saturnalia/i.test(m.comp) ? "Season 0" : m.comp); }
  function compOf(m) { return m.comp || "Other matches"; }
  var SUBS = [["players", "Players"], ["top", "Top 10 by Agent"], ["teams", "Teams & Maps"]];
  function draw() {
    if (!/^(players|top|teams)$/.test(sub)) sub = "players";
    var body = !(ratingsData && (ratingsData.comps || ratingsData.players)) && sub !== "teams" ? '<p class="muted">No ratings yet: they start with the first finished official match.</p>'
      : sub === "top" ? leaderboards() : sub === "teams" ? teamsView() : playersTable();
    document.getElementById("pbody").innerHTML = body;
    document.getElementById("pfbar").innerHTML = filterBar();
    saveFilters();
  }
  function render() {
    try { sub = sub || sessionStorage.getItem(BKEY) || "players"; } catch (e) { sub = sub || "players"; }
    if (sub === "agent") sub = "players";
    setupFilters();
    var nav = function () { return '<div class="views stsubs" role="tablist" aria-label="Views">' + SUBS.map(function (x) { return '<button type="button" role="tab" class="pill' + (x[0] === sub ? " on" : "") + '" aria-selected="' + (x[0] === sub) + '" data-sub="' + x[0] + '">' + esc(x[1]) + "</button>"; }).join("") + "</div>"; };
    view.innerHTML = "<h2>Players</h2><div id=\"pnav\">" + nav() + '</div><div id="pfbar"></div><div id="pbody"></div>';
    draw();
    view.onclick = function (ev) {
      var b = ev.target.closest && ev.target.closest("button"); if (!b || !view.contains(b)) return;
      var f = function (k) { return F.list.filter(function (x) { return x.key === k; })[0]; };
      if (b.hasAttribute("data-sub")) { sub = b.getAttribute("data-sub"); openKey = ""; document.getElementById("pnav").innerHTML = nav(); }
      else if (b.hasAttribute("data-open")) { var k = b.getAttribute("data-open"); openKey = openKey === k ? "" : k; document.getElementById("pfbar").innerHTML = filterBar(); focusIn(openKey ? b.getAttribute("data-open") : ""); return; }
      else if (b.hasAttribute("data-f")) { var x = f(b.getAttribute("data-f")), o = b.getAttribute("data-o"); if (x.off[o]) delete x.off[o]; else x.off[o] = 1; }
      else if (b.hasAttribute("data-all")) f(b.getAttribute("data-all")).off = {};
      else if (b.hasAttribute("data-none")) { var y = f(b.getAttribute("data-none")); y.off = {}; y.opts.forEach(function (o) { y.off[o] = 1; }); }
      else if (b.hasAttribute("data-reset")) { F.list.forEach(function (x) { x.off = {}; }); openKey = ""; }
      else if (b.hasAttribute("data-page")) { page = +b.getAttribute("data-page"); draw(); var top = document.getElementById("pbody"); if (top) top.scrollIntoView({ block: "start" }); return; }
      else return;
      page = 0; // a new filter or view starts on the first page
      var keep = b.getAttribute("data-o"), kf = b.getAttribute("data-f");
      draw();
      // Keep the focus on the toggle that was pressed, so a keyboard user can carry on down the list.
      if (keep != null) { var again = view.querySelector('button[data-f="' + kf + '"][data-o="' + CSS.escape(keep) + '"]'); if (again) again.focus(); }
    };
  }
  // Players table headers sort the whole list (all pages); the other tables sort in place (below).
  document.addEventListener("click", function (e) {
    var th = e.target.closest && e.target.closest("th[data-psort]"); if (!th) return;
    var c = th.getAttribute("data-psort");
    psort = psort.col === c ? { col: c, dir: -psort.dir } : { col: c, dir: c === "name" || c === "team" || c === "nat" || c === "rank" ? 1 : -1 };
    page = 0; draw();
  });
  function focusIn(k) { if (!k) return; var first = view.querySelector("#fm-" + k + " button"); if (first) first.focus(); }
  // A click outside an open drop-down, or Esc, closes it.
  document.addEventListener("click", function (e) {
    if (!openKey || !F) return;
    if (e.target.closest && e.target.closest(".pfilter")) return;
    openKey = ""; var bar = document.getElementById("pfbar"); if (bar) bar.innerHTML = filterBar();
  });
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape" || !openKey) return;
    var k = openKey; openKey = ""; document.getElementById("pfbar").innerHTML = filterBar();
    var b = view.querySelector('button[data-open="' + k + '"]'); if (b) b.focus();
  });
  B.ready.then(function () { return C.playersReady; })
    .then(function () { return Promise.all([C.getJson("data/ratings.json").catch(function () { return null; }), C.getJson("rosters.json").catch(function () { return null; }), C.finished(false).catch(function () { return []; })]); })
    .then(function (r) { ratingsData = r[0]; meta = ((r[1] && r[1].meta) || []).map(function (m) { return m[0]; }); all = r[2] || [];
      var pm = {}; ((r[1] && r[1].teams) || []).forEach(function (t) { (t.comps || []).forEach(function (c) { pm[c.map] = 1; }); }); poolMaps = Object.keys(pm);
      render(); });
})();
