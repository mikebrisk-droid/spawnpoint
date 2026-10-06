# Spawnpoint — game & preview spec

Spawnpoint is a cinematic homepage: a lone gamer sits in front of a huge curved
wall of glowing screens. Every screen is one of the 48 games in `lib/games.ts`.
Each screen shows a small animated **preview** (a 160×90 pixel-art loop). When a
player picks a screen, the camera pushes into it and the real **game** loads
full-viewport in an iframe.

Each game needs two things:

| Deliverable | Path |
| --- | --- |
| Playable game | `public/games/<id>/index.html` (+ optional `*.js` files in the same folder) |
| Wall preview | `lib/previews/scenes/<id>.ts` (replaces the generated placeholder) |

The catalog entry for your game in `lib/games.ts` gives the title, tagline
(`blurb`), `accent`, `palette`, art direction (`art`), gameplay (`play`) and
`controls`. Match them. The preview and the game should obviously be the same
game: same palette, same sprites, same mood.

**Reference implementation:** `public/games/serpent/index.html` and
`lib/previews/scenes/serpent.ts`. Read both before starting.

## Ground rules

- Only write files you own (the two paths above for your ids). Do **not** edit
  `lib/games.ts`, `lib/previews/engine.ts`, `lib/previews/registry.ts`,
  `public/games/_shared/*`, scripts, or other games. If a shared file has a bug
  or is missing something, work around it and report it in your final message.
- No external assets or network: no images, fonts, audio files, CDNs or
  libraries. Draw everything procedurally (canvas + `g.sprite()` pixel maps) and
  synthesize sound with the runtime.
- Classic `<script>` tags only (no `type="module"`), vanilla ES2020.
- Never call `alert/confirm/prompt`, never navigate, never use `Escape`
  (reserved for exit), `P` (pause) or `M` (mute) unless `typing: true`.
- Original work only: no trademarked names, characters or copied level layouts.
  "Inspired by the genre" is the bar.

## The game

Every game is a single page that calls the shared runtime:

```html
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover,user-scalable=no">
<title>Game Title</title>
</head>
<body>
<script src="../_shared/arcade.js"></script>
<script>
Arcade.run({
  id: "your-id",                 // must match lib/games.ts
  title: "Your Title",
  tagline: "Catalog blurb.",
  accent: "#ff4f7b",             // catalog accent
  width: 320, height: 180,       // logical pixels (16:9). 256×144 … 480×270
  bg: "#05060a",                 // page/letterbox color
  touch: "dpad",                 // "dpad" | "buttons" | "swipe" | "tap" | "pointer"
  touchButtons: [{ id: "a", label: "JUMP" }],
  controls: [["←→", "MOVE"], ["SPACE", "JUMP"]],  // shown on the title screen
  init(g) {},                    // once, before the first frame. Build sprites, state for the title screen.
  start(g) {},                   // every new game (title → play, game over → play)
  update(g, dt) {},              // fixed 1/60 s steps, only while playing
  draw(g, ctx) {},               // every frame in every state; draw the full scene
  attract(g, dt) {},             // optional: animate the title screen (demo/AI play)
  overUpdate(g, dt) {},          // optional: keep effects animating behind the game-over card
  onPause(g) {}, onResume(g) {}, // optional: e.g. suspend scheduled music
});
</script>
</body>
</html>
```

### Runtime reference (`g`)

State & flow
- `g.state` — `"title" | "play" | "pause" | "over"`. The runtime draws the title,
  pause and game-over overlays on top of your `draw()`. In `title`, draw an
  attract version of your game (demo play, idle animation) — it shows behind the
  title card. Set `customTitle: true` / `customOver: true` to draw your own.
- `g.gameOver({ win, message, sub, silent })` — ends the run. Message defaults to
  GAME OVER / YOU WIN!. Saves best score and tells the host.
- `g.score`, `g.addScore(n)`, `g.best` (persisted per game). `hideScore: true`
  hides score lines on the game-over card (board games).
- `g.time` (seconds in this run), `g.clock` (seconds since load), `g.frame`,
  `g.stateTime` (seconds in the current state).
- `g.W`, `g.H`, `g.ctx`, `g.canvas`, `g.isTouch`, `g.gamepad` (connected?).

