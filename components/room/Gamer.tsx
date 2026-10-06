"use client";

import { memo } from "react";

/**
 * The lone player, seen from behind: gaming chair, headset, a tower PC and a
 * speaker on the floor beside them. Drawn in a 300×300 box whose floor
 * contact point (the chair hub) is GAMER_BOX.footX / footY; the engine
 * projects that point into the room and scales the whole figure.
 */
export const GAMER_BOX = { w: 300, h: 300, footX: 120, footY: 282, figureH: 276 };

// Silhouette parts (shared by the DOM figure and the reflection mask).
const BODY = [
  // chair back with shoulder wings
  "M84 34 Q120 25 156 34 L160 58 Q178 64 179 82 L171 122 L174 196 L66 196 L69 122 L61 82 Q62 64 80 58 Z",
  // shoulders and arms resting on the armrests
  "M78 66 C60 68 49 80 46 98 L40 134 Q40 143 50 143 L67 143 L71 108 Z",
  "M162 66 C180 68 191 80 194 98 L200 134 Q200 143 190 143 L173 143 L169 108 Z",
  // seat
  "M48 190 Q120 181 192 190 L188 207 Q120 201 52 207 Z",
  // gas lift
  "M115 205 L125 205 L125 276 L115 276 Z",
  // star base
  "M120 271 L62 284 L58 289 L66 290 L120 279 L174 290 L182 289 L178 284 Z",
  "M114 276 L92 266 L88 268 L112 281 Z",
  "M126 276 L148 266 L152 268 L128 281 Z",
  "M117 279 L115 294 L125 294 L123 279 Z",
];
const CIRCLES: [number, number, number][] = [
  [120, 30, 18], // head
  [62, 290, 4.5],
  [178, 290, 4.5],
  [120, 295, 4.5],
  [90, 269, 3.5],
  [150, 269, 3.5],
  [120, 276, 7],
];
const RECTS: [number, number, number, number, number][] = [
  [42, 147, 8, 46, 2], // armrest posts
  [190, 147, 8, 46, 2],
  [28, 138, 34, 10, 4], // armrest pads
  [178, 138, 34, 10, 4],
  [92, 21, 11, 19, 4], // ear cups
  [137, 21, 11, 19, 4],
  [214, 212, 28, 72, 2], // tower
  [250, 238, 20, 46, 2], // speaker
];
const HEADBAND = "M97 31 Q97 5 120 5 Q143 5 143 31";

function silhouetteMarkup(fill: string): string {
  return [
    ...BODY.map((d) => `<path d="${d}" fill="${fill}"/>`),
    ...CIRCLES.map(([cx, cy, r]) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"/>`),
    ...RECTS.map(([x, y, w, h, r]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`),
    `<path d="${HEADBAND}" fill="none" stroke="${fill}" stroke-width="5" stroke-linecap="round"/>`,
  ].join("");
}

/** Solid silhouette as an image, used to cut the gamer's shape out of the floor reflection. */
export function gamerMaskSrc(): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${GAMER_BOX.w}" height="${GAMER_BOX.h}" viewBox="0 0 ${GAMER_BOX.w} ${GAMER_BOX.h}">${silhouetteMarkup("#000")}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function Shapes({ fill }: { fill: string }) {
  return (
    <>
      {BODY.map((d) => (
        <path key={d} d={d} fill={fill} />
      ))}
      {CIRCLES.map(([cx, cy, r]) => (
        <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} fill={fill} />
      ))}
      {RECTS.map(([x, y, w, h, r]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width={w} height={h} rx={r} fill={fill} />
      ))}
      <path d={HEADBAND} fill="none" stroke={fill} strokeWidth={5} strokeLinecap="round" />
    </>
  );
}

function GamerImpl() {
  return (
    <svg
      className="gamer__svg"
      width={GAMER_BOX.w}
      height={GAMER_BOX.h}
      viewBox={`0 0 ${GAMER_BOX.w} ${GAMER_BOX.h}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="gm-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#17181e" />
          <stop offset="0.45" stopColor="#0b0c10" />
          <stop offset="1" stopColor="#040405" />
        </linearGradient>
        <radialGradient id="gm-rug" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#15151b" />
          <stop offset="0.8" stopColor="#0c0c10" />
          <stop offset="1" stopColor="#0c0c10" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="gm-rim-fade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" />
          <stop offset="0.36" stopColor="#fff" stopOpacity="0.55" />
          <stop offset="0.62" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <mask id="gm-rim-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="300" height="300">
          <rect width="300" height="300" fill="url(#gm-rim-fade)" />
        </mask>
      </defs>

      {/* rug */}
      <ellipse cx="120" cy="287" rx="122" ry="12" fill="url(#gm-rug)" />
      <ellipse cx="120" cy="287" rx="106" ry="9" fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="1" />

      <g className="gamer__body">
        <Shapes fill="url(#gm-fill)" />
      </g>

      {/* screen light catching the top edges */}
      <g className="gamer__rim" mask="url(#gm-rim-mask)">
        <circle cx="120" cy="30" r="18" fill="none" strokeWidth="1.4" />
        <path d={HEADBAND} fill="none" strokeWidth="1.6" />
        <path d={BODY[0]} fill="none" strokeWidth="1.2" />
        <path d={BODY[1]} fill="none" strokeWidth="1.2" />
        <path d={BODY[2]} fill="none" strokeWidth="1.2" />
        <rect x="28" y="138" width="34" height="10" rx="4" fill="none" strokeWidth="1" />
        <rect x="178" y="138" width="34" height="10" rx="4" fill="none" strokeWidth="1" />
        <rect x="214" y="212" width="28" height="72" rx="2" fill="none" strokeWidth="1" />
      </g>

      {/* tower RGB strip + status LEDs */}
      <rect className="gamer__led" x="237" y="219" width="2" height="58" rx="1" />
      <circle cx="220" cy="219" r="1.2" fill="#7cffb2" opacity="0.8" />
      <circle cx="255" cy="244" r="1" fill="#ffb36b" opacity="0.7" />
      <circle cx="260" cy="268" r="5.5" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
    </svg>
  );
}

export const Gamer = memo(GamerImpl);
