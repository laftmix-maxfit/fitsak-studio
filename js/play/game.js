// The Impossible CAPTCHA — the game itself: input, drawing, states, sharing, saved progress, analytics.
// An entertainment page, not a security check: nothing here protects anything.
(function () {
  "use strict";
  const { geometry: geo, sound, story } = window.FS_PLAY;
  const $ = (id) => document.getElementById(id);
  const root = document.documentElement;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  const el = { landing: $("landing"), game: $("game"), stage: $("stage"), ink: $("ink"), tip: $("tip"), score: $("score"),
    verdict: $("verdict"), hint: $("hint"), attempt: $("attempt"), best: $("best"), bestRow: $("best-row"),
    human: $("human"), bot: $("bot"), sheet: $("sheet"), toast: $("toast") };

  /* ---------- words ---------- */
  const SAY = {
    red: ["Is that a potato?", "Interesting interpretation of a circle.", "Geometry has left the chat.", "Please try using your hand."],
    orange: ["Almost. In another universe.", "Is this abstract art?", "Your circle needs therapy."],
    yellow: ["Close. Unfortunately, close is useless.", "Try again, human.", "We expected better."],
    blue: ["Suspiciously good.", "Are you hiding a compass?", "One more try. Probably."],
    edge: ["That’s unfortunate.", "So close. So painfully close."],
    exact: ["Imagine failing by 0.1%."], // only for 99.9: the number has to be true
    incomplete: ["You forgot the rest of it.", "Circles usually end where they begin.", "Lovely banana. Now a circle."],
    tiny: ["We can’t see that from here. Bigger.", "Is that a circle for ants?"],
    tap: ["That’s a dot. Round, but no."]
  };
  const HINTS = { 5: "Maybe you’re trying too hard.", 8: "Humans make mistakes.", 12: "How do you feel about this test?", 15: "Show us how you REALLY feel." };
  const AWARDS = {
    almost_human: "Almost Human", definitely_a_robot: "Definitely a Robot", professional_overthinker: "Professional Overthinker",
    anger_management: "Anger Management", why_are_you_still_here: "Why Are You Still Here?"
  };

  let lastLine = "";
  function pick(list) {
    const pool = list.filter((s) => s !== lastLine);
    lastLine = (pool.length ? pool : list)[Math.floor(Math.random() * (pool.length || list.length))];
    return lastLine;
  }
  function lineFor(status, score) {
    if (status !== "ok") return pick(SAY[status]);
    if (score === 99.9) return pick(SAY.exact.concat(SAY.edge));
    if (score >= 99.1) return pick(SAY.edge);
    return pick(SAY[geo.band(score)]);
  }

  /* ---------- saved progress (this browser only) ---------- */
  const KEY = "fs_play";
  const saved = { best: 0, attempts: 0, wins: 0, seconds: 0, sound: true, theme: "", awards: [] };
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) || "{}") || {};
    const num = (v, max) => (typeof v === "number" && isFinite(v) && v >= 0 ? Math.min(v, max) : 0);
    saved.best = num(raw.best, 100);
    saved.attempts = num(raw.attempts, 1e9);
    saved.wins = num(raw.wins, 1e9);
    saved.seconds = num(raw.seconds, 1e12);
    saved.sound = raw.sound !== false;
    saved.theme = raw.theme === "dark" || raw.theme === "light" ? raw.theme : "";
    if (Array.isArray(raw.awards)) saved.awards = raw.awards.filter((a, i, all) => Object.prototype.hasOwnProperty.call(AWARDS, a) && all.indexOf(a) === i);
  } catch (e) { /* storage blocked or damaged: play without it */ }
  function save() { try { window.localStorage.setItem(KEY, JSON.stringify(saved)); } catch (e) { /* ignore */ } }

  /* ---------- analytics: the gtag that js/app.js set up, with its consent state; no second tag ---------- */
  const device = (() => {
    if (!window.matchMedia("(pointer: coarse)").matches) return "desktop";
    return Math.min(window.screen.width, window.screen.height) >= 600 ? "tablet" : "mobile";
  })();
  function track(name, params) {
    try {
      if (typeof window.gtag !== "function") return;
      const p = Object.assign({ page_language: "en", device_type: device }, params);
      try { if (window.localStorage.getItem("fs_internal") === "1") p.traffic_type = "internal"; } catch (e) { /* ignore */ }
      window.gtag("event", name, p);
    } catch (e) { /* analytics must never break the game */ }
  }

  /* ---------- one run: from the checkbox (or "Play again") to the verification ---------- */
  let run = null;
  function newRun() { run = { attempts: 0, best: 0, drawing: null, ms: 0 }; clockAt = performance.now(); }
  // only the time while the page is on screen counts
  let clockAt = 0;
  function clock() {
    const now = performance.now();
    if (run && !document.hidden && state !== "human" && state !== "bot") { run.ms += now - clockAt; saved.seconds = Math.round((saved.seconds + (now - clockAt) / 1000) * 10) / 10; }
    clockAt = now;
    return run ? run.ms / 1000 : 0;
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { // the clock must take the visible part before it stops
      const now = performance.now();
      if (run && state !== "human" && state !== "bot") { run.ms += now - clockAt; saved.seconds += (now - clockAt) / 1000; save(); }
      clockAt = now;
    } else clockAt = performance.now();
  });
  window.addEventListener("pagehide", () => { clock(); save(); });

  const two = (n) => String(n).padStart(2, "0");
  function stamp(sec) {
    const s = Math.floor(sec), h = Math.floor(s / 3600);
    return (h ? h + ":" : "") + two(Math.floor(s / 60) % 60) + ":" + two(s % 60);
  }
  function spoken(sec) {
    const plural = (n, w) => n + " " + w + (n === 1 ? "" : "s");
    if (sec < 60) return plural(Math.max(1, Math.floor(sec)), "second");
    if (sec < 3600) return plural(Math.floor(sec / 60), "minute");
    return plural(Math.floor(sec / 3600), "hour");
  }
  const percent = (v) => (v === 100 ? "100%" : v.toFixed(1) + "%");

  /* ---------- state ---------- */
  // landing → idle ⇄ drawing → result; busy = an animation owns the screen; human / bot = the endings
  let state = "landing";
  const facts = { size: 0, dpr: 1 };
  let pen = null;         // { id, points, length, rect }
  let burst = [];         // quick strokes in a row, judged together
  let lastUp = 0, lastStatus = "";
  let painted = [];       // what is on the canvas: [{ points, colors }]
  let shown = 0, target = 0, scoring = false, frame = 0, checkedAt = 0;

  /* ---------- canvas ---------- */
  const inkCtx = el.ink.getContext("2d"), tipCtx = el.tip.getContext("2d");
  let palette = {};
  function readPalette() {
    const css = getComputedStyle(root), v = (n) => css.getPropertyValue(n).trim();
    palette = { red: v("--red"), orange: v("--orange"), yellow: v("--yellow"), blue: v("--blue"), perfect: v("--green"), idle: v("--ink") };
  }
  function fitCanvas() {
    const size = el.stage.clientWidth;
    if (!size) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    if (size === facts.size && dpr === facts.dpr) return;
    const k = facts.size ? size / facts.size : 1;
    if (k !== 1) painted.forEach((s) => s.points.forEach((p) => { p.x *= k; p.y *= k; }));
    facts.size = size; facts.dpr = dpr;
    [el.ink, el.tip].forEach((c) => { c.width = c.height = Math.round(size * dpr); });
    repaint();
  }
  const penWidth = () => Math.max(6, facts.size * 0.02);
  function prepare(g, color) { g.setTransform(facts.dpr, 0, 0, facts.dpr, 0, 0); g.lineCap = g.lineJoin = "round"; g.lineWidth = penWidth(); g.strokeStyle = g.fillStyle = color; }
  const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  // the finished part of the line is a chain of curves between midpoints
  function segment(g, pts, i, color) {
    prepare(g, color);
    g.beginPath();
    if (i === 0) { g.arc(pts[0].x, pts[0].y, penWidth() / 2, 0, 7); g.fill(); return; }
    const from = i === 1 ? pts[0] : mid(pts[i - 2], pts[i - 1]), to = mid(pts[i - 1], pts[i]);
    g.moveTo(from.x, from.y);
    g.quadraticCurveTo(pts[i - 1].x, pts[i - 1].y, to.x, to.y);
    g.stroke();
  }
  // the last half-segment lives on its own layer, so the line always reaches the finger
  function drawTip(pts, color) {
    tipCtx.setTransform(1, 0, 0, 1, 0, 0);
    tipCtx.clearRect(0, 0, el.tip.width, el.tip.height);
    if (!pts || pts.length < 2) return;
    prepare(tipCtx, color);
    const a = mid(pts[pts.length - 2], pts[pts.length - 1]), b = pts[pts.length - 1];
    tipCtx.beginPath(); tipCtx.moveTo(a.x, a.y); tipCtx.lineTo(b.x, b.y); tipCtx.stroke();
  }
  function wipe() {
    inkCtx.setTransform(1, 0, 0, 1, 0, 0);
    inkCtx.clearRect(0, 0, el.ink.width, el.ink.height);
    drawTip(null);
  }
  function repaint(one) {
    wipe();
    painted.forEach((s) => {
      for (let i = 0; i < s.points.length; i++) segment(inkCtx, s.points, i, palette[one || s.colors[i]] || palette.idle);
      if (s.points.length > 1) { // no live tip any more: close the last half-segment
        const n = s.points.length, a = mid(s.points[n - 2], s.points[n - 1]), b = s.points[n - 1];
        prepare(inkCtx, palette[one || s.colors[n - 1]] || palette.idle);
        inkCtx.beginPath(); inkCtx.moveTo(a.x, a.y); inkCtx.lineTo(b.x, b.y); inkCtx.stroke();
      }
    });
  }
  function clearStage() { painted = []; burst = []; wipe(); el.stage.classList.remove("has-score", "is-perfect", "is-frozen"); setScore(null); }

  /* ---------- live number ---------- */
  function setScore(v) {
    if (v === null) { scoring = false; shown = target = 0; el.score.textContent = ""; el.stage.setAttribute("data-band", "idle"); return; }
    const text = percent(v);
    if (el.score.textContent !== text) el.score.textContent = text;
    el.stage.setAttribute("data-band", geo.band(Math.round(v * 10) / 10));
  }
  function loop() {
    frame = 0;
    if (pen) live(); // may end the drawing
    if (scoring) {
      shown += (target - shown) * (calm.matches ? 1 : 0.24);
      if (Math.abs(target - shown) < 0.05) shown = target;
      setScore(shown);
    }
    if (!pen && (!scoring || shown === target)) return;
    frame = requestAnimationFrame(loop);
  }
  const wake = () => { if (!frame) frame = requestAnimationFrame(loop); };

  function live() {
    const pts = pen.points;
    // paint what arrived since the previous frame
    if (pen.done < pts.length) {
      if (pen.length > facts.size * 0.12) {
        const a = geo.analyse(pts, { size: facts.size, cx: facts.size / 2, cy: facts.size / 2, final: false });
        if (!scoring) { scoring = true; shown = a.score; }
        target = a.score;
        const v = pts[pts.length - 1], u = pts[Math.max(0, pts.length - 6)], dt = Math.max(8, v.t - u.t);
        sound.humSet(target, (Math.hypot(v.x - u.x, v.y - u.y) / facts.size / dt) * 1000);
      }
      const band = scoring ? geo.band(target) : "blue";
      for (; pen.done < pts.length; pen.done++) { pen.colors[pen.done] = band; segment(inkCtx, pts, pen.done, palette[band]); }
      drawTip(pts, palette[band]);
    }
    const now = performance.now();
    if (now - checkedAt > 90) { checkedAt = now; if (isRage()) rage(); }
  }
  function isRage() { return geo.chaos(burst.concat(pen ? pen.points : []), { size: facts.size }).rage; }

  /* ---------- input ---------- */
  function add(e) {
    const x = e.clientX - pen.rect.left, y = e.clientY - pen.rect.top;
    const last = pen.points[pen.points.length - 1];
    if (last) {
      const d = Math.hypot(x - last.x, y - last.y);
      if (d < 1) return;
      pen.length += d;
    }
    pen.points.push({ x, y, t: e.timeStamp || performance.now() });
  }
  function down(e) {
    if (pen || (state !== "idle" && state !== "result") || e.isPrimary === false || (e.pointerType === "mouse" && e.button !== 0)) return;
    e.preventDefault();
    sound.unlock();
    clock();
    if (el.stage.getAnimations) el.stage.getAnimations().forEach((a) => a.cancel()); // a shake must not shift the coordinates
    fitCanvas();
    // several quick unfinished strokes in a row belong together and stay on the canvas
    if (performance.now() - lastUp > 700 || lastStatus === "ok") clearStage();
    else { el.stage.classList.remove("has-score"); setScore(null); }
    pen = { id: e.pointerId, points: [], colors: [], length: 0, done: 0, rect: el.stage.getBoundingClientRect() };
    painted.push(pen);
    try { el.stage.setPointerCapture(e.pointerId); } catch (err) { /* the window listeners below still work */ }
    add(e);
    state = "drawing";
    el.stage.classList.add("is-drawing");
    say("", "");
    showAttempt(run.attempts + 1);
    sound.humStart();
    wake();
  }
  function move(e) {
    if (!pen || e.pointerId !== pen.id) return;
    const all = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    (all.length ? all : [e]).forEach(add);
  }
  function up(e) {
    if (!pen || e.pointerId !== pen.id) return;
    if (e.type === "pointerup") add(e);
    if (pen.points.length) live(); // may end in rage() and clear pen
    if (!pen) return;
    const done = pen;
    release();
    // the system took the touch away (a call, a gesture): not the player's fault, unless they were clearly raging
    if (e.type === "pointercancel") {
      if (geo.chaos(burst.concat(done.points), { size: facts.size }).rage) { rage(done); return; }
      clearStage(); state = "idle"; showAttempt(run.attempts + 1);
      return;
    }
    if (geo.chaos(burst.concat(done.points), { size: facts.size }).rage) { rage(done); return; }
    judge(done);
  }
  function release() {
    const id = pen.id;
    pen = null;
    sound.humStop();
    el.stage.classList.remove("is-drawing");
    try { el.stage.releasePointerCapture(id); } catch (err) { /* already released */ }
  }
  el.stage.addEventListener("pointerdown", down);
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", up);
  // older iOS and in-app browsers scroll or pull the page down in spite of touch-action; only inside the drawing area
  ["touchstart", "touchmove"].forEach((n) => el.stage.addEventListener(n, (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false }));
  ["contextmenu", "selectstart", "dragstart"].forEach((n) => el.stage.addEventListener(n, (e) => e.preventDefault()));

  /* ---------- judging ---------- */
  function say(text, hint) {
    if (el.verdict.textContent !== text) el.verdict.textContent = text;
    el.hint.textContent = hint || "";
    if (text) { el.verdict.classList.remove("pop"); void el.verdict.offsetWidth; el.verdict.classList.add("pop"); }
  }
  function showAttempt(n) { el.attempt.textContent = "#" + Math.max(1, n); }
  function showBest() { el.best.textContent = saved.best ? percent(saved.best) : "–"; }
  function shake(node, power) {
    if (calm.matches || !node.animate) return;
    const p = power, f = [0, -p, p * 0.8, -p * 0.6, p * 0.35, -p * 0.15, 0].map((x) => ({ transform: "translateX(" + x + "px)" }));
    node.animate(f, { duration: 380, easing: "ease-out" });
  }
  const buzz = (p) => { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { /* ignore */ } };

  // returns the ids unlocked just now, joined for analytics
  function unlockAwards(extra, score) {
    const now = [];
    const give = (id, ok) => { if (ok && saved.awards.indexOf(id) < 0) { saved.awards.push(id); now.push(id); } };
    give("almost_human", score >= 99);
    give("definitely_a_robot", score >= 100);
    give("professional_overthinker", saved.attempts >= 20);
    give("why_are_you_still_here", saved.attempts >= 50);
    if (extra) give(extra, true);
    return now;
  }
  function announce(ids) { ids.forEach((id) => toast("Achievement unlocked: " + AWARDS[id], "award")); }
  const withAwards = (params, ids) => (ids.length ? Object.assign(params, { achievement_name: ids.join(",") }) : params);

  function countAttempt() { run.attempts++; saved.attempts++; showAttempt(run.attempts); return Math.round(clock()); }

  function judge(stroke) {
    const S = facts.size;
    const a = geo.analyse(stroke.points, { size: S, cx: S / 2, cy: S / 2, final: true });
    const sameBurst = burst.length > 0;
    burst = burst.concat(stroke.points);
    lastUp = performance.now(); lastStatus = a.status;
    repaint();
    state = "result";
    wake();

    if (a.status === "tap" || a.status === "tiny") { // not an attempt, just a misunderstanding
      setScore(null);
      if (!sameBurst) say(lineFor(a.status), "");
      showAttempt(run.attempts);
      return;
    }
    target = a.score;
    if (!scoring) shown = a.score;
    scoring = true;
    el.stage.classList.add("has-score");
    if (a.status === "incomplete" && sameBurst) { showAttempt(run.attempts); return; } // one attempt, many strokes

    const seconds = countAttempt();
    const ok = a.status === "ok";
    let improved = false;
    if (ok && a.score > run.best) {
      run.best = a.score;
      run.drawing = geo.resample(stroke.points, S / 90).map((p) => ({ x: p.x / S, y: p.y / S }));
    }
    if (ok && a.score > saved.best) { saved.best = a.score; improved = true; }
    const awards = unlockAwards("", ok ? a.score : 0);
    save();
    showBest();
    el.bestRow.classList.toggle("is-new", improved);

    const perfect = ok && a.score >= 100;
    const base = { attempt_number: run.attempts, accuracy_score: a.score, duration_seconds: seconds };
    track("captcha_attempt", withAwards(Object.assign({ completion_status: perfect ? "bot_detected" : ok ? "rejected" : "incomplete" }, base), awards));
    if (improved) track("captcha_personal_best", Object.assign({}, base));
    if (perfect) { beTooPerfect(base, awards); return; }

    announce(awards);
    sound.play("reject", a.score);
    buzz(25);
    shake(el.stage, ok ? 9 : 6);
    const n = run.attempts;
    say(lineFor(a.status, a.score), HINTS[n] || (n > 15 && n % 5 === 0 ? HINTS[15] : ""));
  }

  /* ---------- ending one: too good ---------- */
  async function beTooPerfect(base, awards) {
    state = "busy";
    track("captcha_perfect_circle", Object.assign({}, base));
    shown = target = 100;
    setScore(100);
    repaint("perfect");
    el.stage.classList.add("is-perfect");
    say("100% PERFECT!", "");
    sound.play("perfect");
    buzz([20, 40, 20]);
    if (!calm.matches && el.stage.animate) el.stage.animate([{ transform: "scale(1)" }, { transform: "scale(1.035)" }, { transform: "scale(1)" }], { duration: 600, easing: "cubic-bezier(.3,1.5,.5,1)" });
    await wait(800);
    clock();
    state = "bot";
    open(el.bot);
    sound.play("alarm");
    buzz([120, 60, 120, 60, 260]);
    shake(el.bot.firstElementChild, 16);
    track("captcha_bot_detected", Object.assign({ completion_status: "bot_detected" }, base));
    announce(awards);
  }

  /* ---------- ending two ---------- */
  async function rage(stroke) {
    const last = stroke || pen;
    if (pen) release();
    state = "busy";
    const S = facts.size;
    const a = geo.analyse(last.points, { size: S, cx: S / 2, cy: S / 2, final: true });
    const seconds = countAttempt();
    saved.wins++;
    const awards = unlockAwards("anger_management", 0);
    save();
    const base = { attempt_number: run.attempts, accuracy_score: a.score, duration_seconds: seconds };
    track("captcha_attempt", Object.assign({ completion_status: "human_verified" }, base));
    track("captcha_rage_detected", Object.assign({}, base));

    // everything stops
    cancelAnimationFrame(frame); frame = 0;
    setScore(null);
    say("", "");
    repaint("idle");
    el.stage.classList.add("is-frozen");
    sound.play("freeze");
    buzz(60);
    await wait(850);

    clock();
    state = "human";
    $("s-attempts").textContent = String(run.attempts);
    $("s-best").textContent = run.best ? percent(run.best) : "None";
    $("s-time").textContent = stamp(run.ms / 1000);
    showBadges();
    open(el.human);
    evidence();
    if (!calm.matches) { countUp($("s-attempts"), run.attempts, (v) => String(Math.round(v))); if (run.best) countUp($("s-best"), run.best, percent); countUp($("s-humanity"), 100, (v) => Math.round(v) + "%"); confetti(); }
    sound.play("verified");
    buzz([30, 50, 30, 50, 80]);
    track("captcha_completed", withAwards({ attempt_number: run.attempts, accuracy_score: run.best, duration_seconds: seconds, completion_status: "human_verified" }, awards));
    setTimeout(() => announce(awards), 1300);
  }

  function countUp(node, to, format) {
    const t0 = performance.now(), len = 900;
    (function step(now) {
      const k = Math.min(1, Math.max(0, (now - t0) / len)), v = to * (1 - Math.pow(1 - k, 3));
      node.textContent = format(k === 1 ? to : v);
      if (k < 1 && state === "human") requestAnimationFrame(step);
      else node.textContent = format(to);
    })(t0);
  }

  // the frozen drawing becomes the background of the green screen
  function evidence() {
    const c = $("evidence"), side = 1000, g = c.getContext("2d"), k = side / facts.size;
    c.width = c.height = side;
    g.strokeStyle = "#FFFFFF"; g.lineWidth = 16; g.lineCap = g.lineJoin = "round";
    painted.forEach((s) => {
      g.beginPath();
      s.points.forEach((p, i) => (i ? g.lineTo(p.x * k, p.y * k) : g.moveTo(p.x * k, p.y * k)));
      g.stroke();
    });
  }

  function showBadges() {
    const ids = Object.keys(AWARDS), list = $("badges");
    $("badge-count").textContent = saved.awards.length + " of " + ids.length + " hidden achievements";
    list.textContent = "";
    ids.forEach((id) => {
      const li = document.createElement("li"), have = saved.awards.indexOf(id) >= 0;
      li.textContent = have ? AWARDS[id] : "???";
      if (!have) li.className = "locked";
      list.appendChild(li);
    });
  }

  function confetti() {
    const c = $("confetti"), g = c.getContext("2d"), dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = window.innerWidth, H = window.innerHeight, colors = ["#FFFFFF", "#111111", "#345BFF", "#FFCB2E", "#FF3B30"];
    c.hidden = false; c.width = W * dpr; c.height = H * dpr;
    const bits = Array.from({ length: W < 700 ? 80 : 140 }, (_, i) => {
      const side = i % 2 ? 1 : -1, power = 0.55 + Math.random() * 0.75;
      return { x: W / 2 + side * W * 0.42, y: H * 0.72, vx: -side * power * Math.min(W, 900) * 0.75 * Math.random(), vy: -power * H * 1.05, a: Math.random() * 6, va: (Math.random() - 0.5) * 14, s: 6 + Math.random() * 7, c: colors[i % colors.length], round: i % 3 === 0 };
    });
    let last = performance.now(), age = 0;
    (function step(now) {
      const dt = Math.min(0.04, Math.max(0, (now - last) / 1000));
      last = now; age += dt;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);
      if (age > 3.6 || state !== "human") { c.hidden = true; return; }
      bits.forEach((b) => {
        b.vy += H * 1.5 * dt; b.vx *= 1 - 0.7 * dt; b.vy *= 1 - 0.5 * dt;
        b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.va * dt;
        g.save(); g.translate(b.x, b.y); g.rotate(b.a); g.fillStyle = b.c;
        if (b.round) { g.beginPath(); g.arc(0, 0, b.s / 2, 0, 7); g.fill(); } else g.fillRect(-b.s / 2, -b.s / 4, b.s, b.s / 2);
        g.restore();
      });
      requestAnimationFrame(step);
    })(last);
  }

  /* ---------- screens ---------- */
  const behind = [document.querySelector(".top"), document.querySelector("main")];
  function open(screen) {
    screen.hidden = false;
    screen.scrollTop = 0;
    screen.classList.add("is-in");
    behind.forEach((n) => { n.inert = true; });
    screen.querySelector("h2").focus({ preventScroll: true });
  }
  function reset() {
    [el.human, el.bot].forEach((s) => { s.hidden = true; s.classList.remove("is-in"); });
    behind.forEach((n) => { n.inert = false; });
    clearStage();
    lastUp = 0; lastStatus = "";
    state = "idle";
    newRun();
    showAttempt(1);
    showBest();
    el.bestRow.classList.remove("is-new");
    say("", "");
  }
  function restart(source) {
    clock();
    track("captcha_restart", { attempt_number: run.attempts, accuracy_score: run.best, duration_seconds: Math.round(run.ms / 1000), completion_status: source });
    save();
    sound.unlock();
    sound.play("tick");
    reset();
  }
  $("restart").addEventListener("click", () => { if (state === "idle" || state === "result") restart("in_progress"); });
  document.querySelectorAll("[data-again]").forEach((b) => b.addEventListener("click", () => restart(state === "bot" ? "bot_detected" : "human_verified")));

  // the checkbox grows into the drawing area
  async function begin() {
    if (state !== "landing") return;
    state = "busy";
    sound.unlock();
    sound.play("check");
    buzz(15);
    track("captcha_start", { attempt_number: 0 });
    const from = $("check-box").getBoundingClientRect();
    const show = () => { el.landing.hidden = true; el.game.hidden = false; window.scrollTo(0, 0); fitCanvas(); };
    if (calm.matches || !el.stage.animate) show();
    else {
      const ghost = document.createElement("div");
      ghost.className = "ghost";
      const at = (r, radius) => ({ left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px", borderRadius: radius });
      Object.assign(ghost.style, at(from, "14px"));
      document.body.appendChild(ghost);
      document.body.classList.add("is-leaving");
      await wait(140);
      show();
      const to = el.stage.getBoundingClientRect();
      el.stage.style.visibility = "hidden";
      Array.from(el.game.children).forEach((n, i) => { if (n !== el.stage) n.animate([{ opacity: 0, transform: "translateY(14px)" }, { opacity: 1, transform: "none" }], { duration: 420, delay: 180 + i * 50, easing: "cubic-bezier(.2,.8,.2,1)", fill: "backwards" }); });
      const grow = ghost.animate([at(from, "14px"), at(to, "32px")], { duration: 520, easing: "cubic-bezier(.3,1.25,.45,1)", fill: "forwards" });
      await Promise.race([grow.finished.catch(() => {}), wait(700)]);
      el.stage.style.visibility = "";
      ghost.remove();
      document.body.classList.remove("is-leaving");
    }
    newRun();
    state = "idle";
  }
  $("start").addEventListener("click", begin);

  /* ---------- toggles ---------- */
  function syncToggles() {
    $("sound").setAttribute("aria-pressed", String(saved.sound));
    const dark = saved.theme ? saved.theme === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
    $("theme").setAttribute("aria-pressed", String(dark));
    readPalette();
    return dark;
  }
  $("sound").addEventListener("click", () => { saved.sound = !saved.sound; sound.set(saved.sound); sound.unlock(); save(); syncToggles(); sound.play("tick"); });
  $("theme").addEventListener("click", () => {
    saved.theme = syncToggles() ? "light" : "dark";
    root.setAttribute("data-theme", saved.theme);
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => { m.content = saved.theme === "dark" ? "#0E0F12" : "#F7F7F8"; });
    save(); syncToggles(); repaint();
    sound.unlock(); sound.play("tick");
  });

  /* ---------- toasts, one after another ---------- */
  const queue = [];
  let toasting = false;
  async function toast(text, fx) {
    queue.push([text, fx]);
    if (toasting) return;
    toasting = true;
    while (queue.length) {
      const [msg, sfx] = queue.shift();
      el.toast.textContent = msg;
      el.toast.classList.add("is-on");
      if (sfx) sound.play(sfx);
      await wait(2600);
      el.toast.classList.remove("is-on");
      await wait(300);
    }
    toasting = false;
  }

  /* ---------- sharing ---------- */
  const home = document.querySelector('link[rel="canonical"]').href;
  function shareUrl() {
    const url = new URL(home);
    url.search = new URLSearchParams({ utm_source: "share", utm_medium: "viral", utm_campaign: "impossible_captcha" }).toString();
    return url.toString();
  }
  // no hint about the solution in here, ever
  const shareText = () => "I spent " + spoken(run.ms / 1000) + " trying to prove I’m human. 💀 Can you beat me?";
  const shareFacts = (method) => ({ share_method: method, attempt_number: run.attempts, accuracy_score: run.best, duration_seconds: Math.round(run.ms / 1000), completion_status: state === "human" ? "human_verified" : state === "bot" ? "bot_detected" : "in_progress" });

  async function copy(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* old or in-app browser */ }
    const area = document.createElement("textarea");
    area.value = text; area.readOnly = true;
    area.style.cssText = "position:fixed;top:0;left:0;opacity:0;font-size:16px";
    document.body.appendChild(area);
    area.select(); area.setSelectionRange(0, text.length);
    let ok = false;
    try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
    area.remove();
    return ok;
  }
  async function shareLink() {
    if (state === "busy" || state === "drawing") return;
    clock();
    const text = shareText(), url = shareUrl();
    const native = typeof navigator.share === "function";
    track("captcha_share_click", shareFacts(native ? "native" : "clipboard"));
    if (native) {
      try { await navigator.share({ title: "The Impossible CAPTCHA", text, url }); track("captcha_share_success", shareFacts("native")); return; }
      catch (e) { if (e && e.name === "AbortError") return; } // closed by the player: that is an answer, not an error
    }
    if (await copy(text + " " + url)) { toast("Copied. Go ruin a friend’s day."); track("captcha_share_success", shareFacts("clipboard")); }
    else toast("Couldn’t copy. The link is " + new URL(home).host + new URL(home).pathname);
  }
  $("share").addEventListener("click", shareLink);
  $("challenge").addEventListener("click", shareLink);

  let card = null; // { file, url }
  async function openStory(verdict) {
    const link = new URL(home);
    const canvas = story.draw({ verdict, drawing: run.drawing, best: percent(run.best), attempts: run.attempts, time: stamp(run.ms / 1000), link: link.host + link.pathname });
    $("sheet-img").src = canvas.toDataURL("image/png"); // a data URL, because in-app browsers cannot save a blob by long press
    const blob = await story.toBlob(canvas);
    if (card && card.url) URL.revokeObjectURL(card.url);
    card = { file: null, url: blob ? URL.createObjectURL(blob) : canvas.toDataURL("image/png") };
    try { if (blob) card.file = new File([blob], "impossible-captcha.png", { type: "image/png" }); } catch (e) { card.file = null; }
    $("sheet-save").href = card.url;
    let can = false;
    try { can = !!(card.file && navigator.canShare && navigator.canShare({ files: [card.file] })); } catch (e) { can = false; }
    $("sheet-share").hidden = !can;
    if (el.sheet.open) return;
    if (el.sheet.showModal) el.sheet.showModal(); else el.sheet.setAttribute("open", "");
  }
  document.querySelectorAll("[data-story]").forEach((b) => b.addEventListener("click", () => openStory(b.getAttribute("data-story"))));
  $("sheet-share").addEventListener("click", async () => {
    track("captcha_share_click", shareFacts("story_native"));
    try { await navigator.share({ files: [card.file], text: shareText() + " " + shareUrl() }); track("captcha_share_success", shareFacts("story_native")); }
    catch (e) { if (!e || e.name !== "AbortError") toast("Sharing isn’t available here. Save the picture instead."); }
  });
  // the browser does not report whether a download was saved, so only the click is counted
  $("sheet-save").addEventListener("click", () => track("captcha_share_click", shareFacts("story_download")));
  const closeSheet = () => { if (el.sheet.close) el.sheet.close(); else el.sheet.removeAttribute("open"); };
  $("sheet-close").addEventListener("click", closeSheet);
  el.sheet.addEventListener("click", (e) => { if (e.target === el.sheet) closeSheet(); });

  document.querySelectorAll("[data-portfolio]").forEach((a) => a.addEventListener("click", () => {
    track("captcha_portfolio_click", { cta_location: a.getAttribute("data-portfolio"), attempt_number: run ? run.attempts : 0, completion_status: state === "human" ? "human_verified" : state === "landing" ? "not_started" : "in_progress" });
  }));

  /* ---------- start ---------- */
  sound.set(saved.sound);
  syncToggles();
  showBest();
  try { window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { syncToggles(); repaint(); }); } catch (e) { /* old Safari */ }
  if ("ResizeObserver" in window) new ResizeObserver(() => { if (!pen) fitCanvas(); }).observe(el.stage);
  else window.addEventListener("resize", () => { if (!pen) fitCanvas(); });
  track("captcha_page_view");
})();
