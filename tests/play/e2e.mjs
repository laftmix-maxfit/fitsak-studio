// node tests/play/e2e.mjs [shots-dir or "-"] [phones|tablets|play|share] — without a group everything runs.
// Needs Playwright with Chromium. Google and Clarity are blocked, events are read from dataLayer.
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { start } from "../../scripts/preview.mjs";
import { shapes as s } from "./shapes.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");

const shots = process.argv[2] === "-" ? "" : process.argv[2], group = process.argv[3] || "";
if (shots) mkdirSync(shots, { recursive: true });
const server = await start(0), base = "http://localhost:" + server.address().port;
const browser = await chromium.launch();
let failed = 0, passed = 0;
const ok = (cond, name, extra) => { if (cond) passed++; else { failed++; console.log("FAIL", name, extra === undefined ? "" : JSON.stringify(extra)); } };

async function open(w, h, opt = {}) {
  const touch = w < 1100;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch, deviceScaleFactor: opt.dpr || 2, colorScheme: opt.dark ? "dark" : "light", reducedMotion: opt.calm ? "reduce" : "no-preference", permissions: ["clipboard-read", "clipboard-write"] });
  const errors = [], hosts = [];
  await ctx.route((u) => u.hostname !== "localhost", (r) => { hosts.push(new URL(r.request().url()).hostname); return r.abort(); });
  if (opt.init) await ctx.addInitScript(opt.init);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(base + (opt.path || "/play"));
  const cdp = touch ? await ctx.newCDPSession(page) : null;
  const t = {
    page, ctx, errors, hosts, touch,
    side: async () => (await page.locator("#stage").boundingBox()).width,
    async draw(pts, { every = 1, hold = false, pace = 0 } = {}) {
      const r = await page.locator("#stage").boundingBox(), p = pts.filter((_, i) => i % every === 0 || i === pts.length - 1);
      const send = (type, q) => cdp ? cdp.send("Input.dispatchTouchEvent", { type, touchPoints: q ? [{ x: r.x + q.x, y: r.y + q.y, id: 1 }] : [] })
        : type === "touchEnd" ? page.mouse.up() : page.mouse.move(r.x + q.x, r.y + q.y);
      await send("touchStart", p[0]);
      if (!cdp) await page.mouse.down();
      for (const q of p.slice(1)) { await send("touchMove", q); if (pace) await page.waitForTimeout(pace); }
      if (!hold) await send("touchEnd");
    },
    lift: () => (cdp ? cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }) : page.mouse.up()),
    events: (name) => page.evaluate((n) => (window.dataLayer || []).map((a) => Array.from(a)).filter((a) => a[0] === "event" && (!n || a[1] === n)).map((a) => [a[1], a[2]]), name),
    text: (sel) => page.locator(sel).textContent(),
    saved: () => page.evaluate(() => JSON.parse(localStorage.getItem("fs_play") || "null")),
    begin: async () => { await page.click("#start"); await page.waitForFunction(() => !document.querySelector(".ghost") && !document.getElementById("game").hidden); await page.waitForTimeout(80); },
    shot: (name) => shots ? page.screenshot({ path: shots + "/" + name + ".png" }) : null
  };
  return t;
}

