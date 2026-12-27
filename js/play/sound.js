// The Impossible CAPTCHA — every sound is synthesised here with Web Audio, there are no audio files to load.
(function () {
  "use strict";
  let ctx = null, out = null, hum = null, enabled = true;

  // must be called from a tap or click: browsers keep audio locked until then
  function unlock() {
    if (!enabled) return;
    try {
      if (!ctx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        ctx = new Ctx();
        out = ctx.createGain();
        out.gain.value = 0.5;
        const limit = ctx.createDynamicsCompressor();
        out.connect(limit);
        limit.connect(ctx.destination);
      }
      if (ctx.state !== "running") ctx.resume().catch(() => {});
    } catch (e) { ctx = null; }
  }

  const ready = () => enabled && ctx && ctx.state !== "closed";

  function tone(freq, at, len, opt) {
    const o = opt || {}, t = ctx.currentTime + at;
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = o.type || "sine";
    osc.frequency.setValueAtTime(freq, t);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + len);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(o.gain || 0.2, t + (o.attack || 0.008));
    gain.gain.exponentialRampToValueAtTime(0.0001, t + len);
    osc.connect(gain);
    gain.connect(out);
    osc.start(t);
    osc.stop(t + len + 0.05);
  }

  function noise(at, len, cutoff, level) {
    const n = Math.floor(ctx.sampleRate * len), buf = ctx.createBuffer(1, n, ctx.sampleRate), data = buf.getChannelData(0);
    for (let i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
    src.buffer = buf;
    filter.type = "lowpass";
    filter.frequency.value = cutoff;
    gain.gain.value = level;
    src.connect(filter); filter.connect(gain); gain.connect(out);
    src.start(ctx.currentTime + at);
  }

  const FX = {
    check() { tone(520, 0, 0.09, { type: "triangle", gain: 0.25 }); tone(880, 0.07, 0.16, { type: "triangle", gain: 0.22 }); noise(0, 0.03, 4000, 0.25); },
    tick() { tone(660, 0, 0.05, { type: "triangle", gain: 0.12 }); },
    // the worse the circle, the sadder the two notes
    reject(score) { const f = 170 + score * 1.8; tone(f, 0, 0.16, { type: "triangle", gain: 0.26 }); tone(f * 0.94, 0.15, 0.4, { type: "triangle", gain: 0.26, to: f * 0.6 }); },
    perfect() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.07, 0.55, { gain: 0.16 })); },
    alarm() {
      noise(0, 0.35, 900, 0.7);
      for (let i = 0; i < 3; i++) { tone(196, i * 0.24, 0.17, { type: "sawtooth", gain: 0.24 }); tone(139, i * 0.24, 0.17, { type: "square", gain: 0.14 }); }
      tone(110, 0.72, 0.9, { type: "sawtooth", gain: 0.24, to: 41 });
    },
    freeze() { noise(0, 0.12, 1800, 0.6); tone(300, 0, 0.35, { type: "sine", gain: 0.3, to: 55 }); },
    verified() {
      [[392, 0], [523, 0.1], [659, 0.2], [784, 0.3], [1047, 0.42], [1568, 0.54]].forEach((n) => { tone(n[0], n[1], 0.8, { gain: 0.17 }); tone(n[0] / 2, n[1], 0.5, { type: "triangle", gain: 0.08 }); });
      noise(0.42, 0.5, 7000, 0.1);
    },
    award() { tone(988, 0, 0.1, { type: "square", gain: 0.06 }); tone(1319, 0.09, 0.35, { type: "square", gain: 0.06 }); }
  };

  function play(name, arg) {
    if (!ready()) return;
    try { FX[name](arg); } catch (e) { /* sound must never break the game */ }
  }

  // a quiet tone under the finger while drawing: it climbs with the accuracy and wobbles when the circle does
  function humStart() {
    if (!ready() || hum) return;
    try {
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = 220;
      gain.gain.value = 0.0001;
      osc.connect(gain); gain.connect(out); osc.start();
      hum = { osc, gain };
    } catch (e) { hum = null; }
  }
  function humSet(score, speed) {
    if (!hum) return;
    hum.osc.frequency.setTargetAtTime(130 + score * score * 0.032, ctx.currentTime, 0.05);
    hum.gain.gain.setTargetAtTime(0.012 + Math.min(0.05, speed * 0.018), ctx.currentTime, 0.06);
  }
  function humStop() {
    if (!hum) return;
    const h = hum;
    hum = null;
    try { h.gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.04); h.osc.stop(ctx.currentTime + 0.3); } catch (e) { /* already stopped */ }
  }

  (window.FS_PLAY = window.FS_PLAY || {}).sound = {
    unlock, play, humStart, humSet, humStop,
    set(on) { enabled = on; if (!on) humStop(); }
  };
})();
