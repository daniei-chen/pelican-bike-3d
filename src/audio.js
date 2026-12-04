// audio.js — 纯 WebAudio 合成的音效：车铃、海浪、风声、棘轮、跳跃、吞咽。无外部音频资源。
export function createAudio() {
  let ctx = null;
  let master = null;
  let enabled = true;
  let started = false;
  let noiseBuf = null;
  let ocean = null;
  let wind = null;
  let windF = null;

  function start() {
    if (started) {
      if (ctx && ctx.state === 'suspended') ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      ctx = new AC();
    } catch (e) {
      ctx = null;
      return;
    }
    started = true;
    master = ctx.createGain();
    master.gain.value = enabled ? 0.9 : 0;
    master.connect(ctx.destination);
    const len = Math.floor(ctx.sampleRate * 3);
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    let b = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b = (b + 0.02 * w) / 1.02;
      d[i] = w * 0.3 + b * 3.0;
    }
    const mk = (rate, type, freq, q) => {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      src.loop = true;
      src.playbackRate.value = rate;
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = 0;
      src.connect(f);
      f.connect(g);
      g.connect(master);
      src.start();
      return { g, f };
    };
    ocean = mk(1.0, 'lowpass', 480, 0.3).g;
    const w = mk(0.83, 'bandpass', 650, 0.5);
    wind = w.g;
    windF = w.f;
  }

  function tone(type, f0, f1, dur, gain, when = 0) {
    if (!ctx) return;
    const t0 = ctx.currentTime + when;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t0);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g);
    g.connect(master);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }

  function bell() {
    if (!ctx) return;
    for (const when of [0, 0.19]) {
      tone('sine', 2093, 2093, 1.1, 0.16, when);
      tone('sine', 2093 * 2.76, 2093 * 2.76, 0.6, 0.06, when);
      tone('sine', 2093 * 5.4, 2093 * 5.4, 0.25, 0.025, when);
      tone('triangle', 1046, 1046, 0.5, 0.04, when);
    }
  }

  function tick() {
    if (!ctx) return;
    const t0 = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 2600;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.05, t0 + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.03);
    src.connect(f);
    f.connect(g);
    g.connect(master);
    src.start(t0, Math.random() * 2);
    src.stop(t0 + 0.05);
  }

  return {
    start,
    bell,
    tick,
    hop() {
      tone('sine', 240, 560, 0.2, 0.09);
    },
    land() {
      tone('sine', 110, 55, 0.14, 0.2);
    },
    gulp() {
      tone('sine', 300, 120, 0.24, 0.14);
    },
    pop() {
      tone('sine', 620, 980, 0.07, 0.08);
    },
    setEnabled(v) {
      enabled = v;
      if (master) master.gain.setTargetAtTime(v ? 0.9 : 0, ctx.currentTime, 0.05);
    },
    get enabled() {
      return enabled;
    },
    get state() {
      return ctx ? ctx.state : 'none';
    },
    update(time, speed) {
      if (!ctx) return;
      const wave = 0.5 + 0.5 * Math.sin(time * 0.55) * Math.sin(time * 0.21 + 1.3);
      ocean.gain.setTargetAtTime(0.035 + 0.05 * wave, ctx.currentTime, 0.2);
      const k = Math.min(1, Math.max(0, (speed - 1.5) / 9));
      wind.gain.setTargetAtTime(0.012 + 0.085 * k * k, ctx.currentTime, 0.2);
      windF.frequency.setTargetAtTime(520 + 520 * k, ctx.currentTime, 0.3);
    },
  };
}
