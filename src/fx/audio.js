// All sound is synthesized with Web Audio: no files.
// play(name, { at: Vector3, vol }) — `at` attenuates by distance from the listener.

export function createAudio() {
  let ctx = null, master, sfx, amb, music, verb, verbSend, noiseBuf, brownBuf;
  let listener = { x: 0, y: 20, z: 10 };
  let windNodes = null, droneNodes = null, crowdNodes = null, groanTimer = null;
  let muted = false;

  function init() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.25;
    master = ctx.createGain(); master.gain.value = 0.9;
    master.connect(comp).connect(ctx.destination);
    sfx = ctx.createGain(); sfx.gain.value = 0.85; sfx.connect(master);
    amb = ctx.createGain(); amb.gain.value = 0.7; amb.connect(master);
    music = ctx.createGain(); music.gain.value = 0.6; music.connect(master);
    // generated hall impulse
    verb = ctx.createConvolver();
    const len = ctx.sampleRate * 2.8;
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    verb.buffer = ir;
    verbSend = ctx.createGain(); verbSend.gain.value = 0.32;
    verbSend.connect(verb).connect(master);
    // white and brown noise buffers
    const n = ctx.sampleRate * 3;
    noiseBuf = ctx.createBuffer(1, n, ctx.sampleRate);
    brownBuf = ctx.createBuffer(1, n, ctx.sampleRate);
    const w = noiseBuf.getChannelData(0), b = brownBuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < n; i++) {
      w[i] = Math.random() * 2 - 1;
      last = (last + 0.02 * w[i]) / 1.02;
      b[i] = last * 3.5;
    }
    return true;
  }

  const now = () => ctx.currentTime;

  function noise(brown = false, loop = false) {
    const s = ctx.createBufferSource();
    s.buffer = brown ? brownBuf : noiseBuf;
    s.loop = loop;
    if (!loop) s.loopStart = 0;
    return s;
  }
  function filt(type, freq, q = 0.7) {
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    return f;
  }
  function env(g, t, a, peak, d) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }
  // an output chain with distance attenuation and a little reverb
  function out(vol, at, wet = 0.4) {
    let k = 1;
    if (at) {
      const d = Math.hypot(at.x - listener.x, (at.y || 0) - listener.y, at.z - listener.z);
      k = 1 / (1 + Math.max(0, d - 8) * 0.06);
    }
    const g = ctx.createGain();
    g.gain.value = vol * k;
    g.connect(sfx);
    const s = ctx.createGain();
    s.gain.value = wet;
    g.connect(s).connect(verbSend);
    return g;
  }

  const S = {
    whip(o) {
      const t = now();
      const src = noise();
      const bp = filt('bandpass', 4000, 1.2);
      bp.frequency.setValueAtTime(5200, t);
      bp.frequency.exponentialRampToValueAtTime(700, t + 0.16);
      const g = ctx.createGain(); env(g, t, 0.006, 0.9, 0.18);
      src.connect(bp).connect(g).connect(out(o.vol ?? 0.6, o.at, 0.25));
      src.start(t, Math.random() * 2); src.stop(t + 0.3);
      // the slap on impact
      const s2 = noise(true);
      const lp = filt('lowpass', 900);
      const g2 = ctx.createGain(); env(g2, t + 0.1, 0.004, 0.8, 0.12);
      s2.connect(lp).connect(g2).connect(out(o.vol ?? 0.6, o.at, 0.2));
      s2.start(t + 0.1, Math.random()); s2.stop(t + 0.35);
    },
    thump(o) {
      const t = now();
      const osc = ctx.createOscillator();
      osc.frequency.setValueAtTime(110, t);
      osc.frequency.exponentialRampToValueAtTime(38, t + 0.22);
      const g = ctx.createGain(); env(g, t, 0.005, 1.0, 0.28);
      osc.connect(g).connect(out(o.vol ?? 0.7, o.at, 0.3));
      osc.start(t); osc.stop(t + 0.4);
      const n = noise(true); const lp = filt('lowpass', 500);
      const g2 = ctx.createGain(); env(g2, t, 0.003, 0.6, 0.15);
      n.connect(lp).connect(g2).connect(out(o.vol ?? 0.7, o.at, 0.3));
      n.start(t, Math.random()); n.stop(t + 0.3);
    },
    // a front door slammed hard: the body of the door, the crack of the latch, the frame rattling
    slam(o) {
      const t = now(), v = o.vol ?? 1;
      const osc = ctx.createOscillator();
      osc.frequency.setValueAtTime(95, t); osc.frequency.exponentialRampToValueAtTime(42, t + 0.18);
      const g = ctx.createGain(); env(g, t, 0.003, 1.0, 0.32);
      osc.connect(g).connect(out(v, o.at, 0.55));
      osc.start(t); osc.stop(t + 0.45);
      const n = noise(true); const bp = filt('bandpass', 380, 0.9);
      const g2 = ctx.createGain(); env(g2, t, 0.002, 1.0, 0.22);
      n.connect(bp).connect(g2).connect(out(v, o.at, 0.55));
      n.start(t, Math.random()); n.stop(t + 0.35);
      const cr = noise(); const hp = filt('bandpass', 2600, 2);
      const g3 = ctx.createGain(); env(g3, t + 0.004, 0.001, 0.55, 0.05);
      cr.connect(hp).connect(g3).connect(out(v, o.at, 0.3));
      cr.start(t, Math.random()); cr.stop(t + 0.1);
      for (let i = 0; i < 4; i++) {
        const tt = t + 0.07 + i * 0.045 + Math.random() * 0.02;
        const r = noise(); const f = filt('bandpass', 1400 + Math.random() * 900, 5);
        const gr = ctx.createGain(); env(gr, tt, 0.001, 0.22 / (i + 1), 0.04);
        r.connect(f).connect(gr).connect(out(v, o.at, 0.35));
        r.start(tt, Math.random()); r.stop(tt + 0.08);
      }
    },
    // a deadbolt thrown, then the chain
    bolt(o) {
      const t = now(), v = o.vol ?? 0.6;
      for (const [dt, f, k] of [[0, 2300, 1], [0.09, 1500, 0.8], [0.42, 3100, 0.45], [0.5, 2800, 0.35]]) {
        const n = noise(); const bp = filt('bandpass', f, 6);
        const g = ctx.createGain(); env(g, t + dt, 0.001, 0.5 * k, 0.035);
        n.connect(bp).connect(g).connect(out(v, o.at, 0.25));
        n.start(t + dt, Math.random()); n.stop(t + dt + 0.07);
      }
    },
    // a heartbeat: lub-dub, felt more than heard
    heart(o) {
      const t = now(), v = o.vol ?? 0.6;
      for (const [dt, k] of [[0, 1], [0.16, 0.7]]) {
        const osc = ctx.createOscillator();
        osc.frequency.setValueAtTime(62, t + dt); osc.frequency.exponentialRampToValueAtTime(34, t + dt + 0.12);
        const g = ctx.createGain(); env(g, t + dt, 0.008, k * v, 0.16);
        osc.connect(g).connect(music);
        osc.start(t + dt); osc.stop(t + dt + 0.25);
      }
    },
    // a sharp intake of breath
    gasp(o) {
      const t = now();
      const n = noise(); const bp = filt('bandpass', 1300, 1.6);
      bp.frequency.setValueAtTime(900, t); bp.frequency.exponentialRampToValueAtTime(2100, t + 0.28);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.5 * (o.vol ?? 0.6), t + 0.09);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
      n.connect(bp).connect(g).connect(out(1, o.at, 0.15));
      n.start(t, Math.random()); n.stop(t + 0.4);
    },
    boom(o) {
      const t = now();
      const n = noise(true); const lp = filt('lowpass', 700);
      lp.frequency.setValueAtTime(1400, t); lp.frequency.exponentialRampToValueAtTime(160, t + 0.6);
      const g = ctx.createGain(); env(g, t, 0.004, 1.2, 0.7);
      n.connect(lp).connect(g).connect(out(o.vol ?? 0.7, o.at, 0.5));
      n.start(t, Math.random()); n.stop(t + 1);
      const osc = ctx.createOscillator();
      osc.frequency.setValueAtTime(70, t); osc.frequency.exponentialRampToValueAtTime(30, t + 0.5);
      const g2 = ctx.createGain(); env(g2, t, 0.004, 0.9, 0.5);
      osc.connect(g2).connect(out(o.vol ?? 0.7, o.at, 0.4));
      osc.start(t); osc.stop(t + 0.7);
    },
    hiss(o) {
      const t = now();
      const n = noise(); const hp = filt('highpass', 1800); const bp = filt('peaking', 5000, 1);
      bp.gain.value = 6;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.5, t + 0.05);
      g.gain.exponentialRampToValueAtTime(0.25, t + 0.4);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
      n.connect(hp).connect(bp).connect(g).connect(out(o.vol ?? 0.5, o.at, 0.35));
      n.start(t, Math.random()); n.stop(t + 1);
    },
    roots(o) {
      const t = now();
      const n = noise(true); const bp = filt('bandpass', 260, 0.8);
      const g = ctx.createGain(); env(g, t, 0.05, 1.0, 0.7);
      n.connect(bp).connect(g).connect(out(o.vol ?? 0.6, o.at, 0.3));
      n.start(t, Math.random()); n.stop(t + 1);
      for (let i = 0; i < 6; i++) {
        const c = noise(); const f = filt('bandpass', 1800 + Math.random() * 1500, 3);
        const gc = ctx.createGain(); const tt = t + 0.05 + Math.random() * 0.4;
        env(gc, tt, 0.002, 0.35, 0.05);
        c.connect(f).connect(gc).connect(out(o.vol ?? 0.6, o.at, 0.2));
        c.start(tt, Math.random()); c.stop(tt + 0.1);
      }
    },
    knock(o) {
      const t = now();
      for (let i = 0; i < 2; i++) {
        const tt = t + i * 0.13 + Math.random() * 0.03;
        const osc = ctx.createOscillator();
        osc.frequency.setValueAtTime(150, tt); osc.frequency.exponentialRampToValueAtTime(70, tt + 0.1);
        const g = ctx.createGain(); env(g, tt, 0.002, 0.9, 0.16);
        osc.connect(g).connect(out(o.vol ?? 0.6, o.at, 0.45));
        osc.start(tt); osc.stop(tt + 0.25);
        const n = noise(true); const bp = filt('bandpass', 600, 1.4);
        const g2 = ctx.createGain(); env(g2, tt, 0.002, 0.9, 0.09);
        n.connect(bp).connect(g2).connect(out(o.vol ?? 0.6, o.at, 0.45));
        n.start(tt, Math.random()); n.stop(tt + 0.2);
      }
    },
    crash(o) {
      const t = now();
      S.boom({ ...o, vol: (o.vol ?? 1) * 0.9 });
      for (let i = 0; i < 14; i++) {
        const tt = t + Math.random() * 0.6;
        const n = noise(); const bp = filt('bandpass', 700 + Math.random() * 2500, 4);
        const g = ctx.createGain(); env(g, tt, 0.002, 0.4, 0.08 + Math.random() * 0.1);
        n.connect(bp).connect(g).connect(out(o.vol ?? 1, o.at, 0.5));
        n.start(tt, Math.random() * 2); n.stop(tt + 0.25);
      }
    },
    splat(o) {
      const t = now();
      const n = noise(true); const lp = filt('lowpass', 1200, 4);
      lp.frequency.setValueAtTime(2400, t); lp.frequency.exponentialRampToValueAtTime(200, t + 0.5);
      const g = ctx.createGain(); env(g, t, 0.006, 1.2, 0.6);
      n.connect(lp).connect(g).connect(out(o.vol ?? 0.9, o.at, 0.5));
      n.start(t, Math.random()); n.stop(t + 0.8);
      S.thump({ ...o, vol: (o.vol ?? 0.9) * 0.9 });
    },
    groan(o) {
      const t = now();
      const dur = 1.1 + Math.random() * 1.3;
      const f0 = (o.pitch ?? 1) * (68 + Math.random() * 40);
      const osc = ctx.createOscillator(); osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f0 * 1.15, t);
      osc.frequency.linearRampToValueAtTime(f0 * (0.8 + Math.random() * 0.2), t + dur);
      const vib = ctx.createOscillator(); vib.frequency.value = 5 + Math.random() * 4;
      const vg = ctx.createGain(); vg.gain.value = f0 * 0.04;
      vib.connect(vg).connect(osc.frequency);
      // vowel-ish formants
      const mix = ctx.createGain(); mix.gain.value = 1;
      const formants = [[520 + Math.random() * 200, 6], [900 + Math.random() * 300, 8], [2300, 10]];
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.5, t + 0.25);
      g.gain.setValueAtTime(0.45, t + dur * 0.7);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      for (const [f, q] of formants) {
        const bp = filt('bandpass', f, q);
        bp.frequency.linearRampToValueAtTime(f * 0.8, t + dur);
        osc.connect(bp).connect(mix);
      }
      const rasp = noise(); const rf = filt('bandpass', 1400, 1.5); const rg = ctx.createGain(); rg.gain.value = 0.25;
      rasp.connect(rf).connect(rg).connect(mix);
      mix.connect(g).connect(out(o.vol ?? 0.45, o.at, o.wet ?? 0.6));
      osc.start(t); osc.stop(t + dur + 0.1);
      vib.start(t); vib.stop(t + dur + 0.1);
      rasp.start(t, Math.random()); rasp.stop(t + dur + 0.1);
    },
    step(o) {
      const t = now();
      const n = noise(true); const lp = filt('lowpass', 420 + Math.random() * 200);
      const g = ctx.createGain(); env(g, t, 0.01, 0.4, 0.12 + Math.random() * 0.1);
      n.connect(lp).connect(g).connect(out(o.vol ?? 0.3, o.at, 0.25));
      n.start(t, Math.random() * 2); n.stop(t + 0.3);
    },
    dig(o) {
      const t = now();
      for (let i = 0; i < 3; i++) {
        const tt = t + i * 0.09;
        const n = noise(true); const bp = filt('bandpass', 500 + i * 200, 1);
        const g = ctx.createGain(); env(g, tt, 0.004, 0.7, 0.12);
        n.connect(bp).connect(g).connect(out(o.vol ?? 0.5, o.at, 0.15));
        n.start(tt, Math.random()); n.stop(tt + 0.2);
      }
      const r = noise(); const hp = filt('bandpass', 3500, 0.8);
      const g = ctx.createGain(); env(g, t + 0.2, 0.05, 0.12, 0.35);
      r.connect(hp).connect(g).connect(out(o.vol ?? 0.5, o.at, 0.2));
      r.start(t + 0.2, Math.random()); r.stop(t + 0.7);
    },
    rustle(o) {
      const t = now();
      const n = noise(); const bp = filt('bandpass', 3000, 0.6);
      const g = ctx.createGain(); env(g, t, 0.04, 0.3, 0.3);
      n.connect(bp).connect(g).connect(out(o.vol ?? 0.3, o.at, 0.2));
      n.start(t, Math.random()); n.stop(t + 0.5);
    },
    clank(o) {
      const t = now();
      for (const [f, a] of [[880 + Math.random() * 200, 0.3], [1490 + Math.random() * 300, 0.18], [2630, 0.08]]) {
        const osc = ctx.createOscillator(); osc.frequency.value = f;
        const g = ctx.createGain(); env(g, t, 0.002, a, 0.22);
        osc.connect(g).connect(out(o.vol ?? 0.4, o.at, 0.3));
        osc.start(t); osc.stop(t + 0.3);
      }
      const n = noise(); const bp = filt('bandpass', 3000, 2);
      const g = ctx.createGain(); env(g, t, 0.001, 0.3, 0.04);
      n.connect(bp).connect(g).connect(out(o.vol ?? 0.4, o.at, 0.2));
      n.start(t, Math.random()); n.stop(t + 0.08);
    },
    click(o) {
      const t = now();
      const osc = ctx.createOscillator(); osc.type = 'triangle';
      osc.frequency.setValueAtTime(o.freq ?? 1500, t);
      osc.frequency.exponentialRampToValueAtTime((o.freq ?? 1500) * 0.6, t + 0.05);
      const g = ctx.createGain(); env(g, t, 0.002, 0.18, 0.06);
      osc.connect(g).connect(out(o.vol ?? 0.5, null, 0.05));
      osc.start(t); osc.stop(t + 0.1);
    },
    deny(o) {
      const t = now();
      for (let i = 0; i < 2; i++) {
        const osc = ctx.createOscillator(); osc.type = 'square';
        osc.frequency.value = 140;
        const lp = filt('lowpass', 700);
        const g = ctx.createGain(); env(g, t + i * 0.11, 0.004, 0.12, 0.07);
        osc.connect(lp).connect(g).connect(out(o.vol ?? 0.5, null, 0.05));
        osc.start(t + i * 0.11); osc.stop(t + i * 0.11 + 0.1);
      }
    },
    // wave start: a low swell
    sting(o) {
      const t = now();
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.5 * (o.vol ?? 1), t + 1.2);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 4.5);
      const lp = filt('lowpass', 200, 2);
      lp.frequency.setValueAtTime(150, t); lp.frequency.exponentialRampToValueAtTime(1400, t + 1.3); lp.frequency.exponentialRampToValueAtTime(200, t + 4.5);
      for (const f of [41.2, 82.4, 123.5, 61.7]) {
        const osc = ctx.createOscillator(); osc.type = 'sawtooth';
        osc.frequency.value = f; osc.detune.value = (Math.random() - 0.5) * 14;
        osc.connect(lp);
        osc.start(t); osc.stop(t + 4.6);
      }
      lp.connect(g); g.connect(music);
      const s = ctx.createGain(); s.gain.value = 0.6; g.connect(s).connect(verbSend);
    },
    // a single low hit for cuts in the intro
    hit(o) {
      const t = now();
      const osc = ctx.createOscillator();
      osc.frequency.setValueAtTime(55, t); osc.frequency.exponentialRampToValueAtTime(28, t + 1.8);
      const g = ctx.createGain(); env(g, t, 0.01, 0.9 * (o.vol ?? 1), 2.2);
      osc.connect(g).connect(music);
      const s = ctx.createGain(); s.gain.value = 0.8; g.connect(s).connect(verbSend);
      osc.start(t); osc.stop(t + 2.5);
      const n = noise(true); const lp = filt('lowpass', 300);
      const g2 = ctx.createGain(); env(g2, t, 0.005, 0.7 * (o.vol ?? 1), 1.2);
      n.connect(lp).connect(g2).connect(music);
      n.start(t, Math.random()); n.stop(t + 1.5);
    },
    win(o) {
      const t = now();
      const notes = [146.8, 220, 293.7, 349.2];
      notes.forEach((f, i) => {
        const osc = ctx.createOscillator(); osc.type = 'triangle'; osc.frequency.value = f;
        const g = ctx.createGain(); env(g, t + i * 0.18, 0.3, 0.22 * (o.vol ?? 1), 3.2);
        osc.connect(g).connect(music);
        const s = ctx.createGain(); s.gain.value = 0.7; g.connect(s).connect(verbSend);
        osc.start(t + i * 0.18); osc.stop(t + i * 0.18 + 3.6);
      });
    },
  };

  function ambience(on) {
    if (!ctx) return;
    if (on && !windNodes) {
      const src = noise(true, true);
      const bp = filt('bandpass', 380, 0.5);
      const g = ctx.createGain(); g.gain.value = 0.0001;
      g.gain.exponentialRampToValueAtTime(0.5, now() + 3);
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.08;
      const lg = ctx.createGain(); lg.gain.value = 180;
      lfo.connect(lg).connect(bp.frequency);
      const lfo2 = ctx.createOscillator(); lfo2.frequency.value = 0.13;
      const lg2 = ctx.createGain(); lg2.gain.value = 0.18;
      lfo2.connect(lg2).connect(g.gain);
      src.connect(bp).connect(g).connect(amb);
      // airy top layer
      const src2 = noise(false, true); const hp = filt('bandpass', 2600, 0.4);
      const g2 = ctx.createGain(); g2.gain.value = 0.03;
      src2.connect(hp).connect(g2).connect(amb);
      src.start(); src2.start(); lfo.start(); lfo2.start();
      windNodes = { src, src2, lfo, lfo2, g };
      const distant = () => {
        S.groan({ vol: 0.12 + Math.random() * 0.12, at: null, wet: 1.4, pitch: 0.8 + Math.random() * 0.4 });
        groanTimer = setTimeout(distant, 4000 + Math.random() * 9000);
      };
      groanTimer = setTimeout(distant, 2500);
    } else if (!on && windNodes) {
      const w = windNodes; windNodes = null;
      w.g.gain.cancelScheduledValues(now());
      w.g.gain.setTargetAtTime(0.0001, now(), 0.6);
      setTimeout(() => { for (const k of ['src', 'src2', 'lfo', 'lfo2']) try { w[k].stop(); } catch {} }, 3000);
      clearTimeout(groanTimer);
    }
  }

  function drone(on) {
    if (!ctx) return;
    if (on && !droneNodes) {
      const g = ctx.createGain(); g.gain.value = 0.0001;
      g.gain.exponentialRampToValueAtTime(0.55, now() + 4);
      const lp = filt('lowpass', 320, 1.5);
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.05;
      const lg = ctx.createGain(); lg.gain.value = 140;
      lfo.connect(lg).connect(lp.frequency);
      const oscs = [36.7, 55, 73.4, 55.4].map((f, i) => {
        const o = ctx.createOscillator(); o.type = i === 3 ? 'sine' : 'sawtooth'; o.frequency.value = f; o.detune.value = (i - 1.5) * 6;
        o.connect(lp); o.start(); return o;
      });
      lp.connect(g).connect(music);
      const s = ctx.createGain(); s.gain.value = 0.5; g.connect(s).connect(verbSend);
      lfo.start();
      droneNodes = { g, oscs, lfo };
    } else if (!on && droneNodes) {
      const d = droneNodes; droneNodes = null;
      d.g.gain.cancelScheduledValues(now());
      d.g.gain.setTargetAtTime(0.0001, now(), 1.2);
      setTimeout(() => { d.oscs.forEach(o => o.stop()); d.lfo.stop(); }, 6000);
    }
  }

  // shuffling crowd bed, level 0..1
  function crowd(level) {
    if (!ctx) return;
    if (!crowdNodes) {
      const src = noise(true, true); const bp = filt('bandpass', 520, 0.9);
      const am = ctx.createGain(); am.gain.value = 0.5;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 1.7;
      const lg = ctx.createGain(); lg.gain.value = 0.5;
      lfo.connect(lg).connect(am.gain);
      const g = ctx.createGain(); g.gain.value = 0.0001;
      src.connect(bp).connect(am).connect(g).connect(amb);
      src.start(); lfo.start();
      crowdNodes = { g };
    }
    crowdNodes.g.gain.setTargetAtTime(Math.max(0.0001, level * 0.35), now(), 0.8);
  }

  return {
    resume() { if (init() && ctx.state === 'suspended') ctx.resume(); },
    play(name, o = {}) {
      if (!ctx || muted || ctx.state !== 'running' || !S[name]) return;
      try { S[name](o); } catch (e) { console.warn('audio', name, e); }
    },
    ambience, drone, crowd,
    setListener(p) { listener = { x: p.x, y: p.y, z: p.z }; },
    setMuted(m) { muted = m; if (master) master.gain.setTargetAtTime(m ? 0 : 0.9, now(), 0.1); },
    get muted() { return muted; },
  };
}
