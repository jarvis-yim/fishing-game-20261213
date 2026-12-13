// Moonlit Pier — species, weather and shop data.

export const SPECIES = [
  { id: 'minnow',   name: 'Silver Minnow',  rarity: 'Common',    zone: [0.05, 0.35], wMin: 0.1, wMax: 0.6,  value: 6,   fight: 0.35, speed: 46, body: '#c9d6df', fin: '#7f97a8', stripe: '#eef6fb', shape: 'slim' },
  { id: 'perch',    name: 'Sun Perch',      rarity: 'Common',    zone: [0.15, 0.5],  wMin: 0.3, wMax: 1.4,  value: 12,  fight: 0.5,  speed: 40, body: '#e8b64c', fin: '#c47b2d', stripe: '#7a4a1e', shape: 'round' },
  { id: 'bluegill', name: 'Bluegill',       rarity: 'Common',    zone: [0.1, 0.45],  wMin: 0.2, wMax: 1.1,  value: 14,  fight: 0.55, speed: 38, body: '#5b8fc9', fin: '#2f5d8f', stripe: '#173a5e', shape: 'round' },
  { id: 'trout',    name: 'Rainbow Trout',  rarity: 'Uncommon',  zone: [0.3, 0.65],  wMin: 0.6, wMax: 3.2,  value: 30,  fight: 0.8,  speed: 62, body: '#7fb3a3', fin: '#d97b8f', stripe: '#e58aa5', shape: 'slim' },
  { id: 'bass',     name: 'Largemouth Bass',rarity: 'Uncommon',  zone: [0.25, 0.6],  wMin: 0.8, wMax: 4.5,  value: 38,  fight: 0.95, speed: 52, body: '#6d9c59', fin: '#3f6631', stripe: '#24401c', shape: 'bass' },
  { id: 'catfish',  name: 'Mud Catfish',    rarity: 'Uncommon',  zone: [0.65, 0.98], wMin: 1.5, wMax: 8.0,  value: 45,  fight: 1.0,  speed: 30, body: '#6b6f7a', fin: '#3c4048', stripe: '#2b2e35', shape: 'cat' },
  { id: 'pike',     name: 'Northern Pike',  rarity: 'Rare',      zone: [0.35, 0.75], wMin: 2.0, wMax: 9.0,  value: 80,  fight: 1.3,  speed: 78, body: '#4e7d5a', fin: '#2c4f38', stripe: '#cfe3b8', shape: 'pike' },
  { id: 'koi',      name: 'Golden Koi',     rarity: 'Rare',      zone: [0.2, 0.55],  wMin: 1.0, wMax: 5.0,  value: 120, fight: 1.15, speed: 48, body: '#f2a541', fin: '#fff3d6', stripe: '#ffffff', shape: 'koi' },
  { id: 'eel',      name: 'Glass Eel',      rarity: 'Rare',      zone: [0.7, 1.0],   wMin: 0.5, wMax: 2.5,  value: 95,  fight: 1.25, speed: 70, body: '#a8d8d0', fin: '#5fa8a0', stripe: '#e6fff9', shape: 'eel' },
  { id: 'sturgeon', name: 'Ancient Sturgeon', rarity: 'Epic',    zone: [0.75, 1.0],  wMin: 8.0, wMax: 30.0, value: 220, fight: 1.7,  speed: 34, body: '#8a8f7d', fin: '#565b4a', stripe: '#d8dcc8', shape: 'pike' },
  { id: 'axolotl',  name: 'Moon Axolotl',   rarity: 'Epic',      zone: [0.55, 0.9],  wMin: 0.3, wMax: 1.2,  value: 260, fight: 0.9,  speed: 36, body: '#f4b8c9', fin: '#e57fa0', stripe: '#fff0f5', shape: 'cat' },
  { id: 'moonkoi',  name: 'MOON KOI',       rarity: 'Legendary', zone: [0.4, 0.8],   wMin: 6.0, wMax: 14.0, value: 600, fight: 2.1,  speed: 66, body: '#f6ead2', fin: '#c9a6e8', stripe: '#8a5fd6', shape: 'koi' },
];

export const RARITY_COLOR = {
  Common: '#b8c7d4', Uncommon: '#7fd08a', Rare: '#5ab0f0',
  Epic: '#c792ea', Legendary: '#ffd75e',
};

export const WEATHERS = [
  { id: 'sunny', name: 'Sunny',  bite: 1.0,  drift: 0,   note: 'Calm water, honest fish.' },
  { id: 'rain',  name: 'Rain',   bite: 1.35, drift: 6,   note: 'Rain wakes the fish up: +35% bites.' },
  { id: 'wind',  name: 'Windy',  bite: 0.9,  drift: 42,  note: 'Wind pushes your cast sideways.' },
  { id: 'fog',   name: 'Fog',    bite: 1.15, drift: 0,   note: 'Fog hides fish — trust the ripples.' },
  { id: 'dusk',  name: 'Golden Dusk', bite: 1.25, drift: 0, note: 'Dusk feeding frenzy: +25% bites.' },
];

export const UPGRADES = [
  { id: 'rod',   name: 'Carbon Rod',   icon: '🎣', max: 3, base: 60,  desc: 'Reel faster, tension builds slower.' },
  { id: 'line',  name: 'Braided Line', icon: '🧵', max: 3, base: 50,  desc: 'Line survives high tension longer.' },
  { id: 'lure',  name: 'Glow Lure',    icon: '✨', max: 3, base: 45,  desc: 'Fish notice your lure from farther.' },
  { id: 'bait',  name: 'Magic Bait',   icon: '🪱', max: 3, base: 55,  desc: 'Rarer fish show up more often.' },
  { id: 'boots', name: 'Lucky Boots',  icon: '🥾', max: 3, base: 40,  desc: '+15s of fishing time every day.' },
  { id: 'sonar', name: 'Pocket Sonar', icon: '📡', max: 1, base: 90,  desc: 'See fish names through the water.' },
];

export const DAY_GOALS = [80, 140, 220, 320, 450, 620, 900];
export const DAY_NAMES = ['First Cast', 'Perch Parade', 'Deep Water', 'Rain Check', 'The Pike Hour', 'Fog & Fortune', 'The Moon Koi'];
