// Commissioner console (Peridot 12/28): press ` (backtick) on any page, or tap the site title 5 times on a phone, and a
// command box drops down. Typing the commissioner password signs this browser in (the same password as the My Team code
// box, checked by the manager web app; nothing secret is in this file). While signed in, every page shows the hidden
// player details the web app sends. Type "help" for the commands.
(function () {
  "use strict";
  var KEY = "blalorant.mgrcode", SKEY = "blalorant.scout2", box = null, out = null, input = null, url = null, busy = false, history = [], hpos = 0;
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (ch) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]; }); }
  function saved() { try { return sessionStorage.getItem(KEY) || localStorage.getItem(KEY) || ""; } catch (e) { return ""; } }
  function isOn() { try { return sessionStorage.getItem("blalorant.cmode") === "1" || localStorage.getItem("blalorant.cmode") === "1"; } catch (e) { return false; } }
  function managerUrl() {
    if (url !== null) return Promise.resolve(url);
    return fetch("site.json?t=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : {}; })
      .then(function (s) { url = (s && s.managerUrl) || ""; return url; }).catch(function () { url = ""; return ""; });
  }
  function ask(body) {
    return managerUrl().then(function (u) {
      if (!u) throw new Error("The manager web app isn't set up, so the console can't reach the sheet.");
      return fetch(u, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body) }).then(function (r) { return r.json(); });
    });
  }
  function say(text, kind) {
    var line = document.createElement("div");
    line.className = "con-line" + (kind ? " con-" + kind : "");
    line.textContent = text;
    out.appendChild(line); out.scrollTop = out.scrollHeight;
  }
  var COMMANDS = {
    help: { about: "Show this list.", run: function () {
      Object.keys(COMMANDS).forEach(function (k) { say(k + (COMMANDS[k].args ? " " + COMMANDS[k].args : "") + "  " + COMMANDS[k].about); });
      if (!isOn()) say("Type the commissioner password on its own to sign in.", "muted");
    } },
    status: { about: "Say whether commissioner mode is on in this browser.", run: function () {
      say(isOn() ? "Commissioner mode is on in this browser." : "Commissioner mode is off.");
    } },
    logout: { about: "Turn commissioner mode off in this browser.", run: function () {
      try { [sessionStorage, localStorage].forEach(function (s) { s.removeItem(KEY); s.removeItem("blalorant.cmode"); s.removeItem(SKEY); s.removeItem("blalorant.scout"); s.removeItem("blalorant.mgrteam"); s.removeItem("blalorant.mgrnation"); }); } catch (e) {}
      say("Signed out. Reloading…", "ok"); setTimeout(function () { location.reload(); }, 600);
    } },
    clear: { about: "Clear the console.", run: function () { out.innerHTML = ""; } }
  };
  function signIn(pw) {
    busy = true; say("Checking…", "muted");
    return ask({ action: "team", code: pw }).then(function (r) {
      if (r && r.ok && r.commish) {
        try { sessionStorage.setItem(KEY, pw); localStorage.setItem(KEY, pw); sessionStorage.setItem("blalorant.cmode", "1"); localStorage.setItem("blalorant.cmode", "1"); sessionStorage.removeItem(SKEY); } catch (e) {}
        say("Commissioner mode on. Reloading…", "ok"); setTimeout(function () { location.reload(); }, 600);
      } else say((r && r.error && /Too many/.test(r.error)) ? r.error : "Unknown command. Type help for the list.", "bad");
    }).catch(function (e) { say(e.message || "Couldn't reach the sheet.", "bad"); }).then(function () { busy = false; });
  }
  function run(line) {
    var t = line.trim(); if (!t || busy) return;
    history.push(t); hpos = history.length;
    var parts = t.split(/\s+/), cmd = COMMANDS[parts[0].toLowerCase()];
    if (cmd) { say("> " + parts[0], "echo"); cmd.run(parts.slice(1), t.slice(parts[0].length).trim()); return; }
    say("> ••••••", "echo"); // could be the password: never echo it
    if (t.length >= 8) signIn(t); else say("Unknown command. Type help for the list.", "bad");
  }
  function build() {
    var css = document.createElement("style");
    css.textContent = ".con{position:fixed;left:0;right:0;top:0;z-index:9999;background:var(--panel,#111);color:var(--ink,#eee);border-bottom:2px solid var(--accent,#9c6);" +
      "box-shadow:0 6px 20px rgba(0,0,0,.35);font:14px/1.4 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;max-width:100vw}" +
      ".con[hidden]{display:none}.con-out{max-height:40vh;overflow:auto;padding:10px 14px 4px}.con-line{white-space:pre-wrap;word-break:break-word}" +
      ".con-muted,.con-echo{color:var(--muted,#999)}.con-ok{color:var(--accent,#9c6)}.con-bad{color:#e66}" +
      ".con-row{display:flex;gap:8px;align-items:center;padding:6px 14px 10px}.con-row label{color:var(--accent,#9c6)}" +
      ".con-row input{flex:1;min-width:0;background:transparent;border:1px solid var(--line,#444);color:inherit;font:inherit;padding:6px 8px;border-radius:4px}" +
      ".con-row input:focus{outline:2px solid var(--focus,#9c6);outline-offset:1px}.con-row button{font:inherit;background:transparent;color:inherit;border:1px solid var(--line,#444);border-radius:4px;padding:6px 10px;cursor:pointer}";
    document.head.appendChild(css);
    box = document.createElement("div"); box.className = "con"; box.hidden = true; box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "Console");
    box.innerHTML = '<div class="con-out" aria-live="polite"></div><form class="con-row"><label for="con-in">&gt;</label>' +
      '<input id="con-in" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Type a command, or help"><button type="button" class="con-x" aria-label="Close console">✕</button></form>';
    document.body.appendChild(box);
    out = box.querySelector(".con-out"); input = box.querySelector("input");
    box.querySelector("form").addEventListener("submit", function (e) { e.preventDefault(); var v = input.value; input.value = ""; run(v); });
    box.querySelector(".con-x").addEventListener("click", close);
    input.addEventListener("keydown", function (e) {
      if (e.key === "Escape" || e.key === "`") { e.preventDefault(); close(); }
      else if (e.key === "ArrowUp" && history.length) { e.preventDefault(); hpos = Math.max(0, hpos - 1); input.value = history[hpos]; }
      else if (e.key === "ArrowDown" && history.length) { e.preventDefault(); hpos = Math.min(history.length, hpos + 1); input.value = history[hpos] || ""; }
    });
    say(isOn() ? "Commissioner mode is on. Type help for the commands." : "Console. Type help for the commands.", "muted");
  }
  function open() { if (!box) build(); box.hidden = false; input.focus(); }
  function close() { if (box) box.hidden = true; }
  function typing(el) { return el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)); }
  document.addEventListener("keydown", function (e) {
    if (e.key !== "`" || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
    e.preventDefault(); if (box && !box.hidden) close(); else open();
  });
  // Phones: 5 taps on the site title within 3 seconds.
  var taps = [];
  document.addEventListener("click", function (e) {
    if (!e.target.closest || !e.target.closest("h1.site-title")) return;
    var t = Date.now(); taps = taps.filter(function (x) { return t - x < 3000; }); taps.push(t);
    if (taps.length >= 5) { taps = []; open(); }
  });
  window.Console = { open: open, close: close, on: isOn, ask: ask, say: function (t, k) { if (box) say(t, k); }, add: function (name, def) { COMMANDS[name] = def; } };
  // A saved code that isn't the commissioner's (a manager signed in on My Team) leaves the mode off.
  if (isOn() && !saved()) { try { sessionStorage.removeItem("blalorant.cmode"); localStorage.removeItem("blalorant.cmode"); } catch (e) {} }
})();
