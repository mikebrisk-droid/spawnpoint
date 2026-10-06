import { GAME_BY_ID } from "../games.ts";
import { PH, PW, bands, glow, mix, rect, scene, shade, text } from "./engine.ts";

function bounce(v: number, max: number): number {
  const p = ((v % (max * 2)) + max * 2) % (max * 2);
  return p > max ? max * 2 - p : p;
}

/** Generic attract screen in a game's palette, used until a real preview exists. */
export function placeholder(id: string) {
  const g = GAME_BY_ID[id];
  const pal = g.palette;
  return scene({
    setup: (r) => ({
      blocks: Array.from({ length: 9 }, () => ({
        x: r() * PW,
        y: r() * PH,
        vx: (r() - 0.5) * 50,
        vy: (r() - 0.5) * 36,
        c: pal[2 + Math.floor(r() * (pal.length - 2))],
        s: 3 + Math.floor(r() * 6),
      })),
    }),
    draw(ctx, t, s) {
      bands(ctx, 0, 0, PW, PH, [pal[0], mix(pal[0], pal[1], 0.5), pal[1], mix(pal[1], pal[2], 0.35)]);
      for (const b of s.blocks) {
        rect(ctx, bounce(b.x + b.vx * t, PW - b.s), bounce(b.y + b.vy * t, PH - b.s), b.s, b.s, b.c);
      }
      glow(ctx, PW / 2, PH / 2, 60, g.accent, 0.25);
      text(ctx, g.title.toUpperCase(), PW / 2, 34, "#ffffff", 2, "center", shade(pal[0], -0.5));
      if (Math.floor(t * 2) % 2 === 0) text(ctx, "PRESS START", PW / 2, 58, g.accent, 1, "center");
    },
  });
}
