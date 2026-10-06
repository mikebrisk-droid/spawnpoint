import {
  PH,
  PW,
  glow,
  mix,
  pad,
  px,
  rect,
  rgba,
  scene,
  surface,
  text,
  type Rng,
} from "../engine.ts";

// Attract mode: an AI plays a real game of Serpent during setup; draw() just
// replays the recorded steps, so frames are a pure function of t.

const C = 8; // cell size in px
const COLS = 20;
const ROWS = 10;
const TOP = 10; // HUD strip
const STEPS = 1400;
const SPS = 8; // steps per second

const CHECK_A = "#0b3322";
const CHECK_B = "#0e3c28";
const HEAD = "#eafff3";
const BODY = "#5dffa8";
const TAIL = "#138a4a";
const APPLE = "#ff4d6d";

function neighbours(c: number, dirFirst: number): number[] {
  const x = c % COLS;
  const y = (c / COLS) | 0;
  const out: number[] = [];
  const all = [
    [x + 1, y],
    [x, y + 1],
    [x - 1, y],
    [x, y - 1],
  ];
  // Prefer continuing straight so paths look like a human steering.
  const order = [dirFirst, (dirFirst + 1) % 4, (dirFirst + 3) % 4, (dirFirst + 2) % 4];
  for (const d of order) {
    const [nx, ny] = all[d];
    if (nx >= 0 && nx < COLS && ny >= 0 && ny < ROWS) out.push(ny * COLS + nx);
  }
  return out;
}

function dirOf(from: number, to: number): number {
  const d = to - from;
  return d === 1 ? 0 : d === COLS ? 1 : d === -1 ? 2 : 3;
}

function simulate(r: Rng) {
  const N = COLS * ROWS;
  const snaps: Int16Array[] = [];
  const apples = new Int16Array(STEPS);
  const lastEat = new Int16Array(STEPS);
  const started = new Int16Array(STEPS);

  let body: number[] = [];
  let apple = 0;
  let eat = -100;
  let start = 0;
  let dir = 0;
  const blocked = new Uint8Array(N);
  const prev = new Int16Array(N);

  const spawn = () => {
    let c = 0;
    do c = Math.floor(r() * N);
    while (body.includes(c));
    return c;
  };
  const reset = (s: number) => {
    const y = 2 + Math.floor(r() * 6);
    const x = 6 + Math.floor(r() * 4);
    body = [0, 1, 2, 3, 4, 5].map((i) => y * COLS + x - i);
    dir = 0;
    apple = spawn();
    start = s;
    eat = -100;
  };
  const freeArea = (from: number) => {
    const seen = new Uint8Array(N);
    const q = [from];
    seen[from] = 1;
    for (let i = 0; i < q.length; i++) {
      for (const n of neighbours(q[i], 0)) {
        if (!seen[n] && !blocked[n]) {
          seen[n] = 1;
          q.push(n);
        }
      }
    }
    return q.length;
  };

  reset(0);
  for (let s = 0; s < STEPS; s++) {
    blocked.fill(0);
    for (let i = 0; i < body.length - 1; i++) blocked[body[i]] = 1;
    const head = body[0];

    prev.fill(-1);
    prev[head] = head;
    const q = [head];
    let found = false;
    for (let i = 0; i < q.length && !found; i++) {
      const c = q[i];
      const d = c === head ? dir : dirOf(prev[c], c);
      for (const n of neighbours(c, d)) {
        if (prev[n] !== -1 || blocked[n]) continue;
        prev[n] = c;
        if (n === apple) {
          found = true;
          break;
        }
        q.push(n);
      }
    }

    let next = -1;
    if (found) {
      let c = apple;
      while (prev[c] !== head) c = prev[c];
      // Don't take the apple path if it walks us into a pocket.
      if (freeArea(c) > body.length + 2) next = c;
    }
    if (next === -1) {
      let best = 0;
      for (const n of neighbours(head, dir)) {
        if (blocked[n]) continue;
        const a = freeArea(n);
        if (a > best) {
          best = a;
          next = n;
        }
      }
    }

    if (next === -1) {
      reset(s);
    } else {
      dir = dirOf(head, next);
      body.unshift(next);
      if (next === apple) {
        eat = s;
        if (body.length > 26) reset(s + 1);
        else apple = spawn();
      } else {
        body.pop();
      }
    }

    snaps.push(Int16Array.from(body));
    apples[s] = apple;
    lastEat[s] = eat;
    started[s] = start;
  }
  return { snaps, apples, lastEat, started };
}

