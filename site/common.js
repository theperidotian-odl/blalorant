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
  window.Common = { now: now, esc: esc, getJson: getJson, live: live, finished: finished, clock: clock, day: day };
})();
