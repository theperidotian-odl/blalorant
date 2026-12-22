// Self-test for the shared-code check in apps-script/Managers.gs, run against stand-ins for Google's services.
import { readFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import vm from "node:vm";

let now = Date.parse("2026-12-22T13:00:00Z"), discord = 204, bad = 0;
const HOUR = 3600e3, DAY = 24 * HOUR;
const props = new Map<string, string>(), cache = new Map<string, number>();
const posts: string[] = [];
class FakeDate extends Date { constructor(v?: number) { super(v ?? now); } static override now() { return now; } }
const lock = { tryLock: () => true, waitLock() {}, releaseLock() {} };
const sheet = (rows: unknown[][]) => ({ getDataRange: () => ({ getValues: () => rows }), appendRow: (r: unknown[]) => rows.push(r), getRange: (r: number, c: number) => ({ setValue: (v: unknown) => { rows[r - 1]![c - 1] = v; } }) });
const sheets: Record<string, ReturnType<typeof sheet>> = {
  Managers: sheet([["Team", "Code hash", "Balance"]]),
  Teams: sheet([["Code", "Name", "Emoji"], ["AAA", "Alphas", ""], ["BBB", "Betas", ""]]),
};
const ctx: Record<string, any> = vm.createContext({
  Date: FakeDate,
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => props.get(k) ?? null, setProperty: (k: string, v: string) => { if (v.length > 9216) throw new Error("too big"); props.set(k, v); }, deleteProperty: (k: string) => props.delete(k), getProperties: () => Object.fromEntries(props) }) },
  CacheService: { getScriptCache: () => ({ get: (k: string) => ((cache.get(k) ?? 0) > now ? "1" : null), put: (k: string, _v: string, s: number) => cache.set(k, now + s * 1000) }) },
  LockService: { getScriptLock: () => lock },
  SpreadsheetApp: { getActive: () => ({ getSheetByName: (n: string) => sheets[n] ?? null }) },
  UrlFetchApp: { fetch: (_u: string, o: { payload: string }) => { if (discord < 300) posts.push(JSON.parse(o.payload).content); return { getResponseCode: () => discord }; } },
  Utilities: {
    getUuid: () => "salt", DigestAlgorithm: { SHA_256: 0 }, computeDigest: (_a: number, s: string) => [...s].map((c) => c.charCodeAt(0) % 128),
    newBlob: (x: string | Buffer) => ({ x, getBytes: () => x, getDataAsString: () => String(x) }),
    gzip: (b: { x: string }) => ({ getBytes: () => gzipSync(b.x) }), ungzip: (b: { x: Buffer }) => ({ getDataAsString: () => gunzipSync(b.x).toString() }),
    base64Encode: (b: Buffer) => Buffer.from(b).toString("base64"), base64Decode: (s: string) => Buffer.from(s, "base64"),
    formatDate: (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(d.getTime()),
  },
  ContentService: { MimeType: { JSON: 0 }, createTextOutput: (s: string) => ({ setMimeType: () => s }) },
});
vm.runInContext(readFileSync(new URL("../apps-script/Managers.gs", import.meta.url), "utf8"), ctx);

const check = (what: string, ok: boolean) => { if (!ok) { console.log("FAIL " + what); bad++; } };
const id = (n: number) => n.toString(16).padStart(12, "0");
const daily = () => { posts.length = 0; ctx.checkLogins(); return posts.length; };
const reset = () => { props.clear(); cache.clear(); props.set("COMMISH_WEBHOOK", "https://discord.test"); };

reset();
ctx.privateTeam = (t: string) => ({ id: t });
const code: string = ctx.makeCode("AAA");
const post = (body: object) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }));
check("sign-in works and is logged", post({ action: "team", code, browser: id(1) }).ok && props.has("LOGINS_AAA"));
props.delete("LOGINS_AAA");
check("an old page without an ID still signs in, unlogged", post({ action: "team", code }).ok && !props.has("LOGINS_AAA"));
check("a wrong code is refused and not logged", !post({ action: "team", code: "WRONG-00-CODE-00", browser: id(1) }).ok && !props.has("LOGINS_AAA"));
props.set("LOGINS_AAA", "broken");
check("a broken log never blocks a sign-in", post({ action: "team", code, browser: id(9) }).ok);

reset();
for (let i = 0; i < 3; i++) ctx.logLogin("AAA", id(i));
check("three devices on the first day is quiet", daily() === 0);
for (let d = 0; d < 10; d++) { now += DAY; for (let i = 0; i < 3; i++) ctx.logLogin("AAA", id(i)); ctx.logLogin("AAA", id(100 + d)); check("three devices and a private window a day is quiet", daily() === 0); }

reset();
for (let i = 0; i < 4; i++) ctx.logLogin("AAA", id(i)); ctx.logLogin("BBB", id(50));
check("four new browsers in a day flags that team only", daily() === 1 && posts[0]!.includes("Alphas") && !posts[0]!.includes("Betas"));
now += DAY; for (let i = 0; i < 4; i++) ctx.logLogin("AAA", id(i));
check("a flagged team is quiet for a week", daily() === 0);
now += 7 * DAY; for (let i = 0; i < 4; i++) ctx.logLogin("AAA", id(i));
check("still shared after a week flags again", daily() === 1);
ctx.makeCode("AAA"); now += 8 * DAY;
check("a new code clears the log", daily() === 0 && !props.has("LOGINS_AAA"));

reset();
let flags = 0;
for (let d = 0; d < 8; d++) { now += DAY; for (let i = 0; i <= Math.min(3, d); i++) ctx.logLogin("BBB", id(i)); flags += daily(); }
check("browsers added one a day are flagged once", flags === 1);

reset();
for (let i = 0; i < 4; i++) ctx.logLogin("AAA", id(i));
discord = 500; let threw = false; try { ctx.checkLogins(); } catch { threw = true; }
discord = 204;
check("a flag Discord refused is reported and tried again", threw && daily() === 1);

reset();
for (let h = 0; h < 24 * 60; h++) { now += HOUR + 1000; for (let i = 0; i < 3; i++) ctx.logLogin("AAA", id(i * 7919 + 1)); }
const d = ctx.readLogins(props.get("LOGINS_AAA"));
check("the log stays within one property and 30 days", props.get("LOGINS_AAA")!.length <= 8500 && d.log.length > 100 && d.log[0][0] >= now / 60000 - 30 * 1440 - 1);

console.log(bad ? `${bad} problems` : "shared-code check OK");
process.exit(bad ? 1 : 0);
