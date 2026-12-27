// Synthetic drawings shared by the unit and browser tests. Deterministic: a seeded generator, no Math.random().
export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const timed = (pts, ms) => pts.map((p, i) => ({ x: p[0], y: p[1], t: (i / (pts.length - 1)) * ms }));
function poly(corners, per) {
  const out = [];
  for (let i = 1; i < corners.length; i++) for (let k = 0; k < per; k++) {
    const a = corners[i - 1], b = corners[i];
    out.push([a[0] + ((b[0] - a[0]) * k) / per, a[1] + ((b[1] - a[1]) * k) / per]);
  }
  out.push(corners[corners.length - 1]);
  return out;
}
// S = side of the drawing area; everything is centred in it
export const shapes = {
  circle: (S, { n = 120, ms = 2000, r = 0.35, laps = 1, sx = 1, sy = 1, dx = 0, dy = 0 } = {}) =>
    timed(Array.from({ length: n + 1 }, (_, i) => { const a = (i / n) * Math.PI * 2 * laps - 1.2; return [S / 2 + dx * S + Math.cos(a) * r * S * sx, S / 2 + dy * S + Math.sin(a) * r * S * sy]; }), ms),
  // low harmonics + a gap between the ends + tremor: how a hand really draws
  hand: (S, { seed = 1, wobble = 0.03, r = 0.34, ms = 1800, n = 90 } = {}) => {
    const R = rng(seed), h = [2, 3, 4].map((k) => [k, (R() - 0.5) * 2 * wobble, R() * 6.3]);
    const drift = (R() - 0.5) * 2 * wobble, ox = (R() - 0.5) * 0.08, oy = (R() - 0.5) * 0.08;
    return timed(Array.from({ length: n + 1 }, (_, i) => {
      const u = i / n, a = u * Math.PI * 2 * (1 + drift * 0.6) - 1.5;
      let q = r * (1 + drift * u + (R() - 0.5) * wobble * 0.15);
      for (const [k, amp, ph] of h) q += r * amp * Math.cos(k * a + ph);
      return [S * (0.5 + ox + q * Math.cos(a)), S * (0.5 + oy + q * Math.sin(a))];
    }), ms);
  },
  square: (S, ms = 2500) => timed(poly([[.2, .2], [.8, .2], [.8, .8], [.2, .8], [.2, .2]].map((p) => p.map((v) => v * S)), 30), ms),
  triangle: (S, ms = 2500) => timed(poly([[.5, .15], [.85, .8], [.15, .8], [.5, .15]].map((p) => p.map((v) => v * S)), 30), ms),
  star: (S, ms = 2500) => timed(poly([0, 2, 4, 1, 3, 0].map((i) => { const a = (i / 5) * Math.PI * 2 - Math.PI / 2; return [S * (.5 + .4 * Math.cos(a)), S * (.5 + .4 * Math.sin(a))]; }), 24), ms),
  line: (S, ms = 600) => timed(poly([[.1 * S, .4 * S], [.9 * S, .55 * S]], 40), ms),
  spiral: (S, ms = 4000) => timed(Array.from({ length: 300 }, (_, i) => { const a = (i / 299) * Math.PI * 2 * 4, r = .05 + (.4 * i) / 299; return [S * (.5 + r * Math.cos(a)), S * (.5 + r * Math.sin(a))]; }), ms),
  zigzag: (S, { n = 14, ms = 1500, seed = 3 } = {}) => {
    const R = rng(seed), c = [];
    for (let i = 0; i <= n; i++) c.push([S * (i % 2 ? .85 + R() * .1 : .05 + R() * .1), S * (.12 + (.76 * i) / n)]);
    return timed(poly(c, 12), ms);
  },
  scribble: (S, { n = 22, ms = 2500, seed = 5 } = {}) => {
    const R = rng(seed), c = [];
    for (let i = 0; i <= n; i++) c.push([S * (.05 + R() * .9), S * (.05 + R() * .9)]);
    return timed(poly(c, 9), ms);
  },
  // loops that wander over the canvas, no sharp corners at all
  curls: (S, { ms = 3000, loops = 14, seed = 2 } = {}) => {
    const R = rng(seed), p = R() * 6;
    return timed(Array.from({ length: 420 }, (_, i) => { const u = i / 419, a = u * Math.PI * 2 * loops;
      return [S * (.5 + .3 * Math.sin(u * 7 + p) + .16 * Math.cos(a)), S * (.5 + .3 * Math.cos(u * 11 + p) + .16 * Math.sin(a))]; }), ms);
  },
  tap: (S) => [{ x: S / 2, y: S / 2, t: 0 }, { x: S / 2 + 1, y: S / 2, t: 60 }]
};