/* ---------- the whole game on every viewport ---------- */
async function journey([w, h]) {
  const t = await open(w, h), { page } = t, tag = w + "x" + h + " ";
  const noScroll = async (where) => { const o = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); ok(o[0] <= o[1], tag + where + ": no horizontal scroll", o); };
  await page.waitForTimeout(1500);
  await noScroll("landing"); await t.shot(w + "x" + h + "-1-landing");
  await t.begin(); await noScroll("game");
  const S = await t.side();
  const fits = await page.evaluate(() => { const b = document.querySelector(".tools").getBoundingClientRect().bottom, c = document.getElementById("consent").getBoundingClientRect().top; return b <= c + 1; });
  ok(fits, tag + "controls are above the consent row without scrolling");

  // tracking: the ink is exactly where the finger was
  const c = s.hand(S, { seed: 4, wobble: 0.05 });
  await t.draw(c, { hold: true }); await page.waitForTimeout(60);
  const hit = await page.evaluate((pts) => { const ink = document.getElementById("ink"), tip = document.getElementById("tip"), k = ink.width / ink.clientWidth, on = (p) => [ink, tip].some((n) => n.getContext("2d").getImageData(Math.round(p.x * k), Math.round(p.y * k), 1, 1).data[3] > 60); return pts.filter(on).length / pts.length; }, c);
  ok(hit === 1, tag + "line passes through every pointer position up to the last", hit);
  ok(/^\d+\.\d%$/.test(await t.text("#score")), tag + "live percentage while drawing");
  await t.lift();
  await page.waitForTimeout(600); await t.shot(w + "x" + h + "-2-game");
  const v = parseFloat(await t.text("#score"));
  ok(v > 75 && v < 97, tag + "hand-drawn circle score", v);
  ok((await t.text("#verdict")).length > 5 && (await t.text("#attempt")) === "#1", tag + "verdict and attempt number");
  ok((await page.evaluate(() => scrollY)) === 0, tag + "drawing does not scroll the page");

  await t.draw(s.circle(S)); await page.waitForTimeout(300);
  ok((await t.text("#verdict")) === "100% PERFECT!" && (await page.locator("#bot").isHidden()), tag + "perfect first");
  await page.waitForTimeout(1700);
  ok(await page.locator("#bot").isVisible(), tag + "then BOT DETECTED"); await noScroll("bot"); await t.shot(w + "x" + h + "-3-bot");
  await page.click("#bot [data-again]");

  await t.draw(s.hand(S, { seed: 9, wobble: 0.03 })); await page.waitForTimeout(750);
  await t.draw(s.scribble(S, { n: 24 }), { every: 2 });
  await page.waitForSelector("#human:not([hidden])", { timeout: 4000 }).catch(() => {});
  ok(await page.locator("#human").isVisible(), tag + "scribble wins");
  await page.waitForTimeout(1100);
  ok((await t.text("#s-attempts")) === "2" && /^\d\d\.\d%$/.test(await t.text("#s-best")) && /^00:[01]\d$/.test(await t.text("#s-time")), tag + "real statistics", await t.text(".stats"));
  await noScroll("human"); await page.waitForTimeout(3300); await t.shot(w + "x" + h + "-4-human");
  await page.locator(".cta a").scrollIntoViewIfNeeded();
  const cta = await page.evaluate(() => document.querySelector(".cta a").getBoundingClientRect().bottom <= document.getElementById("consent").getBoundingClientRect().top + 1);
  ok(cta, tag + "CTA can be reached above the consent row");
  ok(t.errors.length === 0, tag + "no script errors", t.errors);
  await t.ctx.close();
}

