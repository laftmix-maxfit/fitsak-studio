// The Impossible CAPTCHA — drawing analysis. Pure functions, no DOM: the page and the Node tests use the same file.
// A point is { x, y, t } in CSS pixels and milliseconds. `size` is the side of the square drawing area,
// every length is divided by it (or by the radius), so the result is the same on a phone and on a 27" screen.
(function (host) {
  "use strict";

  const TAU = Math.PI * 2;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const smooth = (v, lo, hi) => { const t = clamp((v - lo) / (hi - lo), 0, 1); return t * t * (3 - 2 * t); };

  function pathLength(pts) {
    let sum = 0;
    for (let i = 1; i < pts.length; i++) sum += dist(pts[i - 1], pts[i]);
    return sum;
  }

  // points at equal distances along the path: the score must not depend on speed or on the sampling rate
  function resample(pts, step) {
    if (pts.length < 2 || !(step > 0)) return pts.slice();
    const out = [{ x: pts[0].x, y: pts[0].y, t: pts[0].t || 0 }];
    let need = step;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], d = dist(a, b);
      if (!d) continue;
      let at = need;
      while (at <= d) {
        const k = at / d;
        out.push({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, t: (a.t || 0) + ((b.t || 0) - (a.t || 0)) * k });
        at += step;
      }
      need = at - d;
    }
    const last = pts[pts.length - 1];
    if (dist(out[out.length - 1], last) > step * 0.25) out.push({ x: last.x, y: last.y, t: last.t || 0 });
    return out;
  }

  // least-squares circle (Kasa); null when the points are close to a straight line
  function fitCircle(pts) {
    const n = pts.length;
    let mx = 0, my = 0;
    for (const p of pts) { mx += p.x; my += p.y; }
    mx /= n; my /= n;
    let suu = 0, svv = 0, suv = 0, suz = 0, svz = 0;
    for (const p of pts) {
      const u = p.x - mx, v = p.y - my, z = u * u + v * v;
      suu += u * u; svv += v * v; suv += u * v; suz += u * z; svz += v * z;
    }
    const det = suu * svv - suv * suv;
    if (det <= 1e-6 * (suu + svv) * (suu + svv)) return null;
    const cx = (suz * svv - svz * suv) / (2 * det), cy = (svz * suu - suz * suv) / (2 * det);
    return { x: mx + cx, y: my + cy, r: Math.sqrt(cx * cx + cy * cy + (suu + svv) / n) };
  }

  function radii(pts, c) {
    let mean = 0;
    const r = pts.map((p) => { const d = dist(p, c); mean += d; return d; });
    mean /= r.length;
    let sq = 0;
    for (const d of r) sq += (d - mean) * (d - mean);
    return { mean, dev: mean ? Math.sqrt(sq / r.length) / mean : 1 };
  }

  function cross(a, b, c) { return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x); }
  function selfIntersections(pts) {
    let count = 0;
    const n = pts.length - 1;
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[i + 1];
      const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
      for (let j = i + 2; j < n; j++) {
        const c = pts[j], d = pts[j + 1];
        if ((c.x < x0 && d.x < x0) || (c.x > x1 && d.x > x1) || (c.y < y0 && d.y < y0) || (c.y > y1 && d.y > y1)) continue;
        if (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0) count++;
      }
    }
    return count;
  }

  // places where the heading changes by more than `limit` radians within k samples; one hit per turn
  function sharpTurns(pts, k, limit) {
    let count = 0, skip = 0;
    for (let i = k; i < pts.length - k; i++) {
      if (skip > 0) { skip--; continue; }
      const a = pts[i - k], b = pts[i], c = pts[i + k];
      const ux = b.x - a.x, uy = b.y - a.y, vx = c.x - b.x, vy = c.y - b.y;
      const lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy);
      const turn = lu && lv ? Math.acos(clamp((ux * vx + uy * vy) / (lu * lv), -1, 1)) : Math.PI;
      if (turn > limit) { count++; skip = k; }
    }
    return count;
  }

  /*
   * analyse(points, { size, cx, cy, final })
   * status: "tap" | "tiny" | "incomplete" | "ok". While drawing (final: false) the score covers the arc so far.
   */
  function analyse(points, opt) {
    const size = opt.size, ref = { x: opt.cx, y: opt.cy };
    const length = pathLength(points);
    const out = { status: "tap", score: 0, length: length / size, radius: 0, deviation: 1, coverage: 0, laps: 0,
      gap: 1, circularity: 0, jump: 0, turns: 0, backtrack: 0, crossings: 0, offset: 0 };
    if (points.length < 3 || length < size * 0.08) return out;

    const pts = resample(points, length / 128);

    // turning around the reference dot tells how much of the arc is there and how far the fitted centre can be trusted
    const sweep = (c) => {
      let total = 0, plus = 0, minus = 0;
      const at = [0];
      for (let i = 1; i < pts.length; i++) {
        let d = Math.atan2(pts[i].y - c.y, pts[i].x - c.x) - Math.atan2(pts[i - 1].y - c.y, pts[i - 1].x - c.x);
        if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU;
        total += d;
        if (d > 0) plus += d; else minus -= d;
        at.push(total);
      }
      return { total: Math.abs(total), back: Math.min(plus, minus), at };
    };
    let centre = ref;
    const fit = fitCircle(pts);
    if (fit && fit.r < size && dist(fit, ref) < size * 0.6) {
      const trust = opt.final ? 1 : smooth(sweep(fit).total / TAU, 0.25, 0.6);
      centre = { x: ref.x + (fit.x - ref.x) * trust, y: ref.y + (fit.y - ref.y) * trust };
      out.offset = trust; // finished below, once the radius is known
    }
    const { mean: R, dev } = radii(pts, centre);
    const sw = sweep(centre);
    out.radius = R / size;
    out.deviation = dev;
    out.laps = sw.total / TAU;
    out.coverage = Math.min(1, out.laps);
    out.backtrack = sw.back / TAU;
    out.offset = R ? (out.offset * dist(fit || ref, ref)) / R : 1;

    // the ends may overlap: look for the point where the line meets its own beginning
    const third = Math.ceil(pts.length / 3), first = pts[0], last = pts[pts.length - 1];
    let gap = dist(first, last);
    if (out.laps > 0.9) {
      for (let i = 0; i < third; i++) gap = Math.min(gap, dist(pts[i], last), dist(pts[pts.length - 1 - i], first));
    }
    out.gap = R ? gap / R : 1;

    // isoperimetric quotient of the first lap: 1 for a circle, 0.785 for a square
    let lapEnd = pts.length;
    for (let i = 0; i < sw.at.length; i++) if (Math.abs(sw.at[i]) >= TAU) { lapEnd = i + 1; break; }
    const lap = pts.slice(0, lapEnd);
    let area = 0;
    for (let i = 0; i < lap.length; i++) { const a = lap[i], b = lap[(i + 1) % lap.length]; area += a.x * b.y - b.x * a.y; }
    const perimeter = pathLength(lap) + dist(lap[0], lap[lap.length - 1]);
    out.circularity = perimeter ? clamp((2 * TAU * Math.abs(area) / 2) / (perimeter * perimeter), 0, 1) : 0;

    // continuity: the longest jump between two real samples
    let jump = 0;
    for (let i = 1; i < points.length; i++) jump = Math.max(jump, dist(points[i - 1], points[i]));
    out.jump = R ? jump / R : 1;
    out.turns = sharpTurns(pts, 3, 0.9);
    out.crossings = selfIntersections(lap); // first lap only: overlapping ends are normal, extra laps cost points below

    let score = 100;
    score -= 320 * Math.max(0, dev - 0.01);
    score -= 25 * Math.max(0, out.offset - 0.08);
    score -= 60 * Math.max(0, out.backtrack - 0.01);
    score -= Math.min(12, 3 * out.turns);
    score -= Math.min(25, 4 * Math.max(0, out.crossings - 2));
    score -= 30 * Math.max(0, out.laps - 1.3);
    score -= 10 * Math.max(0, out.jump - 1);
    if (opt.final || out.laps > 0.95) score -= 40 * Math.max(0, 0.97 - out.circularity);
    if (opt.final) score -= 20 * Math.max(0, out.gap - 0.05);

    if (R < size * 0.11) out.status = "tiny";
    else if (out.coverage < 0.88) out.status = "incomplete";
    else out.status = "ok";
    if (opt.final && out.status === "tiny") score = 0;
    if (opt.final && out.status === "incomplete") score *= out.coverage * out.coverage;
    out.score = Math.round(clamp(score, 0, 100) * 10) / 10;
    return out;
  }

  /*
   * chaos(points, { size }) — is this an angry scribble? Several signals must agree; a failed circle,
   * several neat laps, a square, a spiral or slow doodling must not pass.
   */
  function chaos(points, opt) {
    const size = opt.size, step = size / 40;
    const res = { rage: false, evidence: 0, length: 0, reversals: 0, crossings: 0, speed: 0, spread: 0, deviation: 0 };
    if (points.length < 8) return res;
    const pts = resample(points, step).slice(-420);
    res.length = ((pts.length - 1) * step) / size;
    if (res.length < 3) return res;

    // peak speed over any 0.7 s: people often start politely and lose it halfway
    let head = 0;
    for (let i = 0; i < pts.length; i++) {
      while (pts[i].t - pts[head].t > 700) head++;
      const span = pts[i].t - pts[head].t;
      if (span > 350) res.speed = Math.max(res.speed, ((i - head) * step) / size / (span / 1000));
    }
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, mx = 0, my = 0;
    const cells = new Set();
    for (const p of pts) {
      x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
      mx += p.x; my += p.y;
      cells.add(Math.floor((p.x / size) * 8) + ":" + Math.floor((p.y / size) * 8));
    }
    const w = (x1 - x0) / size, h = (y1 - y0) / size;
    res.spread = cells.size / 64;
    res.deviation = radii(pts, { x: mx / pts.length, y: my / pts.length }).dev;
    res.reversals = sharpTurns(pts, 3, 1.75);
    res.crossings = selfIntersections(pts);

    res.evidence =
      0.34 * Math.min(1.2, res.reversals / 9) +
      0.30 * Math.min(1.5, res.crossings / 16) +
      0.20 * Math.min(1.3, res.speed / 2.4) +
      0.16 * Math.min(1, res.spread / 0.35);
    res.rage = res.length >= 4.2 && res.speed >= 1.2 && res.deviation >= 0.17 &&
      Math.max(w, h) >= 0.45 && Math.min(w, h) >= 0.12 &&
      (res.reversals >= 5 || res.crossings >= 12) && res.evidence >= 0.74;
    return res;
  }

  function band(score) {
    if (score >= 100) return "perfect";
    if (score >= 95) return "blue";
    if (score >= 80) return "yellow";
    if (score >= 50) return "orange";
    return "red";
  }

  const api = { analyse, chaos, band, resample, pathLength, selfIntersections, fitCircle };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else (host.FS_PLAY = host.FS_PLAY || {}).geometry = api;
})(typeof window !== "undefined" ? window : globalThis);
