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
  function live() {
    return fetch("data/live.dat?t=" + Date.now(), { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error("none"); return r.text(); })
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
  function clock(ms) { return new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); }
  function day(ms) { return new Date(ms).toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" }); }
  // The site title (Settings tab) in the header and the browser tab.
  getJson("site.json").then(function (s) {
    if (!s || !s.title) return;
    var h = document.querySelector("h1.site-title");
    if (h) h.textContent = s.title;
    document.title = document.title.replace(/Blalorant/g, s.title);
  });
  // Each agent's cell colours (background, text): the same on every page.
  var AGENT_COLORS = {"Jett": ["#cfeefc", "#0b5e85"], "Raze": ["#ffb347", "#5a2a00"], "Waylay": ["#f5d0ff", "#6a1b7a"], "Neon": ["#2f6bff", "#e9f3ff"], "Hush": ["#2e2e3a", "#c9c3ff"], "Reyna": ["#7b1fa2", "#ffd6ff"], "Phoenix": ["#ff6a00", "#fff3c4"], "Iso": ["#3f51b5", "#ffe7f5"], "Yoru": ["#1a237e", "#8fd3ff"], "Sova": ["#5c86c9", "#fffbe0"], "Fade": ["#4a3b52", "#f2c6c6"], "Breach": ["#c2591a", "#fff0e0"], "Kayo": ["#9fb4c7", "#0d2a40"], "Tejo": ["#e6c84f", "#3b2e00"], "Skye": ["#6fbf5a", "#0e2e06"], "Gekko": ["#b6f26b", "#2a4a00"], "Brimstone": ["#8a5a2b", "#ffe0b0"], "Astra": ["#5e2a84", "#ffd86e"], "Mikz": ["#ff8fb8", "#4a0a26"], "Omen": ["#3d3c6e", "#9fe6ff"], "Clove": ["#e3b5ff", "#3a0b5a"], "Harbor": ["#0f7c80", "#d4fff7"], "Viper": ["#1f8a3a", "#e6ffd9"], "Cypher": ["#e8e0cc", "#3a3020"], "Killjoy": ["#ffe066", "#3a2c00"], "Deadlock": ["#c9d3dc", "#1c3d5a"], "Sage": ["#9ff0d8", "#0a4a3a"], "Vyse": ["#a8a8c8", "#2a0a4a"], "Chamber": ["#d4b26a", "#2a1e00"], "Veto": ["#b71c1c", "#ffe3e3"]};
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
  window.Common = { wrapTables: wrapTables, agentStyle: agentStyle, agentChip: agentChip, now: now, esc: esc, getJson: getJson, live: live, finished: finished, clock: clock, day: day };
})();
