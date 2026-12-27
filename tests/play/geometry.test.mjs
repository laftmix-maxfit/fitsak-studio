// node --test tests/play/geometry.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { shapes as s } from "./shapes.mjs";
const geo = createRequire(import.meta.url)("../../js/play/geometry.js");

const SIZES = [224, 343, 398, 620];
const judge = (S, p) => geo.analyse(p, { size: S, cx: S / 2, cy: S / 2, final: true });
const rage = (S, p) => geo.chaos(p, { size: S }).rage;
const each = (fn) => SIZES.forEach(fn);

test("a mathematical circle is 100%, slow or fast, on every screen", () => each((S) => {
  for (const o of [{}, { ms: 20000, n: 900 }, { ms: 250, n: 18 }, { r: 0.2 }, { laps: 1.05 }]) assert.equal(judge(S, s.circle(S, o)).score, 100, JSON.stringify(o));
}));
test("a hand-drawn circle lands high, and a worse hand scores lower", () => {
  const median = (w) => { const v = Array.from({ length: 101 }, (_, i) => judge(343, s.hand(343, { seed: i + 1, wobble: w })).score).sort((a, b) => a - b); return v[50]; };
  const m = [0.02, 0.05, 0.08, 0.12].map(median);
  assert.ok(m[0] > 95 && m[0] < 100, String(m)); assert.ok(m[1] > 85 && m[1] < 95, String(m));
  assert.ok(m[0] > m[1] && m[1] > m[2] && m[2] > m[3], String(m));
});
test("an excellent human circle can round to 100%", () => {
  assert.ok(Array.from({ length: 200 }, (_, i) => judge(343, s.hand(343, { seed: i + 1, wobble: 0.01 })).score).includes(100));
});
test("ovals, squares and triangles score below circles", () => each((S) => {
  const oval = judge(S, s.circle(S, { sy: 0.66 })).score, sq = judge(S, s.square(S)).score, tri = judge(S, s.triangle(S)).score;
  assert.ok(oval < 65 && oval > 40, "oval " + oval); assert.ok(sq < 60 && sq > 35, "square " + sq); assert.ok(tri < 30, "triangle " + tri);
}));
test("taps, tiny drawings, lines and open arcs are not circles", () => each((S) => {
  assert.equal(judge(S, s.tap(S)).status, "tap");
  assert.equal(judge(S, s.circle(S, { r: 0.05 })).status, "tiny");
  for (const p of [s.line(S), s.circle(S, { laps: 0.5 }), s.circle(S, { laps: 0.8 })]) assert.equal(judge(S, p).status, "incomplete");
}));
test("the score is the same on a phone and on a desktop", () => {
  const v = SIZES.map((S) => judge(S, s.hand(S, { seed: 7, wobble: 0.05 })).score);
  assert.ok(Math.max(...v) - Math.min(...v) <= 0.2, String(v));
});
test("angry scribbles, zigzags and wandering loops are chaos", () => each((S) => {
  let ok = 0, all = 0;
  for (let i = 1; i <= 60; i++) for (const p of [s.scribble(S, { seed: i }), s.zigzag(S, { seed: i }), s.curls(S, { seed: i })]) { all++; if (rage(S, p)) ok++; }
  assert.ok(ok / all >= 0.98, ok + "/" + all);
}));
test("failed circles and other honest drawings are never chaos", () => each((S) => {
  for (let i = 1; i <= 100; i++) for (const w of [0.05, 0.12, 0.25]) assert.equal(rage(S, s.hand(S, { seed: i, wobble: w, ms: 700 })), false);
  for (const p of [s.circle(S), s.circle(S, { sy: 0.5 }), s.circle(S, { laps: 6, ms: 2500, n: 360 }), s.square(S, 600), s.triangle(S, 500), s.star(S, 700), s.line(S, 100), s.spiral(S, 1200), s.scribble(S, { ms: 40000 }), s.tap(S)]) assert.equal(rage(S, p), false);
}));
test("three quick failed circles in a row are not chaos", () => {
  let t = 0; const all = [];
  for (const k of [1, 2, 3]) { const p = s.hand(343, { seed: k, wobble: 0.12, ms: 700 }); p.forEach((q) => all.push({ ...q, t: q.t + t })); t += 1000; }
  assert.equal(rage(343, all), false);
});
