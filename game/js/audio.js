"use strict";
/* Procedural WebAudio sound: no audio files, every cue is synthesized.
   A soft steam hiss under the title, short brass-and-wood blips in battle. */
ET.sound = (() => {
  let ctx = null;
  let enabled = true;
  function ensure() {
    if (!ctx && navigator.userActivation && !navigator.userActivation.hasBeenActive) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }
  function tone(freq, dur, type, gain, slideTo) {
    if (!enabled) return;
    const ac = ensure();
    if (!ac) return;
    const osc = ac.createOscillator();
    const amp = ac.createGain();
    const t = ac.currentTime;
    osc.type = type || "triangle";
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    amp.gain.setValueAtTime(gain || 0.08, t);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(amp).connect(ac.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }
  function noise(dur, gain, lowpass) {
    if (!enabled) return;
    const ac = ensure();
    if (!ac) return;
    const len = Math.floor(ac.sampleRate * dur);
    const buffer = ac.createBuffer(1, len, ac.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ac.createBufferSource();
    src.buffer = buffer;
    const filter = ac.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = lowpass || 900;
    const amp = ac.createGain();
    amp.gain.value = gain || 0.06;
    src.connect(filter).connect(amp).connect(ac.destination);
    src.start();
  }
  const cues = {
    select: () => tone(660, 0.07, "triangle", 0.05),
    move: () => { noise(0.12, 0.03, 600); tone(220, 0.1, "sine", 0.04, 180); },
    hit: () => { noise(0.16, 0.1, 1400); tone(140, 0.16, "square", 0.05, 70); },
    crit: () => { tone(880, 0.2, "square", 0.06, 1320); noise(0.2, 0.08, 2000); },
    miss: () => noise(0.14, 0.04, 2400),
    heal: () => { tone(523, 0.18, "sine", 0.06); setTimeout(() => tone(784, 0.22, "sine", 0.06), 90); },
    level: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.22, "triangle", 0.07), i * 95)),
    boom: () => { noise(0.45, 0.16, 420); tone(70, 0.45, "sine", 0.12, 38); },
    turn: () => tone(392, 0.14, "triangle", 0.06, 523),
    foeTurn: () => tone(196, 0.22, "sawtooth", 0.045, 147),
    win: () => [392, 523, 659, 784].forEach((f, i) => setTimeout(() => tone(f, 0.3, "triangle", 0.08), i * 130)),
    lose: () => [392, 330, 262, 196].forEach((f, i) => setTimeout(() => tone(f, 0.34, "triangle", 0.08), i * 150)),
    coin: () => { tone(988, 0.09, "square", 0.04); setTimeout(() => tone(1319, 0.16, "square", 0.04), 70); },
    steam: () => noise(0.7, 0.05, 1100),
  };
  return {
    play(name) { if (cues[name]) { try { cues[name](); } catch (e) { /* audio is decoration */ } } },
    toggle() { enabled = !enabled; return enabled; },
    get enabled() { return enabled; },
  };
})();
