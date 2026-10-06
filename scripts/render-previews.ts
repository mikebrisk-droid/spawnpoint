/**
 * Render wall previews to PNG contact sheets for visual review.
 *
 *   node scripts/render-previews.ts                 # every game
 *   node scripts/render-previews.ts serpent golazo  # selected games
 *   node scripts/render-previews.ts serpent --times 0,0.5,1,1.5,2
 *
 * Output (gitignored):
 *   .render/previews/<id>.png   4 frames at 3× (what a focused screen looks like)
 *   .render/previews/_wall.png  every selected game at 1× and t=1.3s (wall scale)
 */
import { createCanvas } from "@napi-rs/canvas";
import { mkdirSync, writeFileSync } from "node:fs";
import { GAMES } from "../lib/games.ts";
import { PH, PW, hash, rng, setCanvasFactory, type Surface } from "../lib/previews/engine.ts";
import { SCENES } from "../lib/previews/registry.ts";

setCanvasFactory((w, h) => createCanvas(w, h) as unknown as Surface);

const argv = process.argv.slice(2);
let times = [0, 0.7, 1.9, 3.4];
const ids: string[] = [];
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === "--times") times = argv[++i].split(",").map(Number);
  else if (argv[i] !== "all") ids.push(argv[i]);
}
const list = ids.length ? ids : GAMES.map((g) => g.id);
const OUT = ".render/previews";
mkdirSync(OUT, { recursive: true });

const SCALE = 3;
const GAP = 6;

function renderFrame(id: string, t: number, state: unknown) {
  const c = createCanvas(PW, PH);
  const ctx = c.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = "#ff00ff"; // anything left magenta was not painted by the scene
  ctx.fillRect(0, 0, PW, PH);
  SCENES[id].draw(ctx as unknown as CanvasRenderingContext2D, t, state);
  return c;
}

const wallCols = Math.min(8, list.length);
const wallRows = Math.ceil(list.length / wallCols);
const wall = createCanvas(wallCols * (PW + 4) + 4, wallRows * (PH + 4) + 4);
const wctx = wall.getContext("2d");
wctx.fillStyle = "#050506";
wctx.fillRect(0, 0, wall.width, wall.height);

let failed = 0;
list.forEach((id, n) => {
  const sc = SCENES[id];
  if (!sc) {
    console.error(`✗ ${id}: no scene registered`);
    failed++;
    return;
  }
  try {
    const t0 = performance.now();
    const state = sc.setup ? sc.setup(rng(hash(id))) : undefined;
    const sheet = createCanvas(times.length * (PW * SCALE + GAP) - GAP, PH * SCALE);
    const sctx = sheet.getContext("2d");
    sctx.imageSmoothingEnabled = false;
    sctx.fillStyle = "#050506";
    sctx.fillRect(0, 0, sheet.width, sheet.height);
    let drawMs = 0;
    times.forEach((t, i) => {
      const d0 = performance.now();
      const f = renderFrame(id, t, state);
      drawMs += performance.now() - d0;
      sctx.drawImage(f, i * (PW * SCALE + GAP), 0, PW * SCALE, PH * SCALE);
    });
    writeFileSync(`${OUT}/${id}.png`, sheet.toBuffer("image/png"));
    const f = renderFrame(id, 1.3, state);
    wctx.drawImage(f, 4 + (n % wallCols) * (PW + 4), 4 + Math.floor(n / wallCols) * (PH + 4));
    console.log(
      `✓ ${id.padEnd(16)} setup+draw ${(performance.now() - t0).toFixed(1)}ms  avg frame ${(drawMs / times.length).toFixed(2)}ms`,
    );
  } catch (err) {
    failed++;
    console.error(`✗ ${id}:`, err);
  }
});

writeFileSync(`${OUT}/_wall.png`, wall.toBuffer("image/png"));
console.log(`\nWrote ${OUT}/<id>.png and ${OUT}/_wall.png`);
if (failed) process.exit(1);
