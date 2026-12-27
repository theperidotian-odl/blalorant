// Site colours: one fixed theme, "Forest and peridot" (commissioner 2026-12-27; it replaced the five time-of-day palettes).
// Neutral white or charcoal pages; deep forest green on buttons, tabs and table headers, a peridot line under the header.
// Light or dark follows the viewer's device unless they pick one in Settings. Every pair used for text meets WCAG AA
// contrast in both (see tools/contrast.mjs).
// A signed-in manager (My Team) sees their own team's colours in place of the greens: the main colour on buttons, tabs and
// the site title, shaded until it reads at 4.5 to 1, and the second colour as the line under the header. Teams with no
// colours yet keep the greens. Also the viewer's saved choices (followed team, colorblind mode).
//
// Loaded in <head> without defer on every page, so the colours are set before the page is drawn.

(function () {
  "use strict";

  // bg: page, panel: cards and tables, stripe/hover: table rows, line: borders, muted: secondary text,
  // accent/accentInk: table headers, buttons, active tabs; head/headInk: the page header; rule: the line under the header;
  // follow: a followed team's rows; chip/chipInk: the title strip at the top of the header.
  var PALETTES = {
    light: { bg: "#f5f5f3", panel: "#ffffff", stripe: "#fafaf8", hover: "#efefec", line: "#e1e1dd", muted: "#5c5f63", accent: "#2d5e36", accentInk: "#ffffff",
      head: "#ffffff", headInk: "#1c1f23", rule: "#b3cf3f", follow: "#f2f7dc", focus: "#2d5e36", chip: "#ffffff", chipInk: "#1c1f23" },
    dark: { bg: "#121314", panel: "#1b1c1e", stripe: "#202123", hover: "#27292b", line: "#333538", muted: "#a9adb2", accent: "#8fcf8f", accentInk: "#0f2412",
      head: "#1b1c1e", headInk: "#e8eaed", rule: "#b3cf3f", follow: "#272c18", focus: "#8fcf8f", chip: "#1b1c1e", chipInk: "#e8eaed" },
  };
  var INK = { light: "#1c1f23", dark: "#e8eaed" };

  function hex(h) { return [1, 3, 5].map(function (i) { return parseInt(h.substr(i, 2), 16); }); }
  function mix(a, b, t) {
    if (a === b || t <= 0) return a;
    if (t >= 1) return b;
    var x = hex(a), y = hex(b);
    return "#" + x.map(function (v, i) { var n = Math.round(v + (y[i] - v) * t); return (n < 16 ? "0" : "") + n.toString(16); }).join("");
  }
  function lum(h) {
    var c = hex(h).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  function ratio(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  var HEX = /^#[0-9a-fA-F]{6}$/;

  /** The theme with a manager's team colours in place of the greens: { primary, secondary } as #rrggbb. */
  function teamPalette(base, s, t) {
    var p = {}, to = s === "light" ? "#000000" : "#ffffff";
    Object.keys(base).forEach(function (k) { p[k] = base[k]; });
    var acc = to, ink = "#000000";
    for (var i = 0; i <= 25; i++) {
      var c = mix(t.primary.toLowerCase(), to, i / 25), k2 = ratio(c, "#000000") >= ratio(c, "#ffffff") ? "#000000" : "#ffffff";
      if (ratio(c, base.panel) >= 4.5 && ratio(c, base.bg) >= 4.5 && ratio(c, k2) >= 4.5) { acc = c; ink = k2; break; }
    }
    p.accent = p.focus = acc; p.accentInk = ink;
    p.rule = HEX.test(t.secondary || "") ? t.secondary.toLowerCase() : t.primary.toLowerCase();
    var f = s === "light" ? 0.1 : 0.16;
    while (f > 0 && (ratio(base.muted, mix(base.panel, t.primary.toLowerCase(), f)) < 4.5 || ratio(INK[s], mix(base.panel, t.primary.toLowerCase(), f)) < 4.5)) f -= 0.02;
    p.follow = mix(base.panel, t.primary.toLowerCase(), Math.max(0, f));
    return p;
  }

  var darkQuery = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  // Light or dark: the viewer's own pick (Settings, saved on this device) or else the device's setting.
  function scheme() { return prefs.theme === "dark" || prefs.theme === "light" ? prefs.theme : darkQuery && darkQuery.matches ? "dark" : "light"; }
  function applyTheme() {
    if (prefs.theme) root.setAttribute("data-theme", prefs.theme); else root.removeAttribute("data-theme");
    root.style.colorScheme = scheme();
  }

  // The signed-in manager's team (My Team keeps its id; the colours are kept beside it, since branding.json loads later).
  function both(k) { try { return sessionStorage.getItem(k) || localStorage.getItem(k) || ""; } catch (e) { return ""; } }
  function mgrColors() {
    var id = both("blalorant.mgrteam"), c = null;
    if (!id) return null;
    try { c = JSON.parse(both("blalorant.mgrcolors") || "null"); } catch (e) { c = null; }
    return c && c.id === id && HEX.test(c.primary || "") ? c : null;
  }

  var root = document.documentElement, current = "";
  function apply() {
    var s = scheme(), t = mgrColors(), p = t ? teamPalette(PALETTES[s], s, t) : PALETTES[s];
    var vars = { "--ink": INK[s] };
    Object.keys(p).forEach(function (k) { vars["--" + k.replace(/[A-Z]/g, function (c) { return "-" + c.toLowerCase(); })] = p[k]; });
    var key = JSON.stringify(vars);
    clock();
    if (key === current) return;
    current = key;
    Object.keys(vars).forEach(function (k) { root.style.setProperty(k, vars[k]); });
    root.classList.toggle("teamtheme", !!t);
  }

  // The simulation calendar (commissioner, 2026-12-10): calendar.json, built from the Command Center's Calendar tab, maps
  // real time to the sim's own date. From each row's real start the sim clock runs at real speed until the next row.
  // Kept on this device too, so the header shows the sim date before the file loads.
  var cal = null;
  try { cal = JSON.parse(localStorage.getItem("blalorant.cal") || "null"); } catch (e) { cal = null; }
  var SimClock = window.SimClock = {
    /** The sim moment (ms of a clock with no time zone: read it as UTC) at a real moment, or null before the calendar starts. */
    at: function (ms) {
      var rows = (cal && cal.rows) || [], row = null;
      rows.forEach(function (r) { if (r.real <= ms) row = r; });
      return row ? row.sim + (ms - row.real) : null;
    },
    /** "Sun, June 18, 2017", with " · 8:55 AM" when time is true. */
    fmt: function (sim, time) {
      var d = new Date(sim), o = { timeZone: "UTC", weekday: "short", month: "long", day: "numeric", year: "numeric" };
      return d.toLocaleDateString("en-US", o) + (time ? " · " + d.toLocaleTimeString("en-US", { timeZone: "UTC", hour: "numeric", minute: "2-digit" }) : "");
    },
    ready: null
  };
  SimClock.ready = (window.fetch ? fetch("calendar.json?t=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; }) : Promise.resolve(null))
    .then(function (j) { if (j && j.rows) { cal = j; try { localStorage.setItem("blalorant.cal", JSON.stringify(j)); } catch (e) { /* private mode */ } clock(); } })
    .catch(function () { /* keep the saved copy */ });

  // The header's clock: the sim's weekday, date and time.
  function clock() {
    var el = document.getElementById("todclock");
    if (!el || !window.SimClock) return;
    var sim = window.SimClock.at(Date.now());
    var text = sim === null ? "" : "📅 " + window.SimClock.fmt(sim, true);
    if (el.textContent !== text) { el.textContent = text; el.title = sim === null ? "" : "Simulation date"; }
  }

  // ---- Saved choices (this device only) -----------------------------------------------------------

  function read(k) { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } }
  function write(k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) { /* private mode: keep it for this page only */ } }
  // emoji: the team-emoji pattern behind live cards, on unless the viewer turned it off (commissioner 2026-12-11).
  var prefs = { follow: read("blalorant.follow"), cb: read("blalorant.colorblind") === "1", theme: read("blalorant.theme"), emoji: read("blalorant.noemoji") !== "1" };
  function applyCb() { root.classList.toggle("cb", prefs.cb); root.classList.toggle("noemoji", !prefs.emoji); }

  window.Prefs = {
    followed: function () { return prefs.follow; },
    setFollowed: function (id) { prefs.follow = id || ""; write("blalorant.follow", prefs.follow); changed(); },
    colorblind: function () { return prefs.cb; },
    setColorblind: function (on) { prefs.cb = !!on; write("blalorant.colorblind", on ? "1" : ""); applyCb(); changed(); },
    emojiBg: function () { return prefs.emoji; },
    setEmojiBg: function (on) { prefs.emoji = !!on; write("blalorant.noemoji", on ? "" : "1"); applyCb(); changed(); },
    /** "light" or "dark", as the page is showing now. */
    scheme: function () { return scheme(); },
    /** Switches between light and dark and remembers it on this device. */
    setScheme: function (s) { prefs.theme = s === "dark" || s === "light" ? s : ""; write("blalorant.theme", prefs.theme); applyTheme(); current = ""; apply(); changed(); },
    tick: function () { clock(); },
    /** Saves the signed-in manager's team colours (null on sign-out) and recolours the page. t: a branding.json team. */
    setTeamColors: function (t) {
      var v = t && HEX.test(t.primary || "") ? JSON.stringify({ id: t.id, primary: t.primary, secondary: t.secondary || "" }) : "";
      try {
        if (v) { sessionStorage.setItem("blalorant.mgrcolors", v); if (localStorage.getItem("blalorant.mgrteam")) localStorage.setItem("blalorant.mgrcolors", v); }
        else { sessionStorage.removeItem("blalorant.mgrcolors"); localStorage.removeItem("blalorant.mgrcolors"); }
      } catch (e) { /* private mode */ }
      current = ""; apply(); changed();
    },
    /** The signed-in manager's team id, or "". */
    managerTeam: function () { return both("blalorant.mgrteam"); },
    palettes: PALETTES,
    ink: INK,
    teamPalette: teamPalette,
  };
  function changed() { window.dispatchEvent(new CustomEvent("prefs")); }

  applyCb();
  applyTheme();
  apply();
  setInterval(clock, 5000);
  // Signing in or out in another tab changes the saved team: follow it here too.
  if (window.addEventListener) window.addEventListener("storage", function (e) { if (!e.key || /^blalorant\.mgr(team|colors)$/.test(e.key)) { current = ""; apply(); } });
  if (darkQuery && darkQuery.addEventListener) darkQuery.addEventListener("change", function () { applyTheme(); current = ""; apply(); changed(); });
  document.addEventListener("DOMContentLoaded", apply);
})();