Input (all devices are merged)
- `g.input.left/right/up/down/a/b/c` — held booleans (`g.input.held(name)` too).
- `g.input.pressed(name)` / `g.input.released(name)` — true for exactly one
  update after the edge. Names: `up down left right a b c start`.
- `g.input.x`, `g.input.y` — −1…1 (analog stick / touch pad, else digital).
- `g.input.keys[code]` — raw held keys (`"Digit1"`, `"KeyQ"`, …).
- Keyboard: arrows/WASD = directions, Space/Z/J = a, X/K/Shift = b, C/L = c,
  Enter = start. Gamepad: d-pad/stick, A = a, X/LB = b, Y/RB = c, Start = pause.
  **Gamepad B is reserved** (pause → exit). `keys: { KeyQ: "a" }` adds mappings.
- `g.pointer` — `{ x, y, down, pressed, released, tap, alt, moved, inside, type }`
  in logical game coordinates. `alt` = right click or touch long-press. The
  press that starts or restarts a run is consumed by that action (it never
  arrives as `pressed`/`tap` in play). `type` updates on pointerdown.
- The canvas is cleared to `bg` every frame before `draw()`.
- Typing games: `typing: true` disables letter mappings and P/M shortcuts;
  `onKey(g, { key, code, repeat })` receives every keydown while playing
  (soft keyboard bridged on touch devices).

Touch (`touch` option, phones/tablets only)
- `"dpad"` — 8-way pad bottom-left + `touchButtons` bottom-right (default `[A]`).
  Add `side: "left"` to a button to anchor it bottom-left instead.
- `"buttons"` — only `touchButtons` (e.g. flippers: left/right sides).
- `"swipe"` — swipes pulse a direction, a tap pulses `a`.
- `"tap"` — touching anywhere holds `a` (one-button games).
- `"pointer"` — no overlay; use `g.pointer` (board games, aiming games).
- A tap anywhere also starts / restarts the game. A pause button is added.

Drawing & juice
- `g.text(str, x, y, { color, scale, align, shadow, outline, outlineWidth, alpha })` — 5×7
  pixel font, top-left anchored, `\n` for lines. `g.textWidth(str, scale)`.
  Glyphs: A–Z 0–9 . , : ; ! ? - + = / \ ' " ( ) [ ] < > * # % & _ $ | and
  `@` (heart) `×` `↑` `↓` `←` `→` `•` `·` `°`. Glyphs are cached per color, so
  text is cheap; prefer a handful of colors over per-frame computed colors.
- `g.sprite(rows, palette)` → cached canvas from a string pixel map;
  `g.drawSprite(img, x, y, { flipX, flipY, rotate, scale })`.
- `g.burst(x, y, { n, color, colors, speed, life, size, gravity, angle, spread, drag })`
  particles (drawn after your `draw()`), `g.shake(px, seconds)`,
  `g.flash(color, seconds, alpha)`, `g.toast(text)`.
- `pixelRatio: 2|3` supersamples the canvas (for smooth lines/rotation; you
  still draw in logical units). `smooth: true` turns off pixelated scaling.

Sound (WebAudio, unlocked on first input; M mutes)
- `g.sfx(name)` — `blip select coin jump shoot hit explode bounce tick power win lose start pause`.
- `g.tone({ freq, to, dur, type, vol, delay })`, `g.noise({ dur, vol, filter, to, delay })`.
- `g.audio` → `{ ctx, out }` for custom scheduling (music). Keep music subtle.

Utilities
- `g.rand(a,b)`, `g.randInt(a,b)`, `g.pick(arr)`, `g.chance(p)`, `g.clamp`,
  `g.lerp`, `g.approach(v, target, d)`, `g.dist`, `g.overlap(a,b)` (x,y,w,h),
  `g.save(key, value)` / `g.load(key, fallback)` (JSON, per game).

Host integration is automatic: `ready` after the first frame, `score` on game
over, Esc / gamepad B / exit button return to the room, the game auto-pauses
when it loses focus.

Trophies: the room awards Bronze for any finished run and Silver / Gold from
the posted `score` and `win` (targets per game in `lib/room/trophy-targets.ts`).
Games with selectable difficulty should pass it on a win —
`g.gameOver({ win: true, level: 2, ... })` (1-based) — so Gold can ask for a
win on a harder level. Keep scores higher-is-better.

