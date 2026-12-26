// Shared by the pages: reading the live data (scrambled, see src/live.ts), finished results, times, and the site title.
(function () {
  "use strict";
  var SHIFT = 23; // LIVE_SHIFT in src/live.ts
  var ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  var NOW = (function () { var m = /[?&]now=(\d+)/.exec(location.search); return m ? +m[1] : 0; })(); // for testing: ?now=<ms>
  var started = Date.now();
  function now() { return NOW ? NOW + (Date.now() - started) : Date.now(); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (ch) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]; }); }
  function decode(text) {
    var out = ""; text = text.trim();
    for (var i = 0; i < text.length; i++) { var k = ALPHABET.indexOf(text.charAt(i)); out += k < 0 ? text.charAt(i) : ALPHABET.charAt((k - SHIFT + 64) % 64); }
    var bin = atob(out), bytes = new Uint8Array(bin.length);
    for (var j = 0; j < bin.length; j++) bytes[j] = bin.charCodeAt(j);
    return JSON.parse(new TextDecoder().decode(bytes));
  }
  function getJson(f) { return fetch(f + "?t=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); }
  function live(file) {
    return fetch("data/" + (file || "live.dat") + "?t=" + Date.now(), { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error("none"); return r.text(); })
      .then(decode).catch(function () { return { matches: [] }; });
  }
  /** Finished matches: results.json plus anything finished since in the live data (by match id, no duplicates). */
  function finished(withExhibitions) {
    return Promise.all([getJson("data/results.json"), live()]).then(function (res) {
      var byK = {}, t = now();
      ((res[0] && res[0].matches) || []).forEach(function (m) { byK[m.k] = m; });
      (res[1].matches || []).forEach(function (m) { if (m.e <= t && !byK[m.k] && (withExhibitions || m.label !== "Exhibition")) byK[m.k] = m; });
      return Object.keys(byK).map(function (k) { return byK[k]; }).sort(function (a, b) { return a.s - b.s; });
    });
  }
  // One date style everywhere (design bible, Peridot 12/23), in the viewer's own time zone: "Wed, Dec 23", "7:00 AM EST" and
  // "Wed, Dec 23 · 7:00 AM EST". The spaces inside a date and inside a time don't break, so a narrow line breaks at the dot.
  function nb(s) { return s.replace(/\s/g, "\u00a0"); }
  function clock(ms) { return nb(new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZoneName: "short" })); }
  function day(ms) { return nb(new Date(ms).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })); }
  function when(ms) { return day(ms) + " \u00b7 " + clock(ms); }
  /** A team's name as HTML, swapped for its code on phones (style.css .tn-full / .tn-code), where long names broke mid-word. */
  function teamName(id, name) {
    var t = window.Brand && window.Brand.byId(id), n = t ? t.name : name || id;
    return '<span class="tn-full">' + esc(n) + '</span><span class="tn-code">' + esc(id) + "</span>";
  }
  /** The 🎥 link to a finished match's recap page (recap.html, one address per match). */
  function recapLink(k, id1, id2) {
    var nm = function (id) { var t = window.Brand && window.Brand.byId(id); return t ? t.name : id; };
    return '<a class="pill recap" href="recap.html?m=' + encodeURIComponent(k) + '" title="Recap" aria-label="Recap: ' + esc(nm(id1)) + " vs " + esc(nm(id2)) + '">🎥</a>';
  }
  // The site title (Settings tab) in the header and the browser tab.
  getJson("site.json").then(function (s) {
    if (!s || !s.title) return;
    var h = document.querySelector("h1.site-title");
    if (h) h.textContent = s.title;
    document.title = document.title.replace(/Blalorant/g, s.title);
  });
  // Each agent's cell colours (background, text): the same on every page.
  var AGENT_COLORS = {"Jett": ["#cfeefc", "#0b5e85"], "Raze": ["#ffb347", "#5a2a00"], "Waylay": ["#f5d0ff", "#6a1b7a"], "Neon": ["#1f5cf0", "#e9f3ff"], "Hush": ["#2e2e3a", "#c9c3ff"], "Reyna": ["#7b1fa2", "#ffd6ff"], "Phoenix": ["#ff6a00", "#3b1200"], "Iso": ["#3f51b5", "#ffe7f5"], "Yoru": ["#1a237e", "#8fd3ff"], "Sova": ["#456fb3", "#fffbe0"], "Fade": ["#4a3b52", "#f2c6c6"], "Breach": ["#b04e14", "#fff0e0"], "Kayo": ["#9fb4c7", "#0d2a40"], "Tejo": ["#e6c84f", "#3b2e00"], "Skye": ["#6fbf5a", "#0e2e06"], "Gekko": ["#b6f26b", "#2a4a00"], "Brimstone": ["#8a5a2b", "#ffe0b0"], "Astra": ["#5e2a84", "#ffd86e"], "Mikz": ["#ff8fb8", "#4a0a26"], "Omen": ["#3d3c6e", "#9fe6ff"], "Clove": ["#e3b5ff", "#3a0b5a"], "Harbor": ["#0f7c80", "#d4fff7"], "Viper": ["#1a7d33", "#e6ffd9"], "Cypher": ["#e8e0cc", "#3a3020"], "Killjoy": ["#ffe066", "#3a2c00"], "Deadlock": ["#c9d3dc", "#1c3d5a"], "Sage": ["#9ff0d8", "#0a4a3a"], "Vyse": ["#a8a8c8", "#2a0a4a"], "Chamber": ["#d4b26a", "#2a1e00"], "Veto": ["#b71c1c", "#ffe3e3"]};
  function agentStyle(a) { var c = AGENT_COLORS[a]; return c ? "background:" + c[0] + ";color:" + c[1] : ""; }
  function agentChip(a, extra) { return '<span class="agent-chip" style="' + agentStyle(a) + '">' + esc(a) + (extra != null && extra !== "" ? ' <span class="agent-val">' + esc(extra) + "</span>" : "") + "</span>"; }
  // Shared rule: every table sits in a box that scrolls sideways (.hscroll), unless something around it already scrolls.
  // Runs on load and whenever a page redraws, so new tables and new pages get it without doing anything.
  function scrollsX(el) { for (var a = el.parentElement; a && a !== document.body; a = a.parentElement) { var ox = getComputedStyle(a).overflowX; if (ox === "auto" || ox === "scroll") return true; } return false; }
  function wrapTables(root) {
    Array.prototype.forEach.call((root || document).querySelectorAll("table"), function (t) {
      if (t.parentElement && t.parentElement.classList.contains("hscroll")) return;
      if (scrollsX(t)) return;
      var w = document.createElement("div"); w.className = "hscroll"; t.parentNode.insertBefore(w, t); w.appendChild(t);
    });
  }
  function watchTables() {
    wrapTables(document);
    var pending = false;
    new MutationObserver(function () { if (pending) return; pending = true; requestAnimationFrame(function () { pending = false; wrapTables(document); }); })
      .observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", watchTables); else watchTables();
  // ---- Player reports (players.json) ----
  // A player's name, anywhere on the site, goes through pname(). A player the viewer has scouting information on gets a 🪪
  // and opens the full report in a pop-up (same tab). While testing ("Scouting for everyone" On) that is every player;
  // later it will be the logged-in manager's own players and pack pulls. Level, XP, nationality and the equipped item are
  // public; Valley and Peak are never shown, except to the commissioner (password, via the manager web app).
  var cards = {}, rep = { scouting: "none", meta: [], agents: [] };
  // Trophies (Peridot 12/26): event wins, from the Archive. A row of 🏆, one per win, each explaining its event on hover,
  // focus or tap. Teams with none show nothing. ?trophies=badge (or localStorage blalorant.trophies = "badge") shows the
  // badge draft instead: a pill per win with the event's name.
  var tro = { teams: {}, players: {} };
  var trophiesReady = getJson("data/trophies.json").then(function (d) { if (d) tro = d; }).catch(function () {});
  function trophyStyle() {
    var m = /[?&]trophies=(badge|icon)\b/.exec(location.search);
    try { if (m) localStorage.setItem("blalorant.trophies", m[1]); return localStorage.getItem("blalorant.trophies") || "icon"; } catch (e) { return m ? m[1] : "icon"; }
  }
  function trophyText(x, player) {
    var d = new Date(x.d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York" });
    var with_ = player && window.Brand && window.Brand.byId(x.t) ? " with " + window.Brand.byId(x.t).name : player ? " with " + x.t : "";
    return [x.n + " champion" + with_, "Won " + d + (x.vs ? ", beating " + x.vs + " " + x.sc + " in the " + String(x.fin || "final").toLowerCase() : "") + "."];
  }
  /** The trophy row for a team (id) or, with `player`, a player (name). Empty when there are none. */
  function trophyRow(key, player) {
    var list = ((player ? tro.players : tro.teams) || {})[key] || [];
    if (!list.length) return "";
    var badge = trophyStyle() === "badge";
    return '<ul class="trophies' + (badge ? " badges" : "") + '" aria-label="Trophies">' + list.map(function (x) {
      var tt = trophyText(x, player), say = tt[0] + ". " + tt[1], yr = new Date(x.d).getFullYear();
      return '<li><button type="button" class="trophy" aria-label="' + esc("🏆 " + say) + '"><span aria-hidden="true">🏆' + (badge ? ' <span class="tname">' + esc(x.n) + " " + esc(yr) + "</span>" : "") + "</span>" +
        '<span class="tip" aria-hidden="true"><b>' + esc((x.i ? x.i + " " : "") + tt[0]) + "</b>" + esc(tt[1]) + "</span></button></li>";
    }).join("") + "</ul>";
  }
  // A tap opens (or closes) a trophy's note: touch screens have no hover. Esc or a tap elsewhere closes it.
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("button.trophy");
    Array.prototype.forEach.call(document.querySelectorAll("button.trophy.open"), function (o) { if (o !== b) o.classList.remove("open"); });
    if (b) b.classList.toggle("open");
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") Array.prototype.forEach.call(document.querySelectorAll("button.trophy.open"), function (o) { o.classList.remove("open"); }); });
  var playersReady = getJson("players.json").then(function (d) {
    if (!d) return;
    rep = d; (d.players || []).forEach(function (p) { cards[p.n] = p; });
  }).catch(function () {}).then(managerScouting).then(function () { return trophiesReady; });
  // A manager logged in on My Team (code saved in this browser) has scouting information on their own players and the
  // players they pulled from packs: on every page, ask the manager web app for it (kept for 10 minutes in this tab), so
  // their 🪪 reports and proficiency show everywhere. Everyone else sees no proficiency once "Scouting for everyone" is Off.
  var SKEY = "blalorant.scout2", rollRows = null;
  function managerScouting() {
    var code = ""; try { code = sessionStorage.getItem("blalorant.mgrcode") || localStorage.getItem("blalorant.mgrcode") || ""; } catch (e) {}
    if (!code) { try { sessionStorage.removeItem(SKEY); } catch (e) {} return; }
    try { var c = JSON.parse(sessionStorage.getItem(SKEY) || "null"); if (c && c.code === code && Date.now() - c.at < 600000) { rollRows = c.rolls || null; scout(c.list); return; } } catch (e) {}
    var ask = getJson("site.json").then(function (st) {
      if (!st || !st.managerUrl) return;
      return fetch(st.managerUrl, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ action: "team", code: code }) })
        .then(function (r) { return r.json(); }).then(function (r) {
          if (!r || !r.ok || !(r.team || r.commish)) return;
          // The commissioner password (view-only) sends every player's hidden details.
          var list = r.commish ? r.players || [] : (r.team.players || []).map(function (p) { return { n: p.n, prof: p.prof, growth: p.growth }; }).concat(r.team.scouted || []);
          rollRows = r.commish ? r.rolls || [] : null;
          scout(list); try { sessionStorage.setItem(SKEY, JSON.stringify({ code: code, at: Date.now(), list: list, rolls: rollRows })); } catch (e) {}
        });
    }).catch(function () {});
    // Don't hold the page up for long if the manager service is slow.
    return Promise.race([ask, new Promise(function (ok) { setTimeout(ok, 6000); })]);
  }
  // Commissioner only (Peridot 12/22): what every player rolled on each map of a finished match, from the hidden Rolls
  // tab the manager web app sends after the commissioner password; null for everyone else. rollGrid: players down,
  // maps across, strength big with the agent, Valley-Peak roll and nudge under it. No proficiency.
  function rollsFor(k) { return rollRows ? rollRows.filter(function (r) { return String(r[0]) === k; }) : null; }
  function rollGrid(rows, mark) {
    var maps = [], players = [], cell = {};
    rows.forEach(function (r) {
      var mk = r[1] + "", pk = r[3] + "|" + r[4];
      if (maps.indexOf(mk) < 0) maps.push(mk);
      if (players.indexOf(pk) < 0) players.push(pk);
      cell[pk + "|" + mk] = r;
    });
    var mapName = {}; rows.forEach(function (r) { mapName[r[1] + ""] = r[2]; });
    var n2 = function (v, d) { return v === "" || v == null ? "–" : Number(v).toFixed(d); };
    return '<p class="muted small pad">Big number: the strength used on that map. Under it: the agent, the roll between the player\'s Valley and Peak (×) and the nudge (−0.50 to +0.60).</p>' +
      '<div class="scroll"><table class="reqs rolls"><thead><tr><th>Team</th><th class="rowh">Player</th>' + maps.map(function (k) { return "<th>" + esc(k) + ". " + esc(mapName[k]) + "</th>"; }).join("") + "</tr></thead><tbody>" +
      players.map(function (pk) {
        var t = pk.split("|")[0], n = pk.slice(t.length + 1);
        return "<tr><td>" + ((mark && mark(t)) || "") + " " + esc(t) + '</td><th class="rowh">' + pname(n) + "</th>" + maps.map(function (k) {
          var r = cell[pk + "|" + k]; if (!r) return '<td class="muted">–</td>';
          return '<td class="num roll"><b>' + n2(r[8], 2) + '</b><span class="rd"><span class="agent-chip" style="' + agentStyle(r[5]) + '">' + esc(r[5]) + "</span> ×" + n2(r[6], 3) + " " + (Number(r[7]) > 0 ? "+" : "") + n2(r[7], 2) + "</span></td>";
        }).join("") + "</tr>";
      }).join("") + "</tbody></table></div>";
  }
  function scouted(n) { var c = cards[n]; return !!(c && c.prof); }
  function pname(n) {
    if (!cards[n]) return esc(n);
    return '<button type="button" class="pname" data-player="' + esc(n) + '" title="Player report">' + esc(n) + (scouted(n) ? ' <span class="idcard" aria-label="(scouted)">🪪</span>' : "") + "</button>";
  }
  // ---- Cell shading (Peridot 12/15) ----
  // Colour stops [value, hue, saturation %, lightness %]; values between stops blend. Hue can go below 0 (magenta = -60).
  function blend(stops, v) {
    var a = stops[0], b = stops[stops.length - 1];
    if (v <= a[0]) b = a; else if (v >= b[0]) a = b;
    else for (var i = 1; i < stops.length; i++) if (v <= stops[i][0]) { a = stops[i - 1]; b = stops[i]; break; }
    var f = b[0] > a[0] ? (v - a[0]) / (b[0] - a[0]) : 0, m = function (k) { return a[k] + (b[k] - a[k]) * f; };
    return "background:hsl(" + Math.round((m(1) + 360) % 360) + "," + Math.round(m(2)) + "%," + Math.round(m(3)) + "%);color:#111";
  }
  // Expected proficiency at a level for a growth rate: 1 to start, then each level after the first adds 1 with a
  // growth-rate % chance (PGPv2 rolls levels 2-10 that way; LevelUp.gs rolls each later level the same way). Never above level.
  function expected(level, gr) { return Math.min(level, 1 + (level - 1) * gr / 100); }
  // Proficiency (Peridot 12/15): a fixed scale per player, red at 1, yellow halfway, vibrant green at the player's level
  // (the cap), so the colour shows the player's real strengths. The growth rate is compared separately by profMark().
  function profStyle(v, level) {
    var L = Math.max(2, Number(level) || 10);
    return blend([[1, 0, 85, 72], [(1 + L) / 2, 55, 95, 66], [L, 120, 80, 48]], Number(v));
  }
  // Marks vs growth rate removed (Peridot 12/15): kept as a no-op so callers stay simple.
  function profMark() { return ""; }
  // Growth rate, fixed scale (Peridot 12/15): red at 15 (lowest), yellow at 49.5 (median), green at 84 (highest).
  function grStyle(v) { return blend([[15, 0, 85, 72], [49.5, 55, 95, 66], [84, 120, 80, 48]], Number(v)); }
  // Proficiency style for a player by name (level and growth rate from players.json).
  function profStyleFor(n, agent, v) { var c = cards[n]; return profStyle(v, c ? c.lvl : 10); }
  function profMarkFor(n, agent, v) {
    var c = cards[n], i = (rep.agents || []).indexOf(agent);
    return profMark(v, c ? c.lvl : 10, c && c.gr && i >= 0 ? c.gr[i] : null);
  }
  // A contract (Peridot 12/26): {k: length, to: last season, opt: the season the team can add, ext: 1 once extended}.
  function contract(c) {
    if (!c || !c.k) return '<span class="muted">None</span>';
    return "<b>" + esc(c.k) + '</b> <span class="ctx">through Season ' + esc(c.to) + (c.opt ? ", team option for Season " + esc(c.opt) : c.ext ? ", extended" : "") + "</span>";
  }
  function report(n) {
    var c = cards[n]; if (!c) return "";
    var B = window.Brand, t = B && B.byId ? B.byId(c.t) : null, mk = B && B.mark ? B.mark(c.t) : "";
    var h = '<div class="pr-head"><h2 id="pr-title">' + esc(c.n) + (scouted(n) ? ' <span aria-hidden="true">🪪</span>' : "") + "</h2>" +
      '<button type="button" class="pr-x" data-close aria-label="Close">✕</button></div>' +
      '<dl class="pr-facts"><div><dt>' + (c.nt ? "Club" : "Team") + '</dt><dd>' + (mk ? mk + " " : "") + esc(t ? t.name : c.t || "Free agent") + "</dd></div>" +
      (c.nt && B && B.byId(c.nt) ? "<div><dt>National team</dt><dd>" + (B.mark(c.nt) ? B.mark(c.nt) + " " : "") + esc(B.byId(c.nt).name) + (c.nf ? " · in the five" : "") + "</dd></div>" : "") +
      (rep.contracts && c.t ? "<div><dt>Contract</dt><dd>" + contract(c.ct) + "</dd></div>" : "") +
      (c.orig && c.orig !== c.n ? "<div><dt>Original name</dt><dd>" + esc(c.orig) + "</dd></div>" : "") +
      (trophyRow(c.n, true) ? '<div class="pr-tro"><dt>Trophies</dt><dd>' + trophyRow(c.n, true) + "</dd></div>" : "") +
      "<div><dt>Nationality</dt><dd>" + esc(c.nat || "–") + "</dd></div>" +
      "<div><dt>Level</dt><dd>" + esc(c.lvl) + "</dd></div><div><dt>XP</dt><dd>" + esc(c.xp) + "</dd></div>" +
      "<div><dt>Equipped item</dt><dd>" + (c.item ? esc(c.item) : '<span class="muted">None</span>') + "</dd></div>" +
      (c.tags && c.tags.length ? "<div><dt>Tags</dt><dd>" + esc(c.tags.join(", ")) + "</dd></div>" : "") +
      (c.valley != null ? "<div><dt>Valley</dt><dd>" + esc(Number(c.valley).toFixed(2)) + "</dd></div><div><dt>Peak</dt><dd>" + esc(Number(c.peak).toFixed(2)) + "</dd></div>" : "") + "</dl>";
    if (!scouted(n)) return h + '<p class="muted">No scouting information on this player.</p>';
    var meta = rep.meta || [], order = meta.concat((rep.agents || []).filter(function (a) { return meta.indexOf(a) < 0; }));
    var idx = {}; (rep.agents || []).forEach(function (a, i) { idx[a] = i; });
    var sw = function (st, t) { return '<span class="pr-sw" style="' + st + '">' + t + "</span>"; }, L = Number(c.lvl) || 10;
    h += '<details class="pr-key"><summary><span aria-hidden="true">ⓘ</span> What do these colors mean?</summary>' +
      "<p><b>Proficiency</b> is how good the player is on that agent right now. It can never go above their level (" + esc(L) + "). " +
      sw(profStyle(1, L), "red") + " is 1, " + sw(profStyle((1 + L) / 2, L), "yellow") + " is halfway, and " + sw(profStyle(L, L), "green") + " is their level, so the colors show the player's real strengths.</p>" +
            "<p><b>Growth rate</b> is the chance (in %) of gaining a point on that agent each level. " + sw(grStyle(15), "red") + " is the lowest (15), " +
      sw(grStyle(49.5), "yellow") + " the middle (49.5) and " + sw(grStyle(84), "green") + " the highest (84).</p></details>";
    h += '<div class="hscroll"><table class="pr-table"><thead><tr><th>Agent</th><th>Proficiency</th><th>Growth rate</th></tr></thead><tbody>' +
      order.map(function (a) {
        var i = idx[a], pv = c.prof[i], g = c.gr[i], off = meta.indexOf(a) < 0;
        return "<tr" + (off ? ' class="off"' : "") + '><td><span class="agent-chip" style="' + agentStyle(a) + '">' + esc(a) + "</span>" + (off ? ' <span class="pr-tag">off-meta</span>' : "") + "</td>" +
          '<td class="num" style="' + profStyle(pv, c.lvl) + '">' + esc(pv) + profMark(pv, c.lvl, g) + "</td>" +
          (g === null || g === undefined ? "<td>–</td>" : '<td class="num" style="' + grStyle(g) + '">' + esc(g) + "</td>") + "</tr>";
      }).join("") + "</tbody></table></div>" +
      '<p class="muted pr-note">Meta agents (used in the comps) first, most-used first; then off-meta agents.</p>';
    return h;
  }
  var dlg = null, lastFocus = null;
  function openReport(n) {
    if (!cards[n]) return;
    if (!dlg) {
      dlg = document.createElement("dialog"); dlg.className = "pr-dialog"; dlg.setAttribute("aria-labelledby", "pr-title");
      dlg.addEventListener("click", function (e) { if (e.target === dlg || (e.target.closest && e.target.closest("[data-close]"))) dlg.close(); });
      dlg.addEventListener("close", function () { if (lastFocus && lastFocus.focus) lastFocus.focus(); });
      document.body.appendChild(dlg);
    }
    lastFocus = document.activeElement;
    dlg.innerHTML = '<div class="pr-body">' + report(n) + "</div>";
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
    var x = dlg.querySelector(".pr-x"); if (x) x.focus();
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("button.pname");
    if (b) { e.preventDefault(); openReport(b.getAttribute("data-player")); }
  });

  // Scouting information sent by the manager web app (their own players and the players they pulled from packs):
  // fills in the full report for those names, so the 🪪 pop-up works for them even when the public file has no reports.
  function scout(list) {
    (list || []).forEach(function (x) {
      if (!x || !x.n || !x.prof) return;
      if (!rep.agents || !rep.agents.length) rep.agents = Object.keys(x.prof);
      var c = cards[x.n] || (cards[x.n] = { n: x.n, t: "", nat: x.nat || "", lvl: x.lvl || "", xp: "", item: "" });
      c.prof = rep.agents.map(function (a) { return x.prof[a] != null ? x.prof[a] : 0; });
      c.gr = rep.agents.map(function (a) { return x.growth && x.growth[a] != null ? x.growth[a] : null; });
      if (x.valley != null) { c.valley = x.valley; c.peak = x.peak; } // commissioner only
    });
  }
  /** Proficiency (Current Stat) of a scouted player on an agent; null when the player isn't scouted (🪪). `shown` is a
   *  value published with the page (only there when scouting is on for everyone): used first, so a finished map keeps
   *  the value it was played with. */
  function prof(n, agent, shown) {
    var c = cards[n]; if (!c || !c.prof) return null;
    if (shown !== undefined && shown !== null) return shown;
    var i = (rep.agents || []).indexOf(agent); return i >= 0 && c.prof[i] != null ? c.prof[i] : null;
  }
  window.Common = { metaAgents: function () { return (rep.meta || []).slice(); }, prof: prof, profStyle: profStyle, profStyleFor: profStyleFor, profMark: profMark, profMarkFor: profMarkFor, grStyle: grStyle, expected: expected, scouted: scouted, scout: scout, rollsFor: rollsFor, rollGrid: rollGrid, playersReady: playersReady, pname: pname, card: function (n) { return cards[n] || null; }, openReport: openReport, wrapTables: wrapTables, agentStyle: agentStyle, agentChip: agentChip, now: now, esc: esc, getJson: getJson, live: live, finished: finished, clock: clock, day: day, when: when, teamName: teamName, recapLink: recapLink, contract: contract, trophyRow: trophyRow, contractsOn: function () { return !!rep.contracts; } };
})();