/* ---------- shapes through the real input path ---------- */
async function shapesTest() {
  const t = await open(390, 844), { page } = t; await t.begin(); const S = await t.side();
  const go = async (pts, o) => { await page.waitForTimeout(720); const before = (await t.events("captcha_attempt")).length; await t.draw(pts, o); await page.waitForTimeout(80); const e = await t.events("captcha_attempt"); return e.length > before ? e[e.length - 1][1] : null; };
  ok((await go(s.tap(S))) === null, "tap is not an attempt");
  ok((await go(s.circle(S, { r: 0.04 }))) === null, "tiny circle is not an attempt");
  for (const [n, p, lo, hi, st] of [["oval", s.circle(S, { sy: 0.66 }), 40, 65, "rejected"], ["square", s.square(S), 35, 60, "rejected"], ["line", s.line(S), 0, 20, "incomplete"], ["half circle", s.circle(S, { laps: 0.5 }), 0, 30, "incomplete"], ["star", s.star(S), 0, 20, "rejected"]]) {
    const e = await go(p); ok(e && e.accuracy_score >= lo && e.accuracy_score <= hi && e.completion_status === st, n, e);
  }
  let e = await go(s.hand(S, { seed: 3, wobble: 0.04, n: 60 }), { pace: 35 }); ok(e && e.completion_status === "rejected" && e.accuracy_score > 80, "very slow circle", e);
  e = await go(s.hand(S, { seed: 3, wobble: 0.04 }), { every: 6 }); ok(e && e.completion_status === "rejected" && e.accuracy_score > 80, "very fast circle", e);
  ok(await page.locator("#human").isHidden(), "none of these is the solution");
  // hints: attempts 5, 8, 12, 15
  await page.click("#restart"); const seen = {};
  for (let i = 1; i <= 15; i++) { await page.waitForTimeout(10); await t.draw(s.hand(S, { seed: i, wobble: 0.08 }), { every: 4 }); await page.waitForTimeout(20); const h = await t.text("#hint"); if (h) seen[i] = h; }
  ok(Object.keys(seen).join() === "5,8,12,15" && seen[5].startsWith("Maybe") && seen[15].startsWith("Show us"), "hints", seen);
  const a = (await t.saved()).awards; ok(a.includes("professional_overthinker"), "20 attempts achievement", a);
  const ev = (await t.events("captcha_attempt")).find((x) => (x[1].achievement_name || "").includes("professional_overthinker")); ok(!!ev, "achievement_name is in analytics");
  ok(t.errors.length === 0, "shapes: no script errors", t.errors);
  await t.ctx.close();
}
async function rageTest() {
  for (const [name, make, w, h] of [["zigzag", (S) => s.zigzag(S), 390, 844], ["curls", (S) => s.curls(S, { ms: 2500 }), 768, 1024], ["mouse scribble", (S) => s.scribble(S), 1440, 900]]) {
    const t = await open(w, h, { calm: true }); await t.begin();
    await t.draw(make(await t.side()), { every: 2 }); await t.page.waitForTimeout(1200);
    ok(await t.page.locator("#human").isVisible(), name + " wins on the first try, without a circle");
    ok((await t.text("#s-best")) === "None", name + ": best circle is not invented"); 
    if (name === "zigzag") { await t.page.click('[data-story="human"]'); await t.page.waitForTimeout(300); await t.shot("story-no-circle"); }
    await t.ctx.close();
  }
  // slashing: many short strokes instead of one line
  const t = await open(390, 844); await t.begin(); const S = await t.side();
  for (let i = 0; i < 12 && await t.page.locator("#human").isHidden(); i++) { const up = i % 2; await t.draw(Array.from({ length: 9 }, (_, k) => ({ x: S * (0.1 + (0.8 * k) / 8), y: S * (up ? 0.1 + 0.05 * i : 0.8 - 0.04 * i) + (up ? 1 : -1) * k * S * 0.05 }))); await t.page.waitForTimeout(15); }
  await t.page.waitForTimeout(1500); ok(await t.page.locator("#human").isVisible(), "quick separate slashes win too");
  ok((await t.text("#s-attempts")) === "2" || (await t.text("#s-attempts")) === "1", "a burst of slashes is not a dozen attempts", await t.text("#s-attempts"));
  await t.ctx.close();
}
async function storage() {
  const t = await open(390, 844, { path: "/play?utm_source=tiktok&utm_medium=social&utm_campaign=launch" }), { page } = t; await t.begin();
  await t.draw(s.hand(await t.side(), { seed: 5, wobble: 0.04 })); await page.waitForTimeout(700); await page.click("#sound"); await page.click("#theme");
  const best = await t.text("#best"); await page.waitForTimeout(500);
  await page.reload(); const v = await t.saved();
  ok(v.attempts === 1 && v.sound === false && v.theme === "dark" && v.seconds > 0.5 && v.best > 50, "progress survives a reload", v);
  ok((await page.getAttribute("html", "data-theme")) === "dark" && (await page.getAttribute("#sound", "aria-pressed")) === "false", "settings are applied");
  await t.begin(); ok((await t.text("#best")) === best, "personal best is shown again");
  await t.draw(s.scribble(await t.side()), { every: 2 }); await page.waitForSelector("#human:not([hidden])");
  await page.click(".cta a"); await page.waitForURL(base + "/");
  ok((await page.evaluate(() => sessionStorage.getItem("fs_utm_source"))) === "tiktok", "first-touch UTM reaches the main site");
  await t.ctx.close();
  const d = await open(390, 844, { init: () => localStorage.setItem("fs_play", '{"best":"x","attempts":-4,"awards":["constructor","hack"],"theme":5}') }); await d.begin();
  ok((await d.text("#best")) === "–" && d.errors.length === 0, "damaged storage is ignored", d.errors); await d.ctx.close();
  const b = await open(390, 844, { init: () => Object.defineProperty(window, "localStorage", { get() { throw new Error("blocked"); } }) }); await b.begin();
  await b.draw(s.hand(await b.side())); ok((await b.text("#attempt")) === "#1" && b.errors.length === 0, "works with storage blocked", b.errors); await b.ctx.close();
}
async function sharing() {
  const link = "https://fitsak.com/play?utm_source=share&utm_medium=viral&utm_campaign=impossible_captcha";
  const t = await open(390, 844, { init: () => { window.shared = []; navigator.share = async (d) => { window.shared.push({ text: d.text, url: d.url, files: (d.files || []).map((f) => [f.name, f.type, f.size]) }); }; navigator.canShare = () => true; } });
  await t.begin(); const S = await t.side(); await t.draw(s.hand(S, { seed: 2, wobble: 0.04 })); await t.page.waitForTimeout(800); await t.page.click("#share");
  await t.draw(s.scribble(S), { every: 2 }); await t.page.waitForSelector("#human:not([hidden])"); await t.page.click("#challenge");
  await t.page.click('[data-story="human"]'); await t.page.waitForSelector("#sheet[open]"); await t.page.click("#sheet-share");
  const got = await t.page.evaluate(() => window.shared);
  ok(got.length === 3 && got[0].url === link && /^I spent \d+ seconds? trying to prove I’m human\. 💀 Can you beat me\?$/.test(got[0].text), "native share", got);
  ok(got[2] && got[2].files[0][1] === "image/png" && got[2].text.includes(link), "story image is shared as a file", got[2]);
  ok(!/scribb|rage|angr|frustrat|chaos/i.test(JSON.stringify(got)), "no spoilers in shared messages");
  const [dl] = await Promise.all([t.page.waitForEvent("download"), t.page.click("#sheet-save")]); ok(dl.suggestedFilename() === "impossible-captcha.png", "download");
  if (shots) await dl.saveAs(shots + "/story-human.png");
  const ev = (await t.events()).map((x) => x[0] + ":" + (x[1].share_method || "")); ok(ev.includes("captcha_share_success:native") && ev.includes("captcha_share_success:story_native") && ev.includes("captcha_share_click:story_download"), "share events", ev);
  await t.ctx.close();
  const c = await open(1440, 900, { init: () => { try { delete Navigator.prototype.share; } catch (e) { /* not there */ } } }); await c.begin(); await c.draw(s.hand(await c.side())); await c.page.waitForTimeout(100); await c.page.click("#share"); await c.page.waitForTimeout(200);
  const clip = await c.page.evaluate(() => navigator.clipboard.readText()); ok(clip.endsWith(link) && (await c.text("#toast")).startsWith("Copied"), "clipboard fallback", clip); await c.ctx.close();
  const x = await open(390, 844, { init: () => { navigator.share = async () => { throw new DOMException("closed", "AbortError"); }; } }); await x.begin(); await x.draw(s.hand(await x.side())); await x.page.waitForTimeout(100); await x.page.click("#share"); await x.page.waitForTimeout(100);
  ok((await x.events("captcha_share_success")).length === 0 && (await x.text("#toast")) === "", "a cancelled share is not a success"); await x.ctx.close();
}
async function analytics() {
  const t = await open(390, 844, { path: "/play?internal=1" }), { page } = t; await t.begin(); const S = await t.side();
  await t.draw(s.hand(S, { seed: 2, wobble: 0.04 })); await page.waitForTimeout(720); await page.click("#restart"); await t.draw(s.circle(S)); await page.waitForSelector("#bot:not([hidden])"); await page.click("#bot [data-again]");
  await t.draw(s.scribble(S), { every: 2 }); await page.waitForSelector("#human:not([hidden])"); await page.click("#challenge").catch(() => {}); await page.waitForTimeout(200);
  await page.evaluate(() => document.querySelector(".cta a").addEventListener("click", (e) => e.preventDefault())); await page.click(".cta a");
  const ev = await t.events(), names = new Set(ev.map((e) => e[0]));
  for (const n of ["captcha_page_view", "captcha_start", "captcha_attempt", "captcha_personal_best", "captcha_perfect_circle", "captcha_bot_detected", "captcha_rage_detected", "captcha_completed", "captcha_share_click", "captcha_share_success", "captcha_restart", "captcha_portfolio_click"]) ok(names.has(n), "event " + n);
  const mine = ev.filter((e) => e[0].startsWith("captcha_"));
  ok(mine.every((e) => e[1].device_type === "mobile" && e[1].page_language === "en" && e[1].traffic_type === "internal"), "common parameters");
  ok(mine.every((e) => Object.values(e[1]).every((x) => ["string", "number"].includes(typeof x) && String(x).length < 100)), "no coordinates or nested data in events");
  const raw = await page.evaluate(() => window.dataLayer.map((a) => Array.from(a)));
  ok(raw.filter((a) => a[0] === "config").length === 1 && raw[0][0] === "consent" && raw[0][2].analytics_storage === "denied", "one GA config, consent denied by default");
  ok((await page.evaluate(() => document.querySelectorAll('script[src*="gtag/js"]').length)) === 1, "one gtag.js");
  ok(!t.hosts.some((h) => h.includes("clarity")), "Clarity is off on /play", [...new Set(t.hosts)]);
  await page.click('[data-consent="granted"]'); ok(await page.locator("#consent").isHidden() && (await page.evaluate(() => localStorage.getItem("fs_consent"))) === "granted", "consent banner works"); 
  await t.ctx.close();
}
async function site() {
  const t = await open(390, 844, { path: "/play/?utm_source=x" }); await t.page.waitForURL(/play\.html\?utm_source=x/); ok(await t.page.locator("#start").isVisible(), "/play/ leads to the game with its query"); await t.ctx.close();
  for (const p of ["/", "/ua/", "/sites/", "/ua/sites/", "/privacy/", "/ua/privacy/", "/demo/coffee/"]) {
    const o = await open(390, 844, { path: p }); await o.page.waitForTimeout(150);
    ok(o.errors.length === 0 && (await o.page.locator("body").innerText()).length > 200, "page " + p, o.errors); if (p === "/") ok(o.hosts.some((h) => h.includes("clarity")), "Clarity still runs on the main site"); await o.ctx.close();
  }
  // drawing cost: median and worst frame during a long scribble-like path that never wins (slow), CPU slowed down 4x
  const f = await open(390, 844, { dpr: 3 }); await f.begin(); const cd = await f.ctx.newCDPSession(f.page); await cd.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await f.page.evaluate(() => { window.gaps = []; let l = performance.now(); (function s() { requestAnimationFrame((n) => { window.gaps.push(n - l); l = n; s(); }); })(); });
  await f.draw(s.circle(await f.side(), { n: 160 }), { pace: 6 });
  const g = (await f.page.evaluate(() => window.gaps.slice(5))).sort((a, b) => a - b); const med = g[g.length >> 1], p95 = g[Math.floor(g.length * 0.95)];
  console.log("frames at 4x CPU slowdown, ms: median " + med.toFixed(1) + ", p95 " + p95.toFixed(1) + " (n=" + g.length + ")"); ok(med < 18 && p95 < 34, "smooth drawing on a slow device", [med, p95]); await f.ctx.close();
}

const guard = (n, p) => p.catch((e) => ok(false, n + " crashed", String(e).slice(0, 400)));
const has = (g) => !group || group === g;
if (has("phones")) await Promise.all([[375, 667], [390, 844], [393, 852]].map((v) => guard("journey " + v, journey(v))));
if (has("tablets")) await Promise.all([[430, 932], [768, 1024], [1440, 900]].map((v) => guard("journey " + v, journey(v))));
if (has("play")) await Promise.all([guard("shapes", shapesTest()), guard("rage", rageTest()), guard("storage", storage())]);
if (has("share")) await Promise.all([guard("sharing", sharing()), guard("analytics", analytics())]);
if (has("share")) await guard("site", site());
await browser.close(); server.close();
console.log(passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
