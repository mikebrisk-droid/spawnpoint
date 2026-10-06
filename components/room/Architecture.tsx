"use client";

import { memo, type CSSProperties } from "react";
import type { Viewport } from "@/lib/room/config";
import type { WallLayout } from "@/lib/room/layout";

/**
 * Static room architecture, built from flat CSS 3D planes in the same stage
 * as the screens so it moves correctly with the camera. Everything here dims
 * with the inherited `--room` custom property (see .arch in globals.css).
 */

const DEG = Math.PI / 180;

function onCylinder(theta: number, r: number, y: number, w: number, h: number): CSSProperties {
  return {
    width: w,
    height: h,
    left: -w / 2,
    top: -h / 2,
    transform: `translate3d(${(r * Math.sin(theta)).toFixed(2)}px, ${y.toFixed(2)}px, ${(-r * Math.cos(theta)).toFixed(2)}px) rotateY(${(-theta).toFixed(5)}rad)`,
  };
}

function horizontal(y: number, z: number, w: number, d: number, facingUp: boolean): CSSProperties {
  return {
    width: w,
    height: d,
    left: -w / 2,
    top: -d / 2,
    transform: `translate3d(0px, ${y.toFixed(2)}px, ${z.toFixed(2)}px) rotateX(${facingUp ? 90 : -90}deg)`,
  };
}

/** Evenly split [a, b] (radians) into n segments on radius r. */
function segments(a: number, b: number, n: number, r: number) {
  const per = (b - a) / n;
  return Array.from({ length: n }, (_, i) => ({
    theta: a + per * (i + 0.5),
    w: 2 * r * Math.sin(per / 2) + 1.5,
  }));
}

// ----------------------------------------------------------------- figurines

const FIGURES = [
  // knight with sword
  "M18 4 Q24 2 28 6 L28 13 L24 15 L31 18 Q34 26 32 34 L30 34 L29 46 L33 58 L13 58 L17 46 L16 34 L14 34 Q12 26 15 18 L22 15 L18 13 Z M35 22 L37 22 L37 50 L35 50 Z",
  // robot
  "M15 10 L31 10 L31 22 L15 22 Z M22 3 L24 3 L24 10 L22 10 Z M11 24 L35 24 L35 42 L11 42 Z M5 25 L10 25 L10 40 L5 40 Z M36 25 L41 25 L41 40 L36 40 Z M14 43 L20 43 L20 58 L14 58 Z M26 43 L32 43 L32 58 L26 58 Z",
  // mech
  "M17 6 L29 6 L31 14 L15 14 Z M6 15 L40 15 L37 30 L9 30 Z M14 31 L32 31 L30 40 L16 40 Z M13 41 L21 41 L19 58 L10 58 Z M25 41 L33 41 L36 58 L27 58 Z",
  // winged creature
  "M23 8 Q27 9 27 14 L25 18 Q36 10 44 14 Q36 18 34 26 Q30 24 27 27 L29 40 L33 58 L13 58 L17 40 L19 27 Q16 24 12 26 Q10 18 2 14 Q10 10 21 18 L19 14 Q19 9 23 8 Z",
  // trophy
  "M11 6 L35 6 L35 10 L41 10 Q41 22 32 24 Q30 32 25 34 L25 46 L32 50 L32 58 L14 58 L14 50 L21 46 L21 34 Q16 32 14 24 Q5 22 5 10 L11 10 Z",
  // helmet on a stand
  "M10 22 Q10 6 23 6 Q36 6 36 22 L36 30 L28 30 L28 24 L18 24 L18 30 L10 30 Z M21 31 L25 31 L25 52 L21 52 Z M13 52 L33 52 L33 58 L13 58 Z",
];

