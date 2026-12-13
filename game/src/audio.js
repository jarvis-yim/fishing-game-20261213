// Tiny WebAudio synth — no audio files, everything is oscillators + noise.

let ctx = null;
let muted = false;

function ac() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

export function setMuted(m) { muted = m; }
export function isMuted() { return muted; }

function tone(freq, dur, type = 'sine', vol = 0.12, slideTo = null, delay = 0) {
  if (muted) return;
  const c = ac(); if (!c) return;
  const t0 = c.currentTime + delay;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(c.destination);
  osc.start(t0); osc.stop(t0 + dur + 0.05);
}

function noise(dur, vol = 0.1, freq = 900, delay = 0) {
  if (muted) return;
  const c = ac(); if (!c) return;
  const t0 = c.currentTime + delay;
  const len = Math.max(1, Math.floor(c.sampleRate * dur));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource(); src.buffer = buf;
  const filter = c.createBiquadFilter(); filter.type = 'bandpass'; filter.frequency.value = freq;
  const gain = c.createGain(); gain.gain.value = vol;
  src.connect(filter).connect(gain).connect(c.destination);
  src.start(t0);
}

export const sfx = {
  cast()   { noise(0.35, 0.06, 1600); tone(500, 0.3, 'sine', 0.04, 900); },
  splash() { noise(0.25, 0.14, 700); tone(220, 0.18, 'sine', 0.06, 90); },
  nibble() { tone(880, 0.07, 'triangle', 0.07); },
  bite()   { tone(1320, 0.1, 'square', 0.06); tone(1760, 0.14, 'square', 0.06, null, 0.09); noise(0.2, 0.1, 1100); },
  hook()   { tone(300, 0.16, 'sawtooth', 0.07, 700); },
  reel()   { noise(0.06, 0.025, 2400); },
  strain() { tone(140, 0.12, 'sawtooth', 0.05, 110); },
  snap()   { noise(0.12, 0.18, 3000); tone(900, 0.25, 'sawtooth', 0.08, 120); },
  escape() { tone(600, 0.3, 'sine', 0.08, 240); noise(0.3, 0.08, 600); },
  catchFish(rarity) {
    const base = rarity === 'Legendary' ? 523 : rarity === 'Epic' ? 466 : 392;
    [0, 4, 7, 12].forEach((semi, i) => tone(base * Math.pow(2, semi / 12), 0.22, 'triangle', 0.1, null, i * 0.09));
    noise(0.4, 0.1, 800);
  },
  coin()   { tone(1568, 0.08, 'square', 0.05); tone(2093, 0.16, 'square', 0.05, null, 0.07); },
  buy()    { tone(784, 0.1, 'triangle', 0.09); tone(1175, 0.18, 'triangle', 0.09, null, 0.08); },
  deny()   { tone(196, 0.18, 'square', 0.06); },
  dayEnd() { [392, 330, 262].forEach((f, i) => tone(f, 0.3, 'triangle', 0.09, null, i * 0.16)); },
  fanfare(){ [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.28, 'triangle', 0.11, null, i * 0.13)); },
  click()  { tone(660, 0.05, 'triangle', 0.05); },
};
