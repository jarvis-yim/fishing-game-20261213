// Moonlit Pier — 7 days of fishing. Canvas 2D, no assets, no network.
import { SPECIES, RARITY_COLOR, WEATHERS, UPGRADES, DAY_GOALS, DAY_NAMES } from './data.js';
import { sfx, setMuted, isMuted } from './audio.js';

const W = 1280, H = 720;
const WATER_Y = 300;            // surface line
const FLOOR_Y = 690;            // lake bed
const PIER_X = 210;             // angler stands here
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const params = new URLSearchParams(location.search);
const SEED = parseInt(params.get('seed') || '20261213', 10) || 20261213;
const SHOT = params.get('shot') || '';

// Seeded RNG (mulberry32) so ?seed= runs are reproducible.
let rngState = SEED >>> 0;
function rng() {
  rngState |= 0; rngState = (rngState + 0x6d2b79f5) | 0;
  let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const rand = (a, b) => a + rng() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

// ---------------------------------------------------------------- state
const G = {
  screen: 'title',        // title | play | caught | shop | log | dayend | results
  paused: false,
  day: 1,
  score: 0,               // lifetime points
  coins: 0,
  dayScore: 0,
  timeLeft: 75,
  energy: 5,              // casts are free; energy is "lives" for snags/breaks
  combo: 0,
  bestCombo: 0,
  caught: [],             // {species, weight, value, day}
  log: {},                // speciesId -> {count, best}
  upgrades: { rod: 0, line: 0, lure: 0, bait: 0, boots: 0, sonar: 0 },
  weather: WEATHERS[0],
  phase: 'aim',           // aim | charge | flying | sinking | bite | reel | resolve
  aimX: 760,
  charge: 0, chargeDir: 1,
  lure: null,             // {x,y,vx,vy,inWater}
  fishes: [],
  hooked: null,           // fish being fought
  biteTimer: 0, biteWindow: 0, nibbleAt: 0,
  tension: 0, reelProgress: 0, slackTimer: 0, strainTimer: 0, fishRun: 0,
  message: '', messageT: 0,
  lastCatch: null,
  particles: [], ripples: [], floaters: [],
  t: 0,
  shake: 0,
  dayResults: [],
};

function say(msg, secs = 2.4) { G.message = msg; G.messageT = secs; }

function rarityWeight(r) {
  const bait = G.upgrades.bait;
  const base = { Common: 100, Uncommon: 46, Rare: 16, Epic: 5, Legendary: 1.1 }[r];
  if (r === 'Common') return base;
  return base * (1 + bait * 0.55);
}

function pickSpecies() {
  let total = 0;
  for (const s of SPECIES) {
    if (s.id === 'moonkoi' && G.day < 5) continue;
    total += rarityWeight(s.rarity);
  }
  let roll = rng() * total;
  for (const s of SPECIES) {
    if (s.id === 'moonkoi' && G.day < 5) continue;
    roll -= rarityWeight(s.rarity);
    if (roll <= 0) return s;
  }
  return SPECIES[0];
}

function spawnFish(forceSpecies = null) {
  const sp = forceSpecies || pickSpecies();
  const depth = rand(sp.zone[0], sp.zone[1]);
  const dir = rng() < 0.5 ? 1 : -1;
  const fish = {
    sp, x: rand(420, 1220), y: lerp(WATER_Y + 46, FLOOR_Y - 30, depth),
    homeY: 0, dir, speed: sp.speed * rand(0.8, 1.25),
    phase: rand(0, Math.PI * 2), state: 'swim', interest: 0,
    weight: 0, wobble: rand(0.6, 1.4),
  };
  fish.homeY = fish.y;
  const skew = Math.pow(rng(), 1.6);           // big ones are rare
  fish.weight = +(sp.wMin + skew * (sp.wMax - sp.wMin)).toFixed(2);
  G.fishes.push(fish);
  return fish;
}

function ensureFish() {
  const want = 7 + Math.min(4, G.day);
  while (G.fishes.filter(f => f.state !== 'gone').length < want) spawnFish();
  G.fishes = G.fishes.filter(f => f.state !== 'gone');
}

function startDay(day) {
  G.day = day;
  G.dayScore = 0;
  G.timeLeft = 75 + G.upgrades.boots * 15;
  G.energy = 5;
  G.combo = 0;
  G.weather = day === 1 ? WEATHERS[0] : WEATHERS[Math.floor(rng() * WEATHERS.length)];
  G.fishes = [];
  if (day === 7) { const boss = spawnFish(SPECIES.find(s => s.id === 'moonkoi')); boss.x = 980; }
  ensureFish();
  G.phase = 'aim';
  G.lure = null; G.hooked = null;
  G.screen = 'play';
  say(`Day ${day} — ${DAY_NAMES[day - 1]} · ${G.weather.name}. Goal: ${DAY_GOALS[day - 1]} pts`, 3.6);
}

function newGame() {
  G.score = 0; G.coins = 30; G.caught = []; G.log = {};
  G.upgrades = { rod: 0, line: 0, lure: 0, bait: 0, boots: 0, sonar: 0 };
  G.bestCombo = 0; G.dayResults = [];
  startDay(1);
}

// ---------------------------------------------------------------- input
const keys = {};
let pointer = { x: 760, y: 300, down: false };
let pressQueued = false, releaseQueued = false;

function toGame(e) {
  const r = canvas.getBoundingClientRect();
  const cx = (e.touches ? e.touches[0].clientX : e.clientX);
  const cy = (e.touches ? e.touches[0].clientY : e.clientY);
  return { x: (cx - r.left) * W / r.width, y: (cy - r.top) * H / r.height };
}
canvas.addEventListener('pointermove', e => { const p = toGame(e); pointer.x = p.x; pointer.y = p.y; });
canvas.addEventListener('pointerdown', e => { const p = toGame(e); pointer.x = p.x; pointer.y = p.y; pointer.down = true; pressQueued = true; });
window.addEventListener('pointerup', () => { if (pointer.down) releaseQueued = true; pointer.down = false; });
window.addEventListener('keydown', e => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (!keys[e.code]) {
    if (e.code === 'Space') pressQueued = true;
    if (e.code === 'KeyM') { setMuted(!isMuted()); say(isMuted() ? 'Sound off' : 'Sound on', 1.2); }
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (G.screen === 'play') G.paused = !G.paused;
      else if (G.screen === 'log') G.screen = G.logReturn || 'play';
    }
    if (e.code === 'KeyC' || e.code === 'Tab') {
      e.preventDefault();
      if (G.screen === 'play' || G.screen === 'shop') { G.logReturn = G.screen; G.screen = 'log'; }
      else if (G.screen === 'log') G.screen = G.logReturn || 'play';
    }
    if (e.code === 'Enter' && G.screen === 'title') newGame();
  }
  keys[e.code] = true;
});
window.addEventListener('keyup', e => { keys[e.code] = false; if (e.code === 'Space') releaseQueued = true; });

const holding = () => pointer.down || keys['Space'];

// ---------------------------------------------------------------- gameplay
function burst(x, y, color, n = 16, speed = 130) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2), v = rand(speed * 0.3, speed);
    G.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, life: rand(0.4, 0.9), t: 0, color, size: rand(2, 5) });
  }
}
function ripple(x, big = false) { G.ripples.push({ x, r: big ? 8 : 4, t: 0, big }); }
function floater(x, y, text, color = '#ffe9a8', size = 30) {
  G.floaters.push({ x, y, text, color, size, t: 0 });
}

function beginCharge() {
  G.phase = 'charge'; G.charge = 0; G.chargeDir = 1;
}
function releaseCast() {
  const power = G.charge;                       // 0..1
  const targetX = clamp(360 + power * 860 + G.weather.drift * (rng() - 0.2), 360, 1240);
  const fromX = PIER_X + 66, fromY = WATER_Y - 118;
  const flight = 0.8 + power * 0.6;
  // Solve vy so the arc lands exactly on the water at t=flight (gravity 620).
  const vy = ((WATER_Y - fromY) - 310 * flight * flight) / flight;
  G.lure = {
    x: fromX, y: fromY,
    vx: (targetX - fromX) / flight,
    vy,
    inWater: false, targetX,
  };
  G.phase = 'flying';
  sfx.cast();
}