function ShelfUnit({ seed, flip, stairs }: { seed: number; flip?: boolean; stairs?: boolean }) {
  const shelves = [150, 285, 420];
  const pick = (i: number) => FIGURES[(seed * 7 + i * 3) % FIGURES.length];
  return (
    <svg className="shelf" viewBox="0 0 200 600" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={`sh-led-${seed}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffb878" stopOpacity="0.55" />
          <stop offset="1" stopColor="#ffb878" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`sh-fig-${seed}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3a3029" />
          <stop offset="0.3" stopColor="#15120f" />
          <stop offset="1" stopColor="#0a0908" />
        </linearGradient>
      </defs>
      <g transform={flip ? "translate(200 0) scale(-1 1)" : undefined}>
        {/* cabinet frame */}
        <rect x="14" y="40" width="172" height="470" fill="#0b0b0d" />
        <rect x="14" y="40" width="172" height="470" fill="none" stroke="#1d1c1f" strokeWidth="2" />
        {shelves.map((y, i) => (
          <g key={y}>
            {/* warm glow pooling on the back panel */}
            <rect x="16" y={y - 128} width="168" height="128" fill={`url(#sh-led-${seed})`} transform={`scale(1 -1) translate(0 ${-2 * y + 128 + 2})`} opacity="0.55" />
            {[0, 1, 2].map((k) => (
              <path
                key={k}
                d={pick(i * 3 + k)}
                fill={`url(#sh-fig-${seed})`}
                transform={`translate(${34 + k * 50} ${y - 62}) scale(${k === 1 ? 1.05 : 0.9})`}
              />
            ))}
            <rect x="14" y={y} width="172" height="5" fill="#1f1b18" />
            <rect x="18" y={y + 5} width="164" height="2" fill="#ffc48a" opacity="0.65" />
          </g>
        ))}
        {/* lower cabinet doors */}
        <rect x="20" y="440" width="78" height="64" fill="#09090b" stroke="#17161a" />
        <rect x="102" y="440" width="78" height="64" fill="#09090b" stroke="#17161a" />
        {/* glass sheen */}
        <path d="M30 40 L60 40 L20 300 L14 300 L14 140 Z" fill="#ffffff" opacity="0.025" />
        {stairs && (
          <g>
            {Array.from({ length: 6 }, (_, i) => (
              <g key={i}>
                <rect x={110 - i * 18} y={560 - i * 14} width="120" height="14" fill="#0d0c0e" />
                <rect x={110 - i * 18} y={560 - i * 14} width="120" height="1.6" fill="#ffc48a" opacity="0.8" />
              </g>
            ))}
          </g>
        )}
      </g>
    </svg>
  );
}

// ----------------------------------------------------------------- component

function ArchitectureImpl({ vp, layout }: { vp: Viewport; layout: WallLayout }) {
  const R = vp.R;
  const p = vp.preset;
  const arc = layout.arc;
  const floorY = p.floorY * R;
  const ceilY = p.ceilingY * R;
  const top = layout.top;
  const bottom = layout.bottom;
  const camZ = p.camBack * R;

  const backTop = top - 0.022 * R;
  const backBottom = bottom + 0.014 * R;
  const backing = segments(-arc - 2 * DEG, arc + 2 * DEG, 16, R + 6);
  const soffitBottom = top - 0.016 * R;
  const soffit = segments(-arc - 8 * DEG, arc + 8 * DEG, 18, R - 0.006 * R);
  const baseTop = bottom + 0.016 * R;
  const base = segments(-arc - 8 * DEG, arc + 8 * DEG, 18, R - 0.03 * R);
  const pillarTheta = arc + 4.5 * DEG;
  const sideStart = arc + 8.5 * DEG;
  const sideEnd = arc + p.sideArc * DEG;
  const sides = segments(sideStart, sideEnd, 2, R * 0.99);

  const floorNear = camZ - 0.1 * R;
  const floorFar = -R * 1.04;
  const ceilNear = camZ;
  const ringZ = -0.52 * R;
  const ringD = 0.62 * R;

  return (
    <div className="arch-root" aria-hidden="true">
      <div className="arch arch-floor" style={horizontal(floorY, (floorNear + floorFar) / 2, 2.8 * R, floorNear - floorFar, true)} />
      <div className="arch arch-ceiling" style={horizontal(ceilY, (ceilNear + floorFar) / 2, 2.8 * R, ceilNear - floorFar, false)} />
      <div className="arch arch-ring" style={horizontal(ceilY + 2, ringZ, ringD, ringD, false)}>
        <span className="arch-ring__recess" />
        <span className="arch-ring__led" />
        <span className="arch-ring__inner" />
      </div>

      {backing.map((s, i) => (
        <div
          key={`b${i}`}
          className="arch arch-backing"
          style={onCylinder(s.theta, R + 6, (backTop + backBottom) / 2, s.w, backBottom - backTop)}
        />
      ))}
      {soffit.map((s, i) => (
        <div
          key={`s${i}`}
          className="arch arch-soffit"
          style={onCylinder(s.theta, R - 0.006 * R, (ceilY + soffitBottom) / 2, s.w, soffitBottom - ceilY)}
        />
      ))}
      {base.map((s, i) => (
        <div
          key={`c${i}`}
          className={`arch arch-console${i % 3 === 1 ? " arch-console--gear" : ""}`}
          style={onCylinder(s.theta, R - 0.03 * R, (baseTop + floorY) / 2, s.w, floorY - baseTop)}
        />
      ))}
      {[-1, 1].map((side) => (
        <div
          key={`p${side}`}
          className="arch arch-pillar"
          style={onCylinder(side * pillarTheta, R - 0.02 * R, (ceilY + floorY) / 2, 0.075 * R, floorY - ceilY)}
        />
      ))}
      {[-1, 1].flatMap((side) =>
        sides.map((s, i) => (
          <div
            key={`w${side}${i}`}
            className="arch arch-side"
            style={onCylinder(side * s.theta, R * 0.99, (ceilY * 0.82 + floorY) / 2, s.w, floorY - ceilY * 0.82)}
          >
            <ShelfUnit seed={i + (side > 0 ? 3 : 0)} flip={side > 0} stairs={side > 0 && i === 1} />
          </div>
        )),
      )}
    </div>
  );
}

export const Architecture = memo(ArchitectureImpl);
