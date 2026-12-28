import { EMOTIONS, chooseVoice, phrases, timbre } from './voice.js';
// Everything you hear is synthesised here. Voices use speechSynthesis with a beep fallback.
export function createAudio() {
  let ctx = null;
  let master, sfx, amb, engine, noiseBuf;
  const opts = { muted: false, ambience: true, voice: true };
  let next = { tick: 0, bell: 6, call: 0, bird: 3, drop: 0 };

  function noise(loop = true) {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    s.loop = loop;
    return s;
  }
  function chain(...nodes) {
    for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]);
  }
  function gain(v) {
    const g = ctx.createGain();
    g.gain.value = v;
    return g;
  }
  function filter(type, freq, q = 1) {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
  }

  function start() {
    if (ctx) {
      ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = gain(opts.muted ? 0 : 0.8);
    const comp = ctx.createDynamicsCompressor();
    chain(master, comp, ctx.destination);
    sfx = gain(1);
    amb = gain(opts.ambience ? 1 : 0);
    sfx.connect(master);
    amb.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    // engine: two low oscillators, chopped by a "putt" LFO for the single-cylinder thump
    const o1 = ctx.createOscillator();
    o1.type = 'sawtooth';
    const o2 = ctx.createOscillator();
    o2.type = 'square';
    const mix = gain(0.5);
    const lp = filter('lowpass', 500, 3);
    const chop = gain(0.6);
    const lfo = ctx.createOscillator();
    lfo.type = 'square';
    const depth = gain(0.4);
    const out = gain(0);
    o1.connect(mix);
    o2.connect(mix);
    chain(mix, lp, chop, out, sfx);
    chain(lfo, depth);
    depth.connect(chop.gain);
    const rattle = noise();
    const rg = gain(0.04);
    chain(rattle, filter('bandpass', 1400, 1), rg, chop);
    o1.start();
    o2.start();
    lfo.start();
    rattle.start();
    engine = { o1, o2, lfo, lp, out, rg };

    const bed = (type, freq, q) => {
      const n = noise();
      const f = filter(type, freq, q);
      const g = gain(0);
      chain(n, f, g, amb);
      n.start(0, Math.random());
      return { g, f };
    };
    engine.rain = bed('highpass', 1800, 0.5);
    engine.wind = bed('lowpass', 320, 1);
    engine.market = bed('bandpass', 520, 0.9);
    engine.skid = bed('bandpass', 2300, 9);
  }

  /** A simple enveloped tone. */
  function tone(freq, dur, { type = 'sine', vol = 0.2, at = 0, to = null, bus = sfx, attack = 0.008, lp = 0 } = {}) {
    if (!ctx) return;
    const t = ctx.currentTime + at;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = gain(0);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    if (lp) chain(o, filter('lowpass', lp), g, bus);
    else chain(o, g, bus);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  function burst(dur, freq, vol, type = 'lowpass') {
    if (!ctx) return;
    const n = noise(false);
    const g = gain(vol);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    chain(n, filter(type, freq), g, sfx);
    n.start(ctx.currentTime, Math.random());
    n.stop(ctx.currentTime + dur);
  }

  const beep = (freq, at, dur, vol = 0.11, type = 'square') => tone(freq, dur, { type, vol, at, lp: 2600 });
  const HORNS = {
    classic: () => [0, 0.2].forEach((at) => (beep(415, at, 0.16, 0.12), beep(523, at, 0.16, 0.09))),
    peepaa: () => [0, 1, 2, 3].forEach((k) => beep(k % 2 ? 440 : 660, k * 0.17, 0.16)),
    bhonpu: () => [0, 0.34].forEach((at) => tone(230, 0.28, { type: 'sawtooth', vol: 0.22, at, to: 150, attack: 0.03, lp: 1100 })),
    baraat: () => [523, 523, 659, 784, 659, 784, 1047].forEach((f, k) => beep(f, k * 0.12, k === 6 ? 0.35 : 0.11, 0.09)),
  };
  const horn = (kind = 'classic') => (HORNS[kind] || HORNS.classic)();

  /* radio: three original loops, scheduled a step at a time */
  const STATIONS = [
    { name: 'Dholak FM', step: 0.16, wave: 'triangle', lead: [392, 0, 440, 392, 0, 330, 294, 0, 330, 392, 0, 440, 523, 0, 440, 392], bass: [98, 0, 0, 98, 0, 147, 0, 0] },
    { name: 'Talaab Evenings', step: 0.34, wave: 'sine', lead: [294, 370, 440, 0, 494, 440, 370, 0, 330, 370, 294, 0, 247, 294, 330, 0], bass: [73, 0, 110, 0, 98, 0, 110, 0] },
    { name: 'Nayi Sadak Beats', step: 0.13, wave: 'square', lead: [523, 0, 0, 622, 0, 523, 0, 0, 466, 0, 0, 392, 0, 466, 523, 0], bass: [65, 0, 65, 0, 78, 0, 58, 0] },
  ];
  let station = -1;
  let beat = 0;
  let beatAt = 0;
  function radio() {
    if (station < 0) return;
    const s = STATIONS[station];
    if (beatAt < ctx.currentTime) beatAt = ctx.currentTime;
    while (beatAt < ctx.currentTime + 0.2) {
      const at = beatAt - ctx.currentTime;
      const note = s.lead[beat % s.lead.length];
      const low = s.bass[beat % s.bass.length];
      if (note) tone(note, s.step * 1.8, { type: s.wave, vol: s.wave === 'square' ? 0.025 : 0.06, at, lp: 2200 });
      if (low) tone(low, s.step * 1.5, { type: 'triangle', vol: 0.12, at });
      if (beat % 2 === 0) tone(beat % 8 === 0 ? 120 : 180, 0.09, { vol: 0.09, at, to: 70 });
      beat++;
      beatAt += s.step;
    }
  }
  /** Move to the next station (or off). Returns its name. */
  function nextStation() {
    station = station >= STATIONS.length - 1 ? -1 : station + 1;
    beat = 0;
    return station < 0 ? 'Radio off' : STATIONS[station].name;
  }
  const otherHorn = (vol, deep) => tone(deep ? 220 : 360 + Math.random() * 260, deep ? 0.5 : 0.22, { type: 'square', vol: 0.07 * vol, lp: 1800 });
  const tick = (hi) => tone(hi ? 1500 : 1100, 0.035, { type: 'square', vol: 0.07 });
  const thud = (power = 1) => {
    burst(0.22, 280, 0.55 * power);
    tone(90, 0.18, { vol: 0.3 * power, to: 45 });
  };
  const crash = () => {
    thud(1);
    burst(0.3, 3000, 0.25, 'highpass');
  };
  const moo = (vol = 1) => {
    tone(150, 0.9, { type: 'sawtooth', vol: 0.16 * vol, to: 105, attack: 0.18, lp: 650 });
    tone(152, 0.9, { type: 'sawtooth', vol: 0.1 * vol, to: 108, attack: 0.18, lp: 900 });
  };
  const coin = () => [1320, 1760, 2093].forEach((f, i) => tone(f, 0.18, { type: 'triangle', vol: 0.18, at: i * 0.08 }));
  const chime = () => [660, 880].forEach((f, i) => tone(f, 0.3, { vol: 0.15, at: i * 0.12 }));
  const wiper = () => burst(0.12, 700, 0.08, 'bandpass');

  const clips = new Map(); // line id -> recorded or dubbed audio
  let clip = null;
  let turn = 0; // a newer line cancels the rest of an older one
  const talk = { mood: 'neutral', until: 0, name: '' };
  const speaker = () => talk.name;
  /** True while a line is still being said, so replies can wait their turn. */
  const busy = () => performance.now() < talk.until || !!window.speechSynthesis?.speaking;
  /** The feeling being voiced right now, or null. Drives body language. */
  const talking = () => (performance.now() < talk.until ? talk.mood : null);

  /** Use audio files named after line ids (see dubbing-script.md), e.g. crash1.mp3. */
  function addClips(files) {
    let n = 0;
    for (const f of files) {
      if (!/\.(mp3|wav|ogg|m4a|webm)$/i.test(f.name)) continue;
      const id = f.name.replace(/\.[^.]+$/, '').toLowerCase();
      if (clips.has(id)) URL.revokeObjectURL(clips.get(id));
      clips.set(id, URL.createObjectURL(f));
      n++;
    }
    return n;
  }
  function hush() {
    turn++;
    clip?.pause();
    clip = null;
    window.speechSynthesis?.cancel();
  }

  /** Voice line: Devanagari for a Hindi voice, romanised otherwise. */
  function speak(hindi, latin, who = 'passenger', mood = 'neutral', id = '', name = '') {
    const e = EMOTIONS[mood] || EMOTIONS.neutral;
    talk.mood = mood;
    talk.name = name;
    talk.until = performance.now() + 700 + (latin.length * 75) / e.rate;
    if (!opts.voice || opts.muted) return;
    hush();
    const mine = turn;
    if (clips.has(id)) {
      clip = new Audio(clips.get(id));
      clip.onloadedmetadata = () => (talk.until = performance.now() + clip.duration * 1000);
      clip.play().catch(() => {});
      return;
    }
    const synth = window.speechSynthesis;
    const voices = synth ? synth.getVoices() : [];
    const base = who === 'driver' ? 0.82 : who === 'lady' ? 1.22 : 1.0;
    if (synth && voices.length && window.SpeechSynthesisUtterance) {
      const v = chooseVoice(voices, who);
      const parts = phrases(v?.lang.startsWith('hi') ? hindi : latin);
      const next = (k) => {
        if (k >= parts.length || mine !== turn) return;
        const u = new SpeechSynthesisUtterance(parts[k]);
        if (v) u.voice = v;
        u.lang = v ? v.lang : 'hi-IN';
        // voices rise into a question, punch an exclamation and settle at a full stop
        const end = parts[k].slice(-1);
        const lift = end === '?' ? 1.12 : end === '!' ? 1.07 : k === parts.length - 1 ? 0.95 : 1;
        u.pitch = Math.max(0.1, Math.min(2, base * timbre(name) * e.pitch * lift * (0.97 + Math.random() * 0.06)));
        u.rate = e.rate * (0.96 + Math.random() * 0.08);
        u.volume = e.volume;
        u.onend = () => setTimeout(() => next(k + 1), e.gap);
        synth.speak(u);
      };
      next(0);
      return;
    }
    // fallback: syllable blips so lines are still audible
    const hz = 190 * base * e.pitch;
    const n = Math.min(14, Math.ceil(latin.length / 3));
    for (let k = 0; k < n; k++) tone(hz * (0.85 + Math.random() * 0.4), 0.09, { type: 'triangle', vol: 0.12 * e.volume, at: (k * 0.11) / e.rate, lp: 1500 });
  }

  function update(dt, s) {
    if (!ctx) return;
    const t = ctx.currentTime;
    const set = (param, v, tc = 0.08) => param.setTargetAtTime(v, t, tc);
    // fake 4-speed gearbox so pitch climbs and drops like a shifting auto
    const v = Math.min(Math.abs(s.speed) / 15, 1);
    const gear = Math.min(3, Math.floor(v * 4));
    const inGear = v * 4 - gear;
    const rpm = v < 0.02 ? (s.throttle ? 0.35 : 0) : 0.25 + inGear * 0.6 + gear * 0.06 + (s.throttle ? 0.1 : 0);
    const f = 34 + rpm * 70;
    set(engine.o1.frequency, f);
    set(engine.o2.frequency, f * 0.502);
    set(engine.lfo.frequency, 9 + rpm * 26);
    set(engine.lp.frequency, 260 + rpm * 900 + (s.throttle ? 350 : 0));
    set(engine.out.gain, s.engineOn ? 0.09 + rpm * 0.07 + (s.throttle ? 0.04 : 0) : 0, 0.15);
    set(engine.rg.gain, 0.02 + v * 0.1);
    set(engine.rain.g.gain, s.rain * 0.16, 0.4);
    set(engine.wind.g.gain, 0.02 + s.wind * 0.07 + v * 0.05 + Math.sin(t * 0.7) * 0.02 * s.wind, 0.4);
    const busy = s.hour > 17 && s.hour < 22 ? 1 : s.hour > 8 && s.hour <= 17 ? 0.55 : 0.08;
    set(engine.market.g.gain, s.marketNear * busy * (0.1 + Math.sin(t * 2.3) * 0.02 + Math.sin(t * 5.1) * 0.015), 0.4);
    set(engine.market.f.frequency, 500 + Math.sin(t * 1.3) * 140);
    set(engine.skid.g.gain, s.skid * 0.25, 0.03);

    radio();
    next.tick -= dt;
    if (s.indicator && next.tick <= 0) {
      next.tick = 0.38;
      next.hi = !next.hi;
      tick(next.hi);
    }
    if (!opts.ambience) return;
    // temple bells near the mandir at aarti times
    next.bell -= dt;
    if (next.bell <= 0) {
      const aarti = (s.hour > 6 && s.hour < 8.5) || (s.hour > 18 && s.hour < 20);
      next.bell = aarti ? 1.4 : 9;
      if (aarti && s.templeNear > 0.05) for (const [mul, vol] of [[1, 0.1], [2.76, 0.045], [5.4, 0.02]]) tone(523 * mul, 2.2, { vol: vol * s.templeNear, bus: amb });
    }
    // a soft, wordless distant melody from the old city at prayer hours
    next.call -= dt;
    const prayer = [5.3, 12.9, 16.5, 18.7, 20.2].some((h) => s.hour > h && s.hour < h + 0.25);
    if (prayer && next.call <= 0 && s.mosqueNear > 0.05) {
      next.call = 40;
      [294, 330, 370, 330, 392, 370, 330, 294].forEach((freq, i) =>
        tone(freq, 1.5, { type: 'triangle', vol: 0.05 * s.mosqueNear, at: i * 1.15, attack: 0.35, bus: amb, lp: 900 }),
      );
    }
    next.bird -= dt;
    if (next.bird <= 0) {
      next.bird = 1.5 + Math.random() * 6;
      if (s.hour > 5 && s.hour < 18 && s.rain < 0.3) for (let i = 0; i < 3; i++) tone(2400 + Math.random() * 1600, 0.09, { vol: 0.025, at: i * 0.11, to: 3200, bus: amb });
      else if ((s.hour > 20 || s.hour < 5) && s.rain < 0.3) for (let i = 0; i < 5; i++) tone(4300, 0.04, { vol: 0.012, at: i * 0.07, bus: amb });
    }
  }

  return {
    opts, start, update, horn, nextStation, moo, otherHorn, thud, crash, coin, chime, wiper, speak, talking, speaker, busy, addClips, hush,
    setMuted(m) {
      opts.muted = m;
      if (master) master.gain.value = m ? 0 : 0.8;
      if (m) hush();
    },
    setAmbience(on) {
      opts.ambience = on;
      if (amb) amb.gain.value = on ? 1 : 0;
    },
    suspend: () => ctx?.suspend(),
    resume: () => ctx?.resume(),
  };
}