### Quality bar

- Fun within 10 seconds, readable goal, ramping difficulty, sessions of a few
  minutes, instant retry loop. Board/puzzle games: pick difficulty at the start
  of the run (a short in-game menu is fine) and use `hideScore` if score is
  meaningless.
- Feels premium: tight controls, easing, screen shake, particles, flashes,
  hit-stop, punchy synthesized sound, satisfying feedback on every action.
- Retro pixel art in the catalog palette; crisp integer positions; a clear HUD.
- Works with keyboard, gamepad, mouse and touch (choose the right `touch` mode).
- 60 fps on a laptop; no growing arrays or leaks; robust against weird input.
- The title screen must look alive (attract mode / animated scene).

## The preview (`lib/previews/scenes/<id>.ts`)

```ts
import { PH, PW, bands, glow, scene, sprite, draw, text } from "../engine.ts";

export default scene({
  setup(rng) {            // once per canvas; seeded rng; pre-render static layers
    return { /* precomputed data, surfaces */ };
  },
  draw(ctx, t, s) {       // paint ALL 160×90 pixels for time t (seconds)
  },
});
```

- Imports must use relative paths with the `.ts` extension and `import type`
  for types (files run under Node's type stripping and in Next.js).
- `draw` must be a pure function of `t` (+ setup state). No `Math.random()` in
  `draw`; use the seeded `rng` in `setup`. Frames may be rendered out of order.
- Use the engine helpers (`lib/previews/engine.ts`): `surface`, `sprite`,
  `draw`, `text` (3×5 font), `bands`, `vgrad`, `ridge`, `skyline`, `glow`,
  `disc`, `ring`, `line`, `poly`, `dither`, `makeStars`/`drawStars`, `rng`,
  `noise1`, `fbm`, `mix`, `shade`, `rgba`, `step`, `frame`, `pingpong`, `pad`.

Art direction — this is what the homepage is made of:
- Screens are ~110–200 CSS px wide on the wall (≈1 screen pixel per preview
  pixel), ~1.3× when focused, and blown up full-screen during the launch
  transition. Design for the thumbnail first.
- Instantly recognizable genre, big shapes, strong silhouettes, high contrast,
  saturated palette colors, one bright focal point (use `glow`).
- Fill the frame with color: the room around the screens is already black, so
  previews that are mostly dark disappear. Serpent is about as dark as it
  should get. Skies, floors, boards and backgrounds should carry color.
- Visible motion at a glance (scrolling, sprites, particles) but not frantic.
  A recorded or simulated "attract mode" (see serpent.ts) is ideal; a scripted
  loop is fine. A tiny HUD (score, lives) sells it.
- Keep key content inside the central 140×80 (edges may be cropped slightly).
- Budget: average draw ≤ 0.6 ms in the renderer output (48 run at once).

## Verify

Run from the repo root (`export PATH="/Users/brisk/.local/opt/node-v24.21.0-darwin-arm64/bin:$PATH"` first).

```bash
# Game: scripted run + screenshots → .render/games/<id>.png (look at it with Read)
node scripts/game-harness.mjs <id> --frames 900 --input "30:Enter,60-120:ArrowRight,130:Space" --shots 1,60,300,900
node scripts/game-harness.mjs <id> --frames 900 --input "30:click@160/90,80:drag@40/40>200/120"
# Robustness: must pass with zero errors (try a few seeds, and --touch)
node scripts/game-harness.mjs <id> --frames 4000 --fuzz --seed 2
node scripts/game-harness.mjs <id> --frames 2000 --fuzz --touch --seed 5

# Preview: contact sheet → .render/previews/<id>.png (+ _wall.png at wall scale)
node scripts/render-previews.ts <id>
node scripts/render-previews.ts <id> --times 0,0.5,1,1.5,2,2.5

# Type-check your preview
npx tsc --noEmit --strict --skipLibCheck --target es2020 --module esnext \
  --moduleResolution bundler --allowImportingTsExtensions --lib es2020,dom \
  lib/previews/scenes/<id>.ts
```

The harness is headless (fake DOM + real canvas, virtual time). Look at the
screenshots: check the title screen, real gameplay mid-run, and the game-over
card. Iterate until both the game and the preview look great.
