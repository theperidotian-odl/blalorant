/**
 * Blalorant items (Apps Script, bound to the Command Center, next to Managers.gs and Packs.gs).
 *
 * Managers and the commissioner see proficiency and growth rates with the player's equipped item included, the same as
 * the match engine uses them (src/items.ts in the site's code: keep the two alike). Nothing changes while Settings
 * "Items and traits" is not On.
 *
 * Equipment tab: Item | Tag 1 | Tag 2 | Tag 3 | Proficiency | Growth rate | Description | Problems. A bonus cell lists
 * targets with a number, e.g. "Jett +2, Duelist +1": agents, sub-roles, roles or All.
 */
var SUBROLES = {
  "movement duelist": ["Jett", "Raze", "Waylay", "Neon", "Hush"], "tank duelist": ["Reyna", "Phoenix", "Iso", "Yoru"],
  "recon initiator": ["Sova", "Fade"], "catalyst initiator": ["Breach", "Kayo", "Tejo"], "hybrid initiator": ["Skye", "Gekko"],
  "captain controller": ["Brimstone", "Astra", "Mikz"], "fighter controller": ["Omen", "Clove"], "slicer controller": ["Harbor", "Viper"],
  "info sentinel": ["Cypher", "Killjoy"], "blockage sentinel": ["Deadlock", "Sage", "Vyse"], "gunslinger sentinel": ["Chamber", "Veto"]
};

/** The agents a target covers (none when it isn't an agent, a sub-role, a role or All). */
function bonusTarget(name) {
  var n = String(name).trim().toLowerCase().replace(/\s+/g, " ");
  if (n === "all") return AGENT_LIST.slice();
  if (SUBROLES[n]) return SUBROLES[n];
  var one = AGENT_LIST.filter(function (a) { return a.toLowerCase() === n; });
  if (one.length) return one;
  return Object.keys(SUBROLES).filter(function (s) { return s.split(" ").pop() === n; }).reduce(function (out, s) { return out.concat(SUBROLES[s]); }, []);
}

/** "Jett +2, Duelist +1" -> {Jett: 3, Raze: 1, ...}. Parts that can't be read are left out. */
function parseBonus(text) {
  var out = {};
  String(text || "").split(/[,;\n]/).forEach(function (part) {
    var m = /^(.*?)\s*([+\-−–]?)\s*(\d+(?:\.\d+)?)\s*%?$/.exec(part.trim()); if (!m) return;
    var n = Number(m[3]) * (m[2] && m[2] !== "+" ? -1 : 1);
    bonusTarget(m[1]).forEach(function (a) { out[a] = (out[a] || 0) + n; });
  });
  return out;
}

/** {item name in lower case: {prof, growth}}, or null while items are switched off. */
function itemBook() {
  var on = sheetRows("Settings").some(function (r) { return String(r[0]).trim().toLowerCase() === "items and traits" && /^on$/i.test(String(r[1]).trim()); });
  if (!on) return null;
  var rows = sheetRows("Equipment"), out = {}; if (rows.length < 2) return out;
  var h = rows[0].map(function (x) { return String(x).trim().toLowerCase(); }), cN = h.indexOf("item"), cP = h.indexOf("proficiency"), cG = h.indexOf("growth rate");
  rows.slice(1).forEach(function (r) {
    var n = String(r[cN]).trim().toLowerCase(); if (!n || out[n]) return;
    out[n] = { prof: parseBonus(cP >= 0 ? r[cP] : ""), growth: parseBonus(cG >= 0 ? r[cG] : "") };
  });
  return out;
}

/** Adds the equipped item's bonuses to a player's proficiency (never below 0 or above their level) and growth rates. */
function applyItem(book, item, level, prof, growth) {
  var it = book && book[String(item || "").trim().toLowerCase()]; if (!it) return;
  Object.keys(it.prof).forEach(function (a) {
    if (!(a in prof)) return;
    var v = Math.max(0, prof[a] + it.prof[a]);
    prof[a] = it.prof[a] > 0 && level > 0 ? Math.min(v, Math.max(level, prof[a])) : v;
  });
  Object.keys(it.growth).forEach(function (a) { if (a in growth) growth[a] = Math.max(0, growth[a] + it.growth[a]); });
}
