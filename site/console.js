// Commissioner console (Peridot 12/28), computers only: click an empty side of the page (outside the centred column), type
// the console number and press Enter, and a command box drops down. Only a hash of the number is in this file, and the
// number only opens the box: seeing hidden details and rebuilding need the commissioner password ("login"), checked by
// the manager web app and remembered on this computer. Type "help" for the commands.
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
    login: { args: "<password>", about: "Sign in with the commissioner password (remembered on this computer).", run: function (a, rest) { if (rest) signIn(rest); else say("Type login, a space, then the password.", "bad"); } },
    players: { args: "[name, team or nation]", about: "Every player with every detail: level, Valley, Peak, contract, and each agent's proficiency and growth.", run: function (a, rest) { players(rest); } },
    rebuild: { about: "Rebuild the site from the sheet now (2 to 4 minutes).", run: function () {
      if (!isOn()) { say("Sign in first: login <password>.", "bad"); return; }
      busy = true; say("Asking GitHub…", "muted");
      ask({ action: "rebuild", code: saved() }).then(function (r) { say(r && r.ok ? r.message : (r && r.error) || "No answer.", r && r.ok ? "ok" : "bad"); })
        .catch(function (e) { say(e.message || "Couldn't reach the sheet.", "bad"); }).then(function () { busy = false; });
    } },
    clear: { about: "Clear the console.", run: function () { out.innerHTML = ""; if (table) table.innerHTML = ""; } },
    close: { about: "Close the console (Esc does too).", run: function () { close(); } }
  };
  var table = null;
  function num(v, d) { return v == null || v === "" || isNaN(v) ? "" : (+v).toFixed(d == null ? 0 : d); }
  function contractText(c) { return c && c.type ? c.type + " from Season " + c.from + (c.ext ? " (" + c.ext + ")" : "") : ""; }
  function teamLabel(id) { var t = window.Brand && window.Brand.byId && window.Brand.byId(id); return t ? t.name : id || "Free agent"; }
  function chip(a, v, g) {
    var C = window.Common, extra = num(v) + (g ? " +" + num(g, 2) : "");
    return C && C.agentChip ? C.agentChip(a, extra) : '<span class="agent-chip">' + esc(a) + " " + esc(extra) + "</span>";
  }
  function players(filter) {
    if (!isOn()) { say("Sign in first: login <password>.", "bad"); return; }
    busy = true; say("Fetching every player…", "muted");
    ask({ action: "team", code: saved() }).then(function (r) {
      if (!r || !r.ok || !r.commish) { say((r && r.error) || "The sheet didn't send the players.", "bad"); return; }
      var f = (filter || "").toLowerCase(), list = (r.players || []).filter(function (p) {
        return !f || [p.n, p.team, teamLabel(p.team), p.nat].some(function (x) { return String(x || "").toLowerCase().indexOf(f) >= 0; });
      }).sort(function (a, b) { return String(a.team || "~").localeCompare(String(b.team || "~")) || String(a.n).localeCompare(String(b.n)); });
      say(list.length + " player" + (list.length === 1 ? "" : "s") + (f ? ' matching "' + filter + '"' : "") + ". Agents are best first: proficiency, then growth.", "ok");
      table.innerHTML = list.length ? '<table class="con-t"><thead><tr><th>Player</th><th>Team</th><th>Nation</th><th>Lv</th><th>Valley</th><th>Peak</th><th>Contract</th><th>Pulled by</th><th>Agents</th></tr></thead><tbody>' +
        list.map(function (p) {
          var ag = Object.keys(p.prof || {}).sort(function (a, b) { return (p.prof[b] || 0) - (p.prof[a] || 0); });
          return "<tr><th>" + esc(p.n) + "</th><td>" + esc(teamLabel(p.team)) + "</td><td>" + esc(p.nat) + "</td><td>" + esc(p.lvl) + "</td><td>" + esc(num(p.valley, 2)) + "</td><td>" + esc(num(p.peak, 2)) +
            "</td><td>" + esc(contractText(p.contract)) + "</td><td>" + esc(p.pulledBy || "") + '</td><td class="con-ag">' + ag.map(function (a) { return chip(a, p.prof[a], p.growth && p.growth[a]); }).join(" ") + "</td></tr>";
        }).join("") + "</tbody></table>" : "";
    }).catch(function (e) { say(e.message || "Couldn't reach the sheet.", "bad"); }).then(function () { busy = false; });
  }
  function signIn(pw) {
    busy = true; say("Checking…", "muted");
    return ask({ action: "team", code: pw }).then(function (r) {
      if (r && r.ok && r.commish) {
        try { sessionStorage.setItem(KEY, pw); localStorage.setItem(KEY, pw); sessionStorage.setItem("blalorant.cmode", "1"); localStorage.setItem("blalorant.cmode", "1"); sessionStorage.removeItem(SKEY); } catch (e) {}
        say("Commissioner mode on. Reloading…", "ok"); setTimeout(function () { location.reload(); }, 600);
      } else say((r && r.error && /Too many/.test(r.error)) ? r.error : "That isn't the commissioner password.", "bad");
    }).catch(function (e) { say(e.message || "Couldn't reach the sheet.", "bad"); }).then(function () { busy = false; });
  }
  function run(line) {
    var t = line.trim(); if (!t || busy) return;
    history.push(t); hpos = history.length;
    var parts = t.split(/\s+/), cmd = COMMANDS[parts[0].toLowerCase()];
    if (cmd) { say("> " + (parts[0].toLowerCase() === "login" ? "login ••••••" : t), "echo"); cmd.run(parts.slice(1), t.slice(parts[0].length).trim()); return; }
    say("> " + t, "echo"); say("Unknown command. Type help for the list.", "bad");
  }
  function build() {
    var css = document.createElement("style");
    css.textContent = ".con{position:fixed;left:0;right:0;top:0;z-index:9999;background:var(--panel,#111);color:var(--ink,#eee);border-bottom:2px solid var(--accent,#9c6);" +
      "box-shadow:0 6px 20px rgba(0,0,0,.35);font:14px/1.4 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;max-width:100vw}" +
      ".con[hidden]{display:none}.con-out{max-height:40vh;overflow:auto;padding:10px 14px 4px}.con-line{white-space:pre-wrap;word-break:break-word}" +
      ".con-t{border-collapse:collapse;font:13px/1.3 system-ui,sans-serif;margin:0 14px 10px}.con-t th,.con-t td{border-bottom:1px solid var(--line,#444);padding:4px 6px;text-align:left;vertical-align:top;white-space:nowrap}" +
      ".con-t td.con-ag{white-space:normal;min-width:420px}.con-t .agent-chip{display:inline-block;margin:1px 0;padding:1px 6px;border-radius:4px;font-size:12px}.con-tbl{max-height:55vh;overflow:auto}" +
      ".con-muted,.con-echo{color:var(--muted,#999)}.con-ok{color:var(--accent,#9c6)}.con-bad{color:#e66}" +
      ".con-row{display:flex;gap:8px;align-items:center;padding:6px 14px 10px}.con-row label{color:var(--accent,#9c6)}" +
      ".con-row input{flex:1;min-width:0;background:transparent;border:1px solid var(--line,#444);color:inherit;font:inherit;padding:6px 8px;border-radius:4px}" +
      ".con-row input:focus{outline:2px solid var(--focus,#9c6);outline-offset:1px}.con-row button{font:inherit;background:transparent;color:inherit;border:1px solid var(--line,#444);border-radius:4px;padding:6px 10px;cursor:pointer}";
    document.head.appendChild(css);
    box = document.createElement("div"); box.className = "con"; box.hidden = true; box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "Console");
    box.innerHTML = '<div class="con-out" aria-live="polite"></div><div class="con-tbl"></div><form class="con-row"><label for="con-in">&gt;</label>' +
      '<input id="con-in" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Type a command, or help"><button type="button" class="con-x" aria-label="Close console">✕</button></form>';
    document.body.appendChild(box);
    out = box.querySelector(".con-out"); input = box.querySelector("input"); table = box.querySelector(".con-tbl");
    box.querySelector("form").addEventListener("submit", function (e) { e.preventDefault(); var v = input.value; input.value = ""; run(v); });
    box.querySelector(".con-x").addEventListener("click", close);
    input.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { e.preventDefault(); close(); }
      else if (e.key === "ArrowUp" && history.length) { e.preventDefault(); hpos = Math.max(0, hpos - 1); input.value = history[hpos]; }
      else if (e.key === "ArrowDown" && history.length) { e.preventDefault(); hpos = Math.min(history.length, hpos + 1); input.value = history[hpos] || ""; }
    });
    say(isOn() ? "Commissioner mode is on. Type help for the commands." : "Console. Type help for the commands.", "muted");
  }
  function open() { if (!box) build(); box.hidden = false; input.focus(); }
  function close() { if (box) box.hidden = true; }
  // Opening: a click on an empty side of the page (left or right of the centred 1200px column, not on anything that does
  // something), then the console number and Enter within 10 seconds. Computers only: never on touch screens.
  var HASH = "061653fdd1280b11c2b18bc648c71b576e8ca7c88cf39cdb29fd6242c2daf676", armed = 0, typed = "";
  var desktop = window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  function emptySide(e) {
    if (e.target.closest && e.target.closest("a,button,input,select,textarea,label,summary,[role=button],table,.con,.pr,dialog")) return false;
    var col = document.querySelector("main") || document.body, r = col.getBoundingClientRect();
    return e.clientX < r.left + 16 || e.clientX > r.right - 16; // main has 16px of padding each side
  }
  function sha(text) {
    return crypto.subtle.digest("SHA-256", new TextEncoder().encode("blalorant-console|" + text)).then(function (b) {
      return Array.prototype.map.call(new Uint8Array(b), function (x) { return ("0" + x.toString(16)).slice(-2); }).join("");
    });
  }
  if (desktop && window.crypto && crypto.subtle) {
    document.addEventListener("click", function (e) { if (emptySide(e)) { armed = Date.now(); typed = ""; } });
    document.addEventListener("keydown", function (e) {
      if (!armed || (box && !box.hidden)) return;
      if (Date.now() - armed > 10000 || e.ctrlKey || e.metaKey || e.altKey) { armed = 0; typed = ""; return; }
      if (e.key === "Enter") { var t = typed; armed = 0; typed = ""; sha(t).then(function (h) { if (h === HASH) open(); }); return; }
      if (e.key.length === 1) typed = (typed + e.key).slice(-12);
    });
  }
  window.Console = { open: open, close: close, on: isOn, ask: ask, say: function (t, k) { if (box) say(t, k); }, add: function (name, def) { COMMANDS[name] = def; } };
  // A saved code that isn't the commissioner's (a manager signed in on My Team) leaves the mode off.
  if (isOn() && !saved()) { try { sessionStorage.removeItem("blalorant.cmode"); localStorage.removeItem("blalorant.cmode"); } catch (e) {} }
})();