export default scene({
  setup(r) {
    const sim = simulate(r);
    const board = surface(PW, PH, (ctx) => {
      for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) rect(ctx, x * C, TOP + y * C, C, C, (x + y) & 1 ? CHECK_B : CHECK_A);
      }
      rect(ctx, 0, 0, PW, TOP, "#03140d");
      rect(ctx, 0, TOP - 1, PW, 1, "#1f7a4d");
    });
    const vignette = surface(PW, PH, (ctx) => {
      const g = ctx.createRadialGradient(PW / 2, PH / 2, 30, PW / 2, PH / 2, 100);
      g.addColorStop(0, "rgba(0,0,0,0)");
      g.addColorStop(1, "rgba(0,0,0,0.55)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, PW, PH);
    });
    return { ...sim, board, vignette };
  },

  draw(ctx, t, s) {
    const step = Math.floor(t * SPS) % STEPS;
    const body = s.snaps[step];
    const apple = s.apples[step];
    const sinceEat = step - s.lastEat[step];
    const sinceStart = step - s.started[step];

    ctx.drawImage(s.board, 0, 0);

    const cx = (c: number) => (c % COLS) * C;
    const cy = (c: number) => TOP + ((c / COLS) | 0) * C;

    // Apple with a pulsing halo.
    const ax = cx(apple);
    const ay = cy(apple);
    glow(ctx, ax + 4, ay + 4, 13 + Math.sin(t * 6) * 2, APPLE, 0.55);
    rect(ctx, ax + 1, ay + 2, 6, 5, APPLE);
    rect(ctx, ax + 2, ay + 1, 4, 7, APPLE);
    rect(ctx, ax + 5, ay + 5, 2, 2, "#c22848");
    px(ctx, ax + 2, ay + 3, "#ffd1da");
    px(ctx, ax + 3, ay + 2, "#ffd1da");
    rect(ctx, ax + 4, ay - 1, 1, 2, "#5a3a1e");
    rect(ctx, ax + 5, ay - 1, 2, 1, "#7dff8a");

    // Body: head → tail gradient, connectors between neighbours, bevel shading.
    const n = body.length;
    for (let i = n - 1; i >= 0; i--) {
      const c = body[i];
      const k = i / Math.max(1, n - 1);
      const col = i === 0 ? HEAD : mix(BODY, TAIL, k);
      const dark = mix(col, "#03140d", 0.35);
      const x = cx(c) + 1;
      const y = cy(c) + 1;
      rect(ctx, x, y, 6, 6, col);
      rect(ctx, x, y + 5, 6, 1, dark);
      rect(ctx, x + 5, y, 1, 6, dark);
      if (i < n - 1) {
        const d = body[i + 1] - c;
        if (d === 1) rect(ctx, x + 6, y, 2, 5, col);
        else if (d === -1) rect(ctx, x - 2, y, 2, 5, col);
        else if (d === COLS) rect(ctx, x, y + 6, 5, 2, col);
        else if (d === -COLS) rect(ctx, x, y - 2, 5, 2, col);
      }
      if (i > 0 && i % 2 === 0) px(ctx, x + 1, y + 1, rgba("#ffffff", 0.5));
    }

    // Head: eyes look where we're going.
    const h = body[0];
    const hx = cx(h) + 1;
    const hy = cy(h) + 1;
    const d = n > 1 ? h - body[1] : 1;
    glow(ctx, hx + 3, hy + 3, 18, "#4dff9a", 0.4);
    const eye = "#03140d";
    if (d === 1) (rect(ctx, hx + 3, hy + 1, 2, 1, eye), rect(ctx, hx + 3, hy + 4, 2, 1, eye));
    else if (d === -1) (rect(ctx, hx + 1, hy + 1, 2, 1, eye), rect(ctx, hx + 1, hy + 4, 2, 1, eye));
    else if (d === COLS) (rect(ctx, hx + 1, hy + 3, 1, 2, eye), rect(ctx, hx + 4, hy + 3, 1, 2, eye));
    else (rect(ctx, hx + 1, hy + 1, 1, 2, eye), rect(ctx, hx + 4, hy + 1, 1, 2, eye));

    // Bite burst.
    if (sinceEat >= 0 && sinceEat < 5) {
      const r = 5 + sinceEat * 4;
      const a = 1 - sinceEat / 5;
      for (let i = 0; i < 10; i++) {
        const ang = (i / 10) * Math.PI * 2 + sinceEat * 0.3;
        rect(ctx, hx + 3 + Math.cos(ang) * r, hy + 3 + Math.sin(ang) * r, 1, 1, rgba("#ffd1da", a));
      }
      glow(ctx, hx + 3, hy + 3, 20, "#ff9db0", 0.35 * a);
    }

    // HUD.
    const score = Math.max(0, n - 6) * 10;
    text(ctx, "SCORE " + pad(score, 4), 3, 2, "#b6ffd8");
    text(ctx, "HI 2210", PW - 3, 2, "#2bd97c", 1, "right");
    if (sinceStart < 14 && Math.floor(t * 6) % 2 === 0) {
      text(ctx, "READY!", PW / 2, TOP + 33, "#ffffff", 2, "center", "#03140d");
    }

    ctx.drawImage(s.vignette, 0, 0);
  },
});