function lureLanded() {
  G.lure.inWater = true;
  G.lure.vx = 0; G.lure.vy = 26;
  G.phase = 'sinking';
  G.biteTimer = 0; G.nibbleAt = rand(1.2, 3.2) / G.weather.bite;
  sfx.splash();
  ripple(G.lure.x, true);
  burst(G.lure.x, WATER_Y, '#bfe6ff', 18, 110);
}

function nearestInterestedFish() {
  if (!G.lure) return null;
  const radius = 150 + G.upgrades.lure * 55;
  let best = null, bestD = 1e9;
  for (const f of G.fishes) {
    if (f.state !== 'swim' && f.state !== 'curious') continue;
    const d = Math.hypot(f.x - G.lure.x, f.y - G.lure.y);
    if (d < radius && d < bestD) { best = f; bestD = d; }
  }
  return best;
}

function startBite(fish) {
  G.phase = 'bite';
  G.hooked = fish;
  fish.state = 'biting';
  G.biteWindow = fish.sp.rarity === 'Legendary' ? 0.55 : 0.85;
  sfx.bite();
  ripple(G.lure.x, true);
  floater(G.lure.x, WATER_Y - 46, '!', '#ffd75e', 54);
}

function hookFish(perfect) {
  const f = G.hooked;
  f.state = 'hooked';
  G.phase = 'reel';
  G.tension = 0.35;
  G.reelProgress = perfect ? 0.22 : 0.08;
  G.slackTimer = 0; G.strainTimer = 0; G.fishRun = 0;
  if (perfect) floater(f.x, f.y - 60, 'PERFECT HOOK!', '#7fd08a', 32);
  sfx.hook();
}

function loseFish(reason) {
  const f = G.hooked;
  if (reason === 'snap') { sfx.snap(); G.energy = Math.max(0, G.energy - 1); say('💥 Line snapped! −1 energy', 2.6); }
  else if (reason === 'escape') { sfx.escape(); say('The fish slipped the hook…', 2.4); }
  else if (reason === 'missed') { sfx.escape(); say('Too slow — it spat the lure out.', 2.4); }
  if (f) { f.state = 'gone'; burst(f.x, f.y, '#bfe6ff', 14, 100); }
  G.combo = 0;
  G.hooked = null; G.lure = null;
  G.phase = 'aim';
  G.shake = 6;
  ensureFish();
  if (G.energy <= 0) endDay();
}

function landFish() {
  const f = G.hooked;
  const sizeFrac = (f.weight - f.sp.wMin) / Math.max(0.01, f.sp.wMax - f.sp.wMin);
  const value = Math.round(f.sp.value * (0.7 + sizeFrac * 0.9));
  G.combo += 1;
  G.bestCombo = Math.max(G.bestCombo, G.combo);
  const comboBonus = Math.round(value * Math.min(0.5, (G.combo - 1) * 0.1));
  const total = value + comboBonus;
  G.dayScore += total; G.score += total;
  G.coins += Math.round(total * 0.6);
  const rec = { species: f.sp, weight: f.weight, value: total, day: G.day };
  G.caught.push(rec);
  const entry = G.log[f.sp.id] || { count: 0, best: 0 };
  entry.count += 1; entry.best = Math.max(entry.best, f.weight);
  G.log[f.sp.id] = entry;
  G.lastCatch = { ...rec, combo: G.combo, comboBonus, isNew: entry.count === 1 };
  f.state = 'gone';
  G.hooked = null; G.lure = null;
  G.phase = 'aim';
  G.screen = 'caught';
  sfx.catchFish(f.sp.rarity); sfx.coin();
  burst(PIER_X + 90, WATER_Y - 90, RARITY_COLOR[f.sp.rarity], 34, 190);
  ripple(PIER_X + 120, true);
  ensureFish();
}

function endDay() {
  const goal = DAY_GOALS[G.day - 1];
  const met = G.dayScore >= goal;
  G.dayResults.push({ day: G.day, score: G.dayScore, goal, met });
  G.lure = null; G.hooked = null; G.phase = 'aim';
  if (G.day >= 7) {
    G.screen = 'results';
    sfx.fanfare();
  } else {
    G.screen = 'dayend';
    sfx.dayEnd();
  }
}

function updatePlay(dt) {
  G.timeLeft -= dt;
  if (G.timeLeft <= 0) { G.timeLeft = 0; endDay(); return; }

  // Fish wander.
  for (const f of G.fishes) {
    f.phase += dt * 6 * f.wobble;
    if (f.state === 'swim' || f.state === 'curious') {
      f.x += f.dir * f.speed * dt * (f.state === 'curious' ? 0.55 : 1);
      if (f.x < 380) { f.x = 380; f.dir = 1; }
      if (f.x > 1245) { f.x = 1245; f.dir = -1; }
      const targetY = f.state === 'curious' && G.lure ? G.lure.y : f.homeY + Math.sin(G.t * 0.7 + f.phase * 0.3) * 12;
      f.y = lerp(f.y, targetY, dt * 1.6);
      if (f.state === 'curious' && G.lure) {
        const dx = G.lure.x - f.x;
        if (Math.abs(dx) > 26) f.dir = dx > 0 ? 1 : -1;
        f.x += clamp(dx, -1, 1) * 34 * dt;
      }
    } else if (f.state === 'biting' && G.lure) {
      f.x = lerp(f.x, G.lure.x - f.dir * 30, dt * 10);
      f.y = lerp(f.y, G.lure.y, dt * 10);
    } else if (f.state === 'hooked') {
      // Fight: fish surges away in runs; player reels it toward the pier.
      const fight = f.sp.fight;
      G.fishRun -= dt;
      if (G.fishRun <= -rand(0.6, 1.6)) G.fishRun = rand(0.5, 1.1) * (0.7 + fight * 0.3);
      const running = G.fishRun > 0;
      const pull = running ? fight * 46 : fight * 12;
      f.x += pull * dt;
      f.y = lerp(f.y, clamp(f.homeY + Math.sin(G.t * 3.1) * 46, WATER_Y + 40, FLOOR_Y - 26), dt * 2.2);
      f.dir = running ? 1 : -1;
      if (G.lure) { G.lure.x = f.x - 34; G.lure.y = f.y - 6; }

      const reeling = holding();
      const rodBonus = 1 + G.upgrades.rod * 0.22;
      if (reeling) {
        G.tension += dt * (running ? 0.62 : 0.34) * fight / rodBonus;
        G.reelProgress += dt * 0.16 * rodBonus / (0.7 + fight * 0.45);
        f.x -= 88 * rodBonus * dt;
        G.slackTimer = 0;
        if (rng() < dt * 9) sfx.reel();
      } else {
        G.tension -= dt * 0.55;
        G.reelProgress -= dt * (running ? 0.045 : 0.012);
        if (G.tension < 0.12) G.slackTimer += dt; else G.slackTimer = 0;
      }
      G.tension = clamp(G.tension, 0, 1.15);
      G.reelProgress = clamp(G.reelProgress, 0, 1);
      const strainLimit = 0.85 + G.upgrades.line * 0.55;
      if (G.tension >= 1) {
        G.strainTimer += dt;
        if (rng() < dt * 6) sfx.strain();
        if (G.strainTimer > strainLimit) { loseFish('snap'); return; }
      } else G.strainTimer = Math.max(0, G.strainTimer - dt * 1.6);
      if (G.slackTimer > 2.6) { loseFish('escape'); return; }
      if (f.x <= PIER_X + 130 || G.reelProgress >= 1) { landFish(); return; }
      if (f.x > 1252) f.x = 1252;
    }
  }

  // Phase logic.
  if (G.phase === 'aim') {
    G.aimX = clamp(pointer.x, 380, 1230);
    if (keys['ArrowLeft'] || keys['KeyA']) G.aimX = clamp(G.aimX - 420 * dt, 380, 1230);
    if (keys['ArrowRight'] || keys['KeyD']) G.aimX = clamp(G.aimX + 420 * dt, 380, 1230);
    if (pressQueued) beginCharge();
  } else if (G.phase === 'charge') {
    G.charge += G.chargeDir * dt * 1.15;
    if (G.charge >= 1) { G.charge = 1; G.chargeDir = -1; }
    if (G.charge <= 0) { G.charge = 0; G.chargeDir = 1; }
    if (releaseQueued) releaseCast();
  } else if (G.phase === 'flying' && G.lure) {
    G.lure.vy += 620 * dt;
    G.lure.x += G.lure.vx * dt;
    G.lure.y += G.lure.vy * dt;
    if (G.lure.y >= WATER_Y && G.lure.vy > 0) { G.lure.y = WATER_Y; lureLanded(); }
  } else if (G.phase === 'sinking' && G.lure) {
    // Player steers lure depth; gentle wiggle attracts fish.
    let vy = 30;
    if (keys['ArrowUp'] || keys['KeyW']) vy = -95;
    if (keys['ArrowDown'] || keys['KeyS']) vy = 120;
    if (pointer.down) vy = clamp((pointer.y - G.lure.y) * 2.2, -110, 130);
    G.lure.y = clamp(G.lure.y + vy * dt, WATER_Y + 16, FLOOR_Y - 14);
    G.lure.x += Math.sin(G.t * 2.4) * 7 * dt;
    if (rng() < dt * 1.6) ripple(G.lure.x);
    G.biteTimer += dt;
    const candidate = nearestInterestedFish();
    for (const f of G.fishes) if (f.state === 'curious' && f !== candidate) f.state = 'swim';
    if (candidate) {
      candidate.state = 'curious';
      candidate.interest += dt * G.weather.bite * (1 + G.upgrades.lure * 0.25);
      const need = 1.5 + candidate.sp.fight * 0.7;
      if (G.biteTimer > G.nibbleAt && candidate.interest < need && rng() < dt * 0.8) {
        sfx.nibble(); ripple(G.lure.x);
        floater(G.lure.x + 14, WATER_Y - 30, '…', '#cfe9ff', 26);
        G.nibbleAt = G.biteTimer + rand(0.9, 2.0);
      }
      if (candidate.interest >= need) { candidate.interest = 0; startBite(candidate); }
    }
    if (pressQueued) { // reel the lure back in, no penalty
      G.lure = null; G.phase = 'aim';
      for (const f of G.fishes) if (f.state === 'curious') { f.state = 'swim'; f.interest = 0; }
      say('Reeled in. Cast again!', 1.4);
    }
  } else if (G.phase === 'bite') {
    G.biteWindow -= dt;
    if (pressQueued) {
      const perfect = G.biteWindow > 0.45;
      hookFish(perfect);
    } else if (G.biteWindow <= 0) {
      loseFish('missed');
    }
  }
}

