// Rolls tournament host cities (rules in src/hosts.ts) and queues the result for the Discord bot.
//   npm run hosts -- roll --season 1 --event masters            roll, save to data/hosts/history.json, queue the Discord post
//   npm run hosts -- roll --season 1 --event lockin --dry-run   show a roll; saves and queues nothing
//   npm run hosts -- roll ... --name "Masters Bangkok"          event name (default: "Masters 1", "Masters 2", "Champions", ...)
//   npm run hosts -- odds --season 1 --event champions          each open city's chance for that event right now
//   npm run hosts -- list [--season 1]                          venues rolled so far
// Events: lockin, masters, champions, playoffs. The post goes out on the sim's next announce run (every 5 minutes).
import { randomUUID } from "node:crypto";
import { loadAnnounce, saveAnnounce } from "./discord.js";
import { EVENTS, REGIONS, hostPost, loadCities, loadHistory, odds, rollEvent, saveHistory, type EventKind } from "./hosts.js";
import { makeRng } from "./rng.js";

function arg(args: string[], flag: string): string | undefined {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
}

function main(): void {
  const [cmd, ...args] = process.argv.slice(2);
  const cities = loadCities(), history = loadHistory();
  if (cmd === "list") {
    const s = arg(args, "--season");
    for (const e of history.events.filter((x) => !s || x.season === Number(s))) console.log(hostPost(e) + "\n");
    return;
  }
  const season = Number(arg(args, "--season"));
  const kind = arg(args, "--event") as EventKind;
  if (!Number.isInteger(season) || season < 0) throw new Error("Give --season <number>.");
  if (!(kind in EVENTS)) throw new Error(`Give --event, one of: ${Object.keys(EVENTS).join(", ")}.`);
  if (cmd === "odds") {
    for (const o of odds(kind, season, history, cities))
      console.log(`${(o.overall * 100).toFixed(2).padStart(5)}%  ${(o.inRegion * 100).toFixed(1).padStart(4)}% in ${REGIONS[o.city.region].padEnd(13)} ${o.city.tier.padEnd(7)} ${o.city.name}`);
    return;
  }
  if (cmd !== "roll") throw new Error("Use roll, odds or list.");
  const same = history.events.filter((e) => e.season === season && e.kind === kind).length;
  const name = arg(args, "--name") ?? (kind === "masters" ? `Masters ${same + 1}` : EVENTS[kind] + (same ? ` ${same + 1}` : ""));
  const e = rollEvent(makeRng(randomUUID()), kind, season, name, history, cities);
  if (history.events.some((x) => x.id === e.id)) throw new Error(`Season ${season} ${name} already has hosts; give another --name.`);
  console.log(hostPost(e));
  if (args.includes("--dry-run")) { console.log("(dry run: nothing saved or queued)"); return; }
  history.events.push(e); saveHistory(history);
  const a = loadAnnounce(); a.notices.push({ id: e.id, at: Date.now(), text: hostPost(e) }); saveAnnounce(a);
  console.log("Saved and queued for Discord.");
}

main();
