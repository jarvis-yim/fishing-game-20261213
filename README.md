# Moonlit Pier — 7 Days of Fishing

[![make.fun bounty](https://make.fun/badge/best-fishing-game-20261213-1200.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200)
[![rank](https://make.fun/badge/best-fishing-game-20261213-1200/jarvis-yim/fishing-game-20261213/rank.svg)](https://make.fun/c/best-fishing-game-20261213-1200)
[![reward](https://make.fun/badge/best-fishing-game-20261213-1200/jarvis-yim/fishing-game-20261213/reward.svg)](https://make.fun/c/best-fishing-game-20261213-1200)

An entry for the make.fun bounty
[Make the best fishing game](https://make.fun/c/best-fishing-game-20261213-1200)
([bounty page](https://make.fun/bounty/best-fishing-game-20261213-1200)).

A little cat angler, a wooden pier, and seven days to become a legend.
Charge your cast, steer the lure through shallows, midwater and the deep,
strike the instant a fish bites, then fight it on the line: hold to reel,
let go when it runs, and never let the tension max out — or the line snaps
and you lose energy. Beat each day's points goal, spend your coins in the
pier shop, fill the collection log, and on Day 7 the legendary Moon Koi
rises under a golden dusk.

![Reeling in a pike](screenshots/2-reel.jpg)

## How to play

- **Cast:** hold **Space** / mouse / touch to charge, release to throw.
  Releasing in the white sweet-spot zone lands you over the deep spots.
- **Lure:** steer depth with **W/S** (or ↑/↓, or hold the mouse where you
  want the lure). Different species live at different depths — minnows up
  top, catfish and sturgeon in the deep. Click to reel back in and recast.
- **Bite:** when **🎣 BITE!** flashes you have under a second — press Space
  or click to hook it. Strike early for a *Perfect Hook* head start.
- **Fight:** **hold** to reel, **release** when the fish runs. Tension in
  the green zone is safe; pinned at max the line snaps (−1 energy), and
  too slack for too long lets the fish shake free.
- **Days:** 7 days, escalating goals (80 → 900 pts), 5 energy and a day
  clock. Weather changes daily — rain wakes the fish, wind shoves your
  cast, fog hides everything, golden dusk is a feeding frenzy.
- **Shop:** between days buy a carbon rod, braided line, glow lure, magic
  bait, lucky boots and a pocket sonar with the coins your catch earns.
- **Collection:** 12 species from Silver Minnow to the legendary Moon Koi,
  tracked in the log (**C**). Consecutive catches build a combo bonus.
- **Keys:** Space cast/hook/reel, W/S lure depth, C log, M mute,
  Esc/P pause. Mouse and touch work everywhere too.
- Sound is synthesized with WebAudio — no audio files. The whole game is
  static HTML/CSS/JS with no network requests and no external assets.
  Add `?seed=12345` for a reproducible run.

## Run it

```sh
node serve.ts        # then open http://localhost:8080
```

Or open `game/index.html` through any static file server. To build the
make.fun hand-in dossier:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Layout

- `game/` — the static game (`index.html` + `src/main.js`, `src/data.js`,
  `src/audio.js`)
- `main.ts` — copies `game/` + `screenshots/` to the output dir and writes
  `dossier.json` via the vendored make.fun library
- `vendor/makefun-game.ts` — make.fun's dossier library (unmodified)
- `screenshots/` — gameplay screenshots