// ---------------------------------------------------------------- drawing
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function text(str, x, y, size, color = '#fff', align = 'left', weight = 700) {
  ctx.font = `${weight} ${size}px system-ui, "Segoe UI", sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}
function panel(x, y, w, h, alpha = 0.88) {
  ctx.fillStyle = `rgba(8, 24, 42, ${alpha})`;
  roundRect(x, y, w, h, 16); ctx.fill();
  ctx.strokeStyle = 'rgba(150, 205, 255, 0.35)'; ctx.lineWidth = 2; ctx.stroke();
}

const STARS = Array.from({ length: 90 }, (_, i) => ({
  x: (i * 173) % W, y: (i * 97) % 240, r: (i % 3) * 0.7 + 0.8, tw: i * 0.7,
}));
const WEEDS = Array.from({ length: 26 }, (_, i) => ({
  x: 360 + ((i * 137) % 900), h: 46 + (i * 53) % 90, sway: i * 1.3,
}));
const ROCKS = Array.from({ length: 12 }, (_, i) => ({
  x: 380 + ((i * 211) % 880), r: 12 + (i * 29) % 26,
}));

function drawScene() {
  const dayFrac = clamp(G.timeLeft / 90, 0, 1);
  const dusk = G.weather.id === 'dusk' || G.day === 7;
  // Sky
  const sky = ctx.createLinearGradient(0, 0, 0, WATER_Y);
  if (dusk) { sky.addColorStop(0, '#2b2a5e'); sky.addColorStop(0.6, '#8a4a7a'); sky.addColorStop(1, '#f2a65a'); }
  else if (G.weather.id === 'rain' || G.weather.id === 'fog') { sky.addColorStop(0, '#3d5a74'); sky.addColorStop(1, '#8fb0c4'); }
  else { sky.addColorStop(0, '#7ec8e8'); sky.addColorStop(1, '#d8f2fb'); }
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, WATER_Y);
  if (dusk) {
    for (const s of STARS) {
      ctx.globalAlpha = 0.35 + 0.4 * Math.abs(Math.sin(G.t * 1.4 + s.tw));
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // Moon
    ctx.fillStyle = '#fdf6d8'; ctx.beginPath(); ctx.arc(1146, 168, 40, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(230,215,170,.8)';
    ctx.beginPath(); ctx.arc(1132, 156, 8, 0, 7); ctx.arc(1160, 182, 6, 0, 7); ctx.fill();
  } else {
    ctx.fillStyle = '#fff3b0'; ctx.beginPath(); ctx.arc(1146, 168, 36, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    for (let i = 0; i < 5; i++) {
      const cx = ((i * 310 + G.t * (6 + i * 2)) % (W + 240)) - 120;
      const cy = 52 + i * 34;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 58, 17, 0, 0, 7);
      ctx.ellipse(cx + 38, cy + 6, 42, 13, 0, 0, 7);
      ctx.fill();
    }
  }
  // Far shore hills
  ctx.fillStyle = dusk ? '#3a3566' : '#5d8f6e';
  ctx.beginPath(); ctx.moveTo(0, WATER_Y);
  for (let x = 0; x <= W; x += 80) ctx.lineTo(x, WATER_Y - 26 - 30 * Math.abs(Math.sin(x * 0.004 + 1.2)));
  ctx.lineTo(W, WATER_Y); ctx.closePath(); ctx.fill();
  ctx.fillStyle = dusk ? '#2c2850' : '#47755a';
  for (let i = 0; i < 22; i++) {
    const tx = 330 + i * 44, th = 26 + (i * 37) % 30;
    ctx.beginPath();
    ctx.moveTo(tx, WATER_Y - 18 - th); ctx.lineTo(tx - 11, WATER_Y - 14); ctx.lineTo(tx + 11, WATER_Y - 14);
    ctx.closePath(); ctx.fill();
  }

  // Water
  const water = ctx.createLinearGradient(0, WATER_Y, 0, H);
  water.addColorStop(0, dusk ? '#2e5f7a' : '#2f86b8');
  water.addColorStop(0.5, dusk ? '#1d4258' : '#1f6a99');
  water.addColorStop(1, '#0d2f47');
  ctx.fillStyle = water; ctx.fillRect(0, WATER_Y, W, H - WATER_Y);
  // Light rays
  ctx.save();
  ctx.globalAlpha = dusk ? 0.07 : 0.13;
  ctx.fillStyle = '#fff8d6';
  for (let i = 0; i < 6; i++) {
    const rx = 420 + i * 150 + Math.sin(G.t * 0.4 + i) * 18;
    ctx.beginPath();
    ctx.moveTo(rx, WATER_Y); ctx.lineTo(rx + 44, WATER_Y);
    ctx.lineTo(rx + 130, FLOOR_Y); ctx.lineTo(rx + 40, FLOOR_Y);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  // Lake bed, weeds, rocks
  ctx.fillStyle = '#123a30';
  ctx.beginPath(); ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 60) ctx.lineTo(x, FLOOR_Y + Math.sin(x * 0.01) * 8);
  ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#2e7d5b'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  for (const wd of WEEDS) {
    const sway = Math.sin(G.t * 1.3 + wd.sway) * 9;
    ctx.beginPath(); ctx.moveTo(wd.x, FLOOR_Y + 6);
    ctx.quadraticCurveTo(wd.x + sway * 0.4, FLOOR_Y - wd.h * 0.6, wd.x + sway, FLOOR_Y - wd.h);
    ctx.stroke();
  }
  ctx.fillStyle = '#33505e';
  for (const r of ROCKS) { ctx.beginPath(); ctx.ellipse(r.x, FLOOR_Y + 8, r.r, r.r * 0.55, 0, 0, 7); ctx.fill(); }
  // Depth zone hints
  text('SHALLOWS', 1252, WATER_Y + 58, 15, 'rgba(255,255,255,.4)', 'right', 600);
  text('MIDWATER', 1252, WATER_Y + 196, 15, 'rgba(255,255,255,.4)', 'right', 600);
  text('THE DEEP', 1252, FLOOR_Y - 40, 15, 'rgba(255,255,255,.4)', 'right', 600);

  // Surface waves + ripples
  ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 2.5;
  ctx.beginPath();
  for (let x = 0; x <= W; x += 16) {
    const y = WATER_Y + Math.sin(x * 0.045 + G.t * 2.6) * 2.6;
    x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  }
  ctx.stroke();
  for (const r of G.ripples) {
    ctx.globalAlpha = clamp(1 - r.t / 1.4, 0, 1) * 0.7;
    ctx.strokeStyle = '#dff4ff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(r.x, WATER_Y + 3, r.r, r.r * 0.24, 0, 0, 7); ctx.stroke();
  }
  ctx.globalAlpha = 1;

  drawPierAndAngler();
  if (G.weather.id === 'rain') drawRain();
  if (G.weather.id === 'fog') {
    ctx.fillStyle = 'rgba(220,235,245,.34)';
    for (let i = 0; i < 4; i++) {
      const fy = WATER_Y - 30 + i * 66;
      ctx.beginPath(); ctx.ellipse(640 + Math.sin(G.t * 0.3 + i * 2) * 70, fy, 620, 34, 0, 0, 7); ctx.fill();
    }
  }
  void dayFrac;
}

function drawRain() {
  ctx.strokeStyle = 'rgba(200,230,255,.5)'; ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < 110; i++) {
    const x = (i * 89 + G.t * 260) % W;
    const y = (i * 61 + G.t * 620) % (WATER_Y + 40);
    ctx.moveTo(x, y); ctx.lineTo(x - 5, y + 17);
  }
  ctx.stroke();
}

function drawPierAndAngler() {
  // Pier
  ctx.fillStyle = '#7a5230';
  ctx.fillRect(0, WATER_Y - 26, 300, 16);
  ctx.fillStyle = '#8f6238';
  for (let x = 6; x < 296; x += 34) ctx.fillRect(x, WATER_Y - 26, 30, 16);
  ctx.fillStyle = '#5d3d22';
  ctx.fillRect(36, WATER_Y - 12, 16, 130);
  ctx.fillRect(238, WATER_Y - 12, 16, 150);
  ctx.fillRect(140, WATER_Y - 12, 14, 110);
  // Bucket + lantern
  ctx.fillStyle = '#c94f4f'; ctx.fillRect(58, WATER_Y - 56, 40, 32);
  ctx.fillStyle = '#a83c3c'; ctx.fillRect(54, WATER_Y - 60, 48, 8);
  const glow = 0.6 + 0.25 * Math.sin(G.t * 5);
  ctx.fillStyle = `rgba(255, 205, 110, ${glow})`;
  ctx.beginPath(); ctx.arc(272, WATER_Y - 66, 26, 0, 7); ctx.fill();
  ctx.fillStyle = '#3a3f4a'; ctx.fillRect(262, WATER_Y - 84, 20, 34);
  ctx.fillStyle = '#ffd98a'; ctx.fillRect(266, WATER_Y - 78, 12, 20);

  // Angler (little cat fisher)
  const ax = PIER_X, ay = WATER_Y - 26;
  const bob = Math.sin(G.t * 2.2) * 1.6;
  const lean = G.phase === 'reel' ? -0.16 - G.tension * 0.14 : G.phase === 'charge' ? 0.1 + G.charge * 0.12 : 0.04;
  ctx.save();
  ctx.translate(ax, ay + bob);
  ctx.rotate(lean * 0.4);
  // tail
  ctx.strokeStyle = '#e8e3da'; ctx.lineWidth = 9; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-16, -34);
  ctx.quadraticCurveTo(-52, -30 + Math.sin(G.t * 3) * 7, -58, -64 + Math.sin(G.t * 3 + 1) * 9);
  ctx.stroke();
  // body (raincoat)
  ctx.fillStyle = '#f2b63c';
  ctx.beginPath(); ctx.ellipse(0, -44, 27, 36, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#d99a26'; ctx.fillRect(-27, -34, 54, 8);
  // boots
  ctx.fillStyle = '#3f6d8f'; ctx.fillRect(-22, -12, 17, 12); ctx.fillRect(6, -12, 17, 12);
  // head + ears + hat
  ctx.fillStyle = '#f4efe6';
  ctx.beginPath(); ctx.arc(2, -96, 25, 0, 7); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-18, -112); ctx.lineTo(-22, -136); ctx.lineTo(-4, -120); ctx.closePath();
  ctx.moveTo(14, -118); ctx.lineTo(24, -138); ctx.lineTo(26, -112); ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#e58aa5';
  ctx.beginPath(); ctx.moveTo(-17, -116); ctx.lineTo(-19, -130); ctx.lineTo(-8, -120); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#2e7d6b';
  ctx.beginPath(); ctx.ellipse(2, -114, 34, 9, -0.06, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.ellipse(2, -122, 21, 13, 0, Math.PI, 0); ctx.fill();
  // face
  ctx.fillStyle = '#26303a';
  ctx.beginPath(); ctx.arc(13, -96, 3.2, 0, 7); ctx.fill();
  ctx.strokeStyle = '#26303a'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(17, -88, 5, 0.15, 1.5); ctx.stroke();
  ctx.fillStyle = 'rgba(240,150,160,.65)';
  ctx.beginPath(); ctx.arc(4, -87, 5.5, 0, 7); ctx.fill();
  // arm to rod
  ctx.strokeStyle = '#f2b63c'; ctx.lineWidth = 13;
  ctx.beginPath(); ctx.moveTo(14, -58); ctx.lineTo(48, -66); ctx.stroke();
  ctx.fillStyle = '#f4efe6'; ctx.beginPath(); ctx.arc(50, -66, 8, 0, 7); ctx.fill();
  ctx.restore();

  // Rod + line
  const handX = ax + 50, handY = ay - 66 + bob;
  const bend = G.phase === 'reel' ? G.tension * 46 : G.phase === 'charge' ? -G.charge * 30 : 6;
  const tipX = handX + 128, tipY = handY - 86 + bend;
  ctx.strokeStyle = '#4a3421'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(handX - 22, handY + 14);
  ctx.quadraticCurveTo(handX + 62, handY - 52 + bend * 0.4, tipX, tipY);
  ctx.stroke();
  ctx.fillStyle = '#c9d6df'; ctx.beginPath(); ctx.arc(handX + 8, handY + 8, 9, 0, 7); ctx.fill();

  if (G.lure) {
    ctx.strokeStyle = G.phase === 'reel' && G.tension > 0.8 ? 'rgba(255,110,110,.95)' : 'rgba(240,250,255,.85)';
    ctx.lineWidth = G.phase === 'reel' ? 2.2 : 1.6;
    ctx.beginPath(); ctx.moveTo(tipX, tipY);
    const sag = G.phase === 'reel' ? 4 : 42;
    ctx.quadraticCurveTo((tipX + G.lure.x) / 2, Math.max(tipY, G.lure.y) + sag, G.lure.x, G.lure.y);
    ctx.stroke();
    // lure
    ctx.save(); ctx.translate(G.lure.x, G.lure.y); ctx.rotate(Math.sin(G.t * 4) * 0.4);
    ctx.fillStyle = '#ff5d73';
    ctx.beginPath(); ctx.ellipse(0, 0, 11, 6, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(5, -1.5, 2.6, 0, 7); ctx.fill();
    ctx.fillStyle = '#26303a'; ctx.beginPath(); ctx.arc(5.8, -1.5, 1.4, 0, 7); ctx.fill();
    ctx.strokeStyle = '#dfe9f2'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(-3, 7, 4.5, 0.2, 2.6); ctx.stroke();
    ctx.restore();
    if (G.upgrades.lure > 0 && G.lure.inWater) {
      ctx.globalAlpha = 0.16 + 0.08 * Math.sin(G.t * 6);
      ctx.fillStyle = '#ffe9a8';
      ctx.beginPath(); ctx.arc(G.lure.x, G.lure.y, 30 + G.upgrades.lure * 12, 0, 7); ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
}

function drawFish(f) {
  const sp = f.sp;
  const sizeFrac = (f.weight - sp.wMin) / Math.max(0.01, sp.wMax - sp.wMin);
  const len = (sp.shape === 'eel' ? 92 : 62) * (0.72 + sizeFrac * 0.75);
  const hgt = len * (sp.shape === 'round' ? 0.62 : sp.shape === 'eel' ? 0.2 : 0.42);
  const fogged = G.weather.id === 'fog' && f.state === 'swim' && G.upgrades.sonar === 0;
  ctx.save();
  ctx.translate(f.x, f.y);
  ctx.scale(f.dir, 1);
  if (fogged) ctx.globalAlpha = 0.35;
  const wag = Math.sin(f.phase) * 0.32;
  // tail
  ctx.fillStyle = sp.fin;
  ctx.save(); ctx.translate(-len * 0.42, 0); ctx.rotate(wag);
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(-len * 0.3, -hgt * 0.62); ctx.lineTo(-len * 0.24, 0); ctx.lineTo(-len * 0.3, hgt * 0.62);
  ctx.closePath(); ctx.fill(); ctx.restore();
  // body
  const grad = ctx.createLinearGradient(0, -hgt / 2, 0, hgt / 2);
  grad.addColorStop(0, sp.body); grad.addColorStop(1, sp.fin);
  ctx.fillStyle = fogged ? '#9fc4d8' : grad;
  ctx.beginPath();
  if (sp.shape === 'eel') {
    ctx.moveTo(-len / 2, Math.sin(f.phase) * 5);
    ctx.quadraticCurveTo(0, -hgt, len / 2, 0);
    ctx.quadraticCurveTo(0, hgt, -len / 2, Math.sin(f.phase) * 5 + 4);
  } else if (sp.shape === 'pike') {
    ctx.moveTo(-len / 2, 0);
    ctx.quadraticCurveTo(-len * 0.1, -hgt * 0.55, len * 0.34, -hgt * 0.3);
    ctx.lineTo(len / 2, -hgt * 0.08); ctx.lineTo(len / 2, hgt * 0.14);
    ctx.quadraticCurveTo(len * 0.1, hgt * 0.55, -len / 2, 0);
  } else {
    ctx.ellipse(0, 0, len / 2, hgt / 2, 0, 0, 7);
  }
  ctx.fill();
  if (!fogged) {
    // stripes / markings
    ctx.save();
    ctx.beginPath(); ctx.ellipse(0, 0, len / 2, hgt / 2, 0, 0, 7); ctx.clip();
    ctx.fillStyle = sp.stripe; ctx.globalAlpha = 0.55;
    if (sp.shape === 'round' || sp.id === 'trout') {
      for (let i = 0; i < 4; i++) ctx.fillRect(-len * 0.3 + i * len * 0.17, -hgt / 2, len * 0.07, hgt);
    } else if (sp.shape === 'koi') {
      ctx.beginPath(); ctx.arc(-len * 0.12, -hgt * 0.12, hgt * 0.3, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.arc(len * 0.16, hgt * 0.14, hgt * 0.24, 0, 7); ctx.fill();
    } else {
      ctx.fillRect(-len / 2, -hgt * 0.09, len, hgt * 0.18);
    }
    ctx.restore();
    ctx.globalAlpha = fogged ? 0.35 : 1;
    // dorsal + pectoral fins
    ctx.fillStyle = sp.fin;
    ctx.beginPath();
    ctx.moveTo(-len * 0.14, -hgt * 0.42);
    ctx.quadraticCurveTo(len * 0.02, -hgt * 0.85, len * 0.2, -hgt * 0.4);
    ctx.closePath(); ctx.fill();
    ctx.save(); ctx.translate(len * 0.12, hgt * 0.22); ctx.rotate(0.7 + wag * 0.6);
    ctx.beginPath(); ctx.ellipse(0, hgt * 0.2, len * 0.09, hgt * 0.3, 0, 0, 7); ctx.fill();
    ctx.restore();
    if (sp.shape === 'cat') { // whiskers
      ctx.strokeStyle = sp.stripe; ctx.lineWidth = 2;
      for (const s of [-1, 1]) {
        ctx.beginPath(); ctx.moveTo(len * 0.42, s * hgt * 0.1);
        ctx.quadraticCurveTo(len * 0.62, s * hgt * 0.3, len * 0.72, s * hgt * 0.22);
        ctx.stroke();
      }
    }
    if (sp.id === 'moonkoi') { // sparkle halo
      ctx.globalAlpha = 0.5 + 0.3 * Math.sin(G.t * 5);
      ctx.strokeStyle = '#ffd75e'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.ellipse(0, 0, len * 0.62, hgt * 0.85, 0, 0, 7); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    // eye + mouth
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(len * 0.32, -hgt * 0.14, Math.max(3, hgt * 0.13), 0, 7); ctx.fill();
    ctx.fillStyle = '#16222e'; ctx.beginPath(); ctx.arc(len * 0.35, -hgt * 0.14, Math.max(1.8, hgt * 0.07), 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(20,35,48,.7)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(len * 0.44, hgt * 0.06, hgt * 0.14, 0.4, 1.9); ctx.stroke();
  }
  ctx.restore();
  if (G.upgrades.sonar > 0 && f.state !== 'gone') {
    text(`${sp.name} ${f.weight}kg`, f.x, f.y - hgt * 0.85 - 12, 15, RARITY_COLOR[sp.rarity], 'center', 700);
  }
  if (f.state === 'curious') {
    text('?', f.x, f.y - hgt * 0.8 - 16, 30, '#cfe9ff', 'center', 900);
  }
}

function drawHUD() {
  // Top bar: score / day / energy big and clear
  panel(14, 12, 1252, 74, 0.72);
  text('SCORE', 34, 32, 17, '#9fd0f5', 'left', 700);
  text(String(G.score), 34, 62, 40, '#ffffff', 'left', 900);
  text(`DAY ${G.day} / 7`, 330, 32, 17, '#9fd0f5', 'left', 700);
  text(DAY_NAMES[G.day - 1], 330, 62, 30, '#ffe9a8', 'left', 900);
  text('ENERGY', 640, 32, 17, '#9fd0f5', 'left', 700);
  let hearts = '';
  for (let i = 0; i < 5; i++) hearts += i < G.energy ? '♥' : '♡';
  text(hearts, 640, 62, 36, '#ff8fa3', 'left', 900);
  text('COINS', 880, 32, 17, '#9fd0f5', 'left', 700);
  text(`🪙 ${G.coins}`, 880, 62, 32, '#ffd75e', 'left', 900);
  text('TIME', 1090, 32, 17, '#9fd0f5', 'left', 700);
  const tcol = G.timeLeft < 12 ? '#ff7b7b' : '#ffffff';
  text(`${Math.ceil(G.timeLeft)}s`, 1090, 62, 40, tcol, 'left', 900);
  // Goal progress
  const goal = DAY_GOALS[G.day - 1];
  ctx.fillStyle = 'rgba(255,255,255,.16)'; roundRect(330, 80, 300, 0, 0); ctx.fill();
  panel(14, 94, 430, 44, 0.6);
  text(`Today ${G.dayScore} / ${goal} pts`, 30, 116, 22, G.dayScore >= goal ? '#7fd08a' : '#eaf6ff', 'left', 800);
  ctx.fillStyle = 'rgba(255,255,255,.18)'; roundRect(250, 107, 178, 16, 8); ctx.fill();
  ctx.fillStyle = G.dayScore >= goal ? '#7fd08a' : '#ffb84d';
  const gw = 178 * clamp(G.dayScore / goal, 0, 1);
  if (gw > 4) { roundRect(250, 107, gw, 16, 8); ctx.fill(); }
  if (G.combo >= 2) text(`🔥 COMBO ×${G.combo}`, 640, 116, 30, '#ffb84d', 'left', 900);
  text(`${G.weather.name} · C log · M mute · Esc pause`, 1252, 116, 17, 'rgba(230,245,255,.85)', 'right', 600);

  if (G.messageT > 0) {
    ctx.globalAlpha = clamp(G.messageT, 0, 1);
    panel(340, 146, 600, 48, 0.78);
    text(G.message, 640, 170, 24, '#fff7dd', 'center', 800);
    ctx.globalAlpha = 1;
  }
}

function drawPlayUI() {
  if (G.phase === 'aim') {
    // Aim marker + hint
    ctx.strokeStyle = 'rgba(255,233,168,.9)'; ctx.lineWidth = 2.5;
    ctx.setLineDash([7, 7]);
    ctx.beginPath(); ctx.ellipse(G.aimX, WATER_Y + 4, 34, 9, 0, 0, 7); ctx.stroke();
    ctx.setLineDash([]);
    panel(330, 636, 620, 62, 0.78);
    text('HOLD Space / mouse to charge your cast — release to throw!', 640, 667, 25, '#ffffff', 'center', 800);
  } else if (G.phase === 'charge') {
    panel(390, 596, 500, 92, 0.85);
    text('CAST POWER', 640, 618, 22, '#9fd0f5', 'center', 800);
    ctx.fillStyle = 'rgba(255,255,255,.16)'; roundRect(420, 636, 440, 30, 10); ctx.fill();
    const grad = ctx.createLinearGradient(420, 0, 860, 0);
    grad.addColorStop(0, '#7fd08a'); grad.addColorStop(0.65, '#ffd75e'); grad.addColorStop(1, '#ff7b7b');
    ctx.fillStyle = grad;
    if (G.charge > 0.01) { roundRect(420, 636, 440 * G.charge, 30, 10); ctx.fill(); }
    // sweet spot
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
    ctx.strokeRect(420 + 440 * 0.62, 633, 440 * 0.2, 36);
    text('release in the white zone for the deep spots!', 640, 682, 18, '#cfe9ff', 'center', 600);
  } else if (G.phase === 'sinking') {
    panel(330, 636, 620, 62, 0.78);
    text('W/S or hold mouse: steer lure depth · click: reel in', 640, 667, 25, '#ffffff', 'center', 800);
    if (G.lure) {
      const depthM = ((G.lure.y - WATER_Y) / (FLOOR_Y - WATER_Y) * 12).toFixed(1);
      text(`${depthM} m`, G.lure.x + 26, G.lure.y, 19, '#cfe9ff', 'left', 800);
    }
  } else if (G.phase === 'bite') {
    const pulse = 1 + Math.sin(G.t * 18) * 0.08;
    ctx.save(); ctx.translate(640, 210); ctx.scale(pulse, pulse);
    panel(-240, -42, 480, 84, 0.92);
    text('🎣 BITE! PRESS SPACE / CLICK NOW!', 0, 0, 34, '#ffd75e', 'center', 900);
    ctx.restore();
  } else if (G.phase === 'reel' && G.hooked) {
    const f = G.hooked;
    panel(290, 566, 700, 132, 0.9);
    text(`REELING: ${f.sp.name} · ${f.weight} kg`, 640, 590, 27, RARITY_COLOR[f.sp.rarity], 'center', 900);
    // tension bar
    text('TENSION', 320, 626, 19, '#9fd0f5', 'left', 800);
    ctx.fillStyle = 'rgba(255,255,255,.16)'; roundRect(430, 613, 400, 26, 9); ctx.fill();
    const tcol = G.tension > 0.85 ? '#ff5252' : G.tension > 0.6 ? '#ffb84d' : '#7fd08a';
    ctx.fillStyle = tcol;
    if (G.tension > 0.01) { roundRect(430, 613, 400 * clamp(G.tension, 0, 1), 26, 9); ctx.fill(); }
    ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 2.5;
    ctx.strokeRect(430 + 400 * 0.3, 611, 400 * 0.42, 30);
    text(G.tension >= 1 ? '⚠ LINE ABOUT TO SNAP!' : G.tension < 0.12 ? '⚠ TOO SLACK — REEL!' : '', 850, 626, 20, '#ff7b7b', 'left', 900);
    // progress
    text('LANDED', 320, 664, 19, '#9fd0f5', 'left', 800);
    ctx.fillStyle = 'rgba(255,255,255,.16)'; roundRect(430, 651, 400, 26, 9); ctx.fill();
    ctx.fillStyle = '#5ab0f0';
    if (G.reelProgress > 0.01) { roundRect(430, 651, 400 * G.reelProgress, 26, 9); ctx.fill(); }
    text('HOLD to reel · RELEASE when it runs!', 640, 692, 19, '#cfe9ff', 'center', 700);
  }
}

// ---------------------------------------------------------------- screens
let buttons = [];
function button(x, y, w, h, label, action, opts = {}) {
  const hover = pointer.x >= x && pointer.x <= x + w && pointer.y >= y && pointer.y <= y + h;
  ctx.fillStyle = opts.disabled ? 'rgba(90,110,130,.55)' : hover ? (opts.color || '#ffb84d') : (opts.color || '#f2a541');
  roundRect(x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 2; ctx.stroke();
  text(label, x + w / 2, y + h / 2, opts.size || 27, opts.disabled ? '#c8d4de' : '#26303a', 'center', 900);
  if (!opts.disabled) buttons.push({ x, y, w, h, action });
}
function handleClicks() {
  if (!pressQueued) return;
  for (const b of buttons) {
    if (pointer.x >= b.x && pointer.x <= b.x + b.w && pointer.y >= b.y && pointer.y <= b.y + b.h) {
      sfx.click(); b.action(); return;
    }
  }
}

function drawTitle() {
  drawScene();
  for (const f of G.fishes) drawFish(f);
  ctx.fillStyle = 'rgba(6,18,34,.42)'; ctx.fillRect(0, 0, W, H);
  panel(290, 92, 700, 500, 0.92);
  text('🌙 MOONLIT PIER 🎣', 640, 158, 62, '#ffe9a8', 'center', 900);
  text('7 Days of Fishing', 640, 212, 34, '#9fd0f5', 'center', 800);
  const lines = [
    'Hold & release to cast. Steer the lure to the fish.',
    'When it bites — strike fast! Then fight the tension:',
    'hold to reel, let go when the fish runs, or the line snaps.',
    'Beat each day\'s goal, buy upgrades, fill the collection log,',
    'and on Day 7… the legendary MOON KOI rises.',
  ];
  lines.forEach((l, i) => text(l, 640, 268 + i * 34, 23, '#eaf6ff', 'center', 600));
  button(490, 462, 300, 66, '▶  START FISHING', () => newGame(), { size: 30 });
  text('Space / mouse / touch · C collection log · M mute · ?seed= for seeded runs', 640, 562, 18, '#9fd0f5', 'center', 600);
}

function drawCaught() {
  drawScene();
  for (const f of G.fishes) drawFish(f);
  drawHUD();
  const c = G.lastCatch;
  if (!c) { G.screen = 'play'; return; }
  ctx.fillStyle = 'rgba(6,18,34,.45)'; ctx.fillRect(0, 0, W, H);
  panel(360, 128, 560, 430, 0.95);
  text(c.isNew ? '★ NEW SPECIES! ★' : 'CAUGHT!', 640, 176, 40, '#ffd75e', 'center', 900);
  // big fish portrait
  const portrait = { sp: c.species, x: 640, y: 268, dir: 1, weight: c.weight, phase: G.t * 6, state: 'swim' };
  ctx.save(); ctx.translate(640, 268); ctx.scale(2.1, 2.1); ctx.translate(-640, -268);
  drawFish(portrait); ctx.restore();
  text(c.species.name, 640, 356, 44, RARITY_COLOR[c.species.rarity], 'center', 900);
  text(`${c.species.rarity} · ${c.weight} kg`, 640, 398, 28, '#eaf6ff', 'center', 700);
  text(`+${c.value} pts${c.comboBonus ? `  (combo bonus +${c.comboBonus})` : ''}`, 640, 440, 32, '#7fd08a', 'center', 900);
  if (c.combo >= 2) text(`🔥 Combo ×${c.combo} — keep it going!`, 640, 478, 23, '#ffb84d', 'center', 800);
  button(500, 496, 280, 58, 'KEEP FISHING →', () => { G.screen = 'play'; if (G.timeLeft <= 0) endDay(); }, { size: 26 });
}

function drawShop() {
  drawScene();
  ctx.fillStyle = 'rgba(6,18,34,.55)'; ctx.fillRect(0, 0, W, H);
  panel(140, 70, 1000, 580, 0.95);
  text(`🛒 PIER SHOP — before Day ${G.day + 1}`, 640, 118, 40, '#ffe9a8', 'center', 900);
  text(`🪙 ${G.coins} coins · Score ${G.score}`, 640, 160, 27, '#ffd75e', 'center', 800);
  UPGRADES.forEach((u, i) => {
    const col = i % 3, row = Math.floor(i / 3);
    const x = 180 + col * 320, y = 196 + row * 168;
    const lvl = G.upgrades[u.id];
    const maxed = lvl >= u.max;
    const cost = Math.round(u.base * Math.pow(1.7, lvl));
    ctx.fillStyle = 'rgba(255,255,255,.07)'; roundRect(x, y, 296, 150, 14); ctx.fill();
    ctx.strokeStyle = 'rgba(150,205,255,.3)'; ctx.lineWidth = 2; ctx.stroke();
    text(`${u.icon} ${u.name}`, x + 148, y + 30, 25, '#ffffff', 'center', 900);
    text('●'.repeat(lvl) + '○'.repeat(u.max - lvl), x + 148, y + 60, 22, '#ffd75e', 'center', 800);
    // wrap desc manually at ~30 chars
    const words = u.desc.split(' '); let line = '', ly = y + 88;
    for (const w of words) {
      if ((line + ' ' + w).length > 30) { text(line, x + 148, ly, 18, '#cfe9ff', 'center', 600); ly += 22; line = w; }
      else line = line ? line + ' ' + w : w;
    }
    if (line) text(line, x + 148, ly, 18, '#cfe9ff', 'center', 600);
    button(x + 68, y + 108, 160, 36, maxed ? 'MAXED' : `BUY · ${cost}🪙`, () => {
      if (G.coins >= cost) { G.coins -= cost; G.upgrades[u.id] += 1; sfx.buy(); }
      else { sfx.deny(); say('Not enough coins!', 1.6); }
    }, { size: 20, disabled: maxed || G.coins < cost });
  });
  button(440, 560, 400, 64, `▶  START DAY ${G.day + 1}`, () => startDay(G.day + 1), { size: 30 });
  if (G.messageT > 0) text(G.message, 640, 540, 22, '#ff9d9d', 'center', 800);
}

function drawLog() {
  drawScene();
  ctx.fillStyle = 'rgba(6,18,34,.6)'; ctx.fillRect(0, 0, W, H);
  panel(120, 56, 1040, 608, 0.96);
  const found = Object.keys(G.log).length;
  text(`📖 COLLECTION LOG — ${found} / ${SPECIES.length} species`, 640, 102, 38, '#ffe9a8', 'center', 900);
  SPECIES.forEach((sp, i) => {
    const col = i % 3, row = Math.floor(i / 3);
    const x = 156 + col * 336, y = 140 + row * 112;
    const entry = G.log[sp.id];
    ctx.fillStyle = entry ? 'rgba(255,255,255,.08)' : 'rgba(255,255,255,.03)';
    roundRect(x, y, 312, 98, 12); ctx.fill();
    if (entry) {
      const mini = { sp, x: x + 78, y: y + 40, dir: 1, weight: entry.best, phase: G.t * 5 + i, state: 'swim' };
      drawFish(mini);
      text(sp.name, x + 170, y + 28, 21, RARITY_COLOR[sp.rarity], 'center', 900);
      text(`${sp.rarity} · ×${entry.count}`, x + 170, y + 54, 18, '#eaf6ff', 'center', 700);
      text(`best ${entry.best} kg`, x + 170, y + 78, 18, '#9fd0f5', 'center', 700);
    } else {
      text('? ? ?', x + 156, y + 36, 30, '#5d7d94', 'center', 900);
      text(sp.rarity + ' · not caught yet', x + 156, y + 70, 18, '#5d7d94', 'center', 700);
    }
  });
  button(520, 596, 240, 52, '← BACK', () => { G.screen = G.logReturn || 'play'; }, { size: 24 });
}

function drawDayEnd() {
  drawScene();
  for (const f of G.fishes) drawFish(f);
  ctx.fillStyle = 'rgba(6,18,34,.5)'; ctx.fillRect(0, 0, W, H);
  const r = G.dayResults[G.dayResults.length - 1];
  panel(340, 120, 600, 440, 0.95);
  text(`🌅 DAY ${G.day} DONE`, 640, 182, 48, '#ffe9a8', 'center', 900);
  text(DAY_NAMES[G.day - 1], 640, 232, 28, '#9fd0f5', 'center', 800);
  text(`${r.score} pts`, 640, 302, 64, '#ffffff', 'center', 900);
  text(r.met ? `✅ Goal ${r.goal} beaten!` : `Goal was ${r.goal} — the fish forgive you.`, 640, 356, 27, r.met ? '#7fd08a' : '#ffb84d', 'center', 800);
  const today = G.caught.filter(c => c.day === G.day);
  const best = today.sort((a, b) => b.value - a.value)[0];
  text(`Fish today: ${today.length}${best ? ` · best: ${best.species.name} (${best.weight} kg)` : ''}`, 640, 402, 23, '#eaf6ff', 'center', 700);
  text(`Total score ${G.score} · 🪙 ${G.coins}`, 640, 440, 25, '#ffd75e', 'center', 800);
  button(470, 478, 340, 62, '🛒 VISIT THE SHOP', () => { G.screen = 'shop'; }, { size: 27 });
}

function rankFor(score) {
  if (score >= 3200) return ['🏆 LEGEND OF THE PIER', 'The Moon Koi bows to you.'];
  if (score >= 2200) return ['🥇 MASTER ANGLER', 'Fish whisper your name in fear.'];
  if (score >= 1400) return ['🥈 PIER REGULAR', 'The bucket is heavy, the heart is light.'];
  if (score >= 700) return ['🥉 WEEKEND FISHER', 'A fine week by the water.'];
  return ['🪣 BAIT ENTHUSIAST', 'The fish mostly won. Rematch?'];
}

function drawResults() {
  drawScene();
  for (const f of G.fishes) drawFish(f);
  ctx.fillStyle = 'rgba(6,18,34,.52)'; ctx.fillRect(0, 0, W, H);
  panel(290, 62, 700, 596, 0.96);
  text('🏁 FINAL RESULTS', 640, 116, 50, '#ffe9a8', 'center', 900);
  const [rank, blurb] = rankFor(G.score);
  text(rank, 640, 172, 38, '#ffd75e', 'center', 900);
  text(blurb, 640, 208, 22, '#cfe9ff', 'center', 600);
  text(`SCORE  ${G.score}`, 640, 264, 58, '#ffffff', 'center', 900);
  const goalsMet = G.dayResults.filter(r => r.met).length;
  const biggest = [...G.caught].sort((a, b) => b.weight - a.weight)[0];
  const stats = [
    `Days: 7 · Goals beaten: ${goalsMet} / 7`,
    `Fish caught: ${G.caught.length} · Species found: ${Object.keys(G.log).length} / ${SPECIES.length}`,
    `Best combo: ×${G.bestCombo} · Coins left: ${G.coins}`,
    biggest ? `Biggest catch: ${biggest.species.name}, ${biggest.weight} kg` : 'Biggest catch: —',
  ];
  stats.forEach((s, i) => text(s, 640, 322 + i * 36, 25, '#eaf6ff', 'center', 700));
  // day bars
  G.dayResults.forEach((r, i) => {
    const x = 420 + i * 64, baseY = 540;
    const h = clamp(r.score / 900, 0.04, 1) * 74;
    ctx.fillStyle = r.met ? '#7fd08a' : '#ffb84d';
    roundRect(x, baseY - h, 42, h, 6); ctx.fill();
    text(`D${r.day}`, x + 21, baseY + 16, 17, '#9fd0f5', 'center', 800);
    text(String(r.score), x + 21, baseY - h - 14, 16, '#ffffff', 'center', 800);
  });
  button(490, 584, 300, 60, '↻  FISH AGAIN', () => newGame(), { size: 28 });
}

// ---------------------------------------------------------------- main loop
function draw() {
  buttons = [];
  ctx.save();
  if (G.shake > 0) ctx.translate(rand(-G.shake, G.shake), rand(-G.shake, G.shake));
  if (G.screen === 'title') drawTitle();
  else if (G.screen === 'caught') drawCaught();
  else if (G.screen === 'shop') drawShop();
  else if (G.screen === 'log') drawLog();
  else if (G.screen === 'dayend') drawDayEnd();
  else if (G.screen === 'results') drawResults();
  else {
    drawScene();
    for (const f of G.fishes) drawFish(f);
    drawParticles();
    drawHUD();
    drawPlayUI();
    if (G.paused) {
      ctx.fillStyle = 'rgba(6,18,34,.55)'; ctx.fillRect(0, 0, W, H);
      panel(440, 250, 400, 220, 0.95);
      text('⏸ PAUSED', 640, 318, 46, '#ffe9a8', 'center', 900);
      text('Esc / P to resume · M mute', 640, 372, 23, '#cfe9ff', 'center', 700);
      button(540, 402, 200, 50, 'RESUME', () => { G.paused = false; }, { size: 24 });
    }
  }
  if (G.screen !== 'play') drawParticles();
  ctx.restore();
}

function drawParticles() {
  for (const p of G.particles) {
    ctx.globalAlpha = clamp(1 - p.t / p.life, 0, 1);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const fl of G.floaters) {
    ctx.globalAlpha = clamp(1.4 - fl.t, 0, 1);
    text(fl.text, fl.x, fl.y - fl.t * 44, fl.size, fl.color, 'center', 900);
  }
  ctx.globalAlpha = 1;
}

let lastTs = 0;
function frame(ts) {
  const dt = Math.min(0.05, lastTs ? (ts - lastTs) / 1000 : 0.016);
  lastTs = ts;
  G.t += dt;
  if (G.messageT > 0) G.messageT -= dt;
  if (G.shake > 0) G.shake = Math.max(0, G.shake - dt * 26);
  for (const p of G.particles) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 420 * dt; }
  G.particles = G.particles.filter(p => p.t < p.life);
  for (const r of G.ripples) { r.t += dt; r.r += dt * (r.big ? 66 : 40); }
  G.ripples = G.ripples.filter(r => r.t < 1.4);
  for (const fl of G.floaters) fl.t += dt;
  G.floaters = G.floaters.filter(fl => fl.t < 1.4);
  if (G.screen === 'play' && !G.paused) updatePlay(dt);
  draw();
  if (G.screen !== 'play' || G.paused) handleClicks();
  pressQueued = false;
  releaseQueued = false;
  requestAnimationFrame(frame);
}

function fitCanvas() {
  const scale = Math.min(window.innerWidth / W, window.innerHeight / H);
  canvas.style.width = `${Math.floor(W * scale)}px`;
  canvas.style.height = `${Math.floor(H * scale)}px`;
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

// Screenshot scenes (?shot=title|reel|caught|results) — deterministic poses.
function setupShot() {
  if (!SHOT) { ensureFish(); return; }
  if (SHOT === 'title') {
    G.day = 7; G.weather = WEATHERS[4]; ensureFish();
    spawnFish(SPECIES.find(s => s.id === 'moonkoi')).x = 900;
    G.screen = 'title';
  } else if (SHOT === 'reel') {
    newGame();
    G.day = 3; G.score = 486; G.dayScore = 164; G.coins = 132; G.combo = 3; G.energy = 4;
    G.timeLeft = 47; G.weather = WEATHERS[1];
    const pike = spawnFish(SPECIES.find(s => s.id === 'pike'));
    pike.x = 820; pike.y = 470; pike.homeY = 470; pike.weight = 6.4; pike.state = 'hooked'; pike.dir = 1;
    G.hooked = pike;
    G.lure = { x: 786, y: 464, vx: 0, vy: 0, inWater: true };
    G.phase = 'reel'; G.tension = 0.98; G.reelProgress = 0.62; G.fishRun = 0.4;
    G.screen = 'play';
    say('It\'s a big one — ease off when it runs!', 99);
  } else if (SHOT === 'caught') {
    newGame();
    G.day = 5; G.score = 1230; G.dayScore = 310; G.coins = 210; G.energy = 5; G.timeLeft = 38;
    G.weather = WEATHERS[4];
    const koi = SPECIES.find(s => s.id === 'koi');
    G.lastCatch = { species: koi, weight: 4.2, value: 214, day: 5, combo: 4, comboBonus: 58, isNew: true };
    G.log = { minnow: { count: 4, best: 0.5 }, perch: { count: 3, best: 1.2 }, koi: { count: 1, best: 4.2 } };
    G.messageT = 0;
    G.screen = 'caught';
  } else if (SHOT === 'results') {
    newGame();
    G.day = 7; G.score = 2684; G.coins = 340; G.bestCombo = 6;
    G.weather = WEATHERS[4];
    G.dayResults = DAY_GOALS.map((goal, i) => ({ day: i + 1, goal, score: [112, 186, 264, 301, 512, 588, 721][i], met: i !== 3 }));
    const moon = SPECIES.find(s => s.id === 'moonkoi');
    G.caught = Array.from({ length: 22 }, (_, i) => ({ species: SPECIES[i % 8], weight: 0.4 + i * 0.3, value: 40, day: 1 + (i % 7) }));
    G.caught.push({ species: moon, weight: 11.8, value: 540, day: 7 });
    G.messageT = 0;
    G.log = { minnow: { count: 6, best: 0.5 }, perch: { count: 5, best: 1.3 }, bass: { count: 4, best: 3.9 },
      pike: { count: 2, best: 7.1 }, koi: { count: 1, best: 4.2 }, moonkoi: { count: 1, best: 11.8 },
      trout: { count: 3, best: 2.6 }, catfish: { count: 2, best: 6.2 } };
    ensureFish();
    G.screen = 'results';
  } else {
    ensureFish();
  }
}
setupShot();
window.__moonlitPier = G; // test/debug hook
requestAnimationFrame(frame);
