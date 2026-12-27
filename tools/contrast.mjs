// Checks the site theme in site/theme.js (light and dark) against WCAG 2.2 AA: 4.5:1 for text, 3:1 for focus rings, and the
// manager team-colour version of it for a spread of team colours. Run: node tools/contrast.mjs
import { readFileSync } from "node:fs";
import vm from "node:vm";

const src = readFileSync(new URL("../site/theme.js", import.meta.url), "utf8");
const store = {};
const ctx = { window: {}, location: { search: "" }, document: { documentElement: { style: { setProperty() {} }, setAttribute() {}, removeAttribute() {}, classList: { toggle() {} } }, addEventListener() {}, getElementById() { return null; } },
  localStorage: { getItem: (k) => store[k] ?? null, setItem() {}, removeItem() {} }, sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} }, Intl, Date, setInterval() {}, CustomEvent: class {}, JSON, Object, Math };
vm.createContext(ctx);
vm.runInContext(src, ctx);
const P = ctx.window.Prefs;

const lum = (h) => { const c = [1, 3, 5].map((i) => { const v = parseInt(h.substr(i, 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const mix = (a, b, t) => "#" + [1, 3, 5].map((i) => Math.round(parseInt(a.substr(i, 2), 16) + (parseInt(b.substr(i, 2), 16) - parseInt(a.substr(i, 2), 16)) * t).toString(16).padStart(2, "0")).join("");

const TEXT = [["ink", "bg"], ["ink", "panel"], ["ink", "stripe"], ["ink", "hover"], ["ink", "follow"], ["muted", "bg"], ["muted", "panel"], ["muted", "stripe"], ["muted", "follow"],
  ["accentInk", "accent"], ["headInk", "head"], ["chipInk", "chip"], ["accent", "panel"], ["accent", "bg"]];
const UI = [["focus", "bg"], ["focus", "panel"]];
let bad = 0, worst = 99;
function check(name, p, ink) {
  const c = { ...p, ink };
  for (const [f, b] of TEXT) { const r = ratio(c[f], c[b]); worst = Math.min(worst, r); if (r < 4.5) { bad++; console.log(`FAIL ${name}: ${f} on ${b} ${r.toFixed(2)}`); } }
  for (const [f, b] of UI) { const r = ratio(c[f], c[b]); if (r < 3) { bad++; console.log(`FAIL ${name}: ${f} on ${b} ${r.toFixed(2)}`); } }
}
for (const s of ["light", "dark"]) check(s, P.palettes[s], P.ink[s]);
// A signed-in manager's team colours (theme.js shades them until they read): pale, dark, bright and grey team colours.
const TEAMCOL = ["#ffffff", "#000000", "#ffff00", "#00ff00", "#ff00ff", "#00ffff", "#ff0000", "#0000ff", "#808080", "#f2b134", "#2f6db5", "#c4472d", "#7fffd4", "#3b1f5c"];
for (const s of ["light", "dark"]) for (const c of TEAMCOL) check(`${s} team ${c}`, P.teamPalette(P.palettes[s], s, { primary: c, secondary: "" }), P.ink[s]);
// The match card's own text colors (site/live.css), on the plain panel, the row stripe and the panel tinted 10% with any
// team color (black and white are the extremes), and the agents' cells (site/common.js).
const css = readFileSync(new URL("../site/live.css", import.meta.url), "utf8");
const block = (re) => Object.fromEntries([...re.exec(css)[1].matchAll(/--(\w+): (#[0-9a-f]{6})/g)].map((m) => [m[1], m[2]]));
const CARD = { light: block(/^:root \{([^}]*)\}/m), dark: block(/^:root\[data-theme="dark"\] \{([^}]*)\}/m) };
for (const s of ["light", "dark"]) for (const b of ["site"]) {
  const p = P.palettes[s];
  const panes = [p.panel, p.stripe, ...["#000000", "#ffffff"].map((t) => mix(p.panel, t, 0.1))];
  for (const [n, c] of Object.entries(CARD[s])) for (const bg of panes) { const r = ratio(c, bg); worst = Math.min(worst, r); if (r < 4.5) { bad++; console.log(`FAIL ${s} ${b}: card ${n} on ${bg} ${r.toFixed(2)}`); } }
}
const agents = JSON.parse(/AGENT_COLORS = (\{.*?\});/.exec(readFileSync(new URL("../site/common.js", import.meta.url), "utf8"))[1]);
for (const [a, [bg, ink]] of Object.entries(agents)) { const r = ratio(bg, ink); worst = Math.min(worst, r); if (r < 4.5) { bad++; console.log(`FAIL agent ${a}: ${r.toFixed(2)}`); } }
console.log(bad ? `${bad} failing pairs` : `All pairs pass (lowest text contrast ${worst.toFixed(2)}:1)`);
process.exit(bad ? 1 : 0);
