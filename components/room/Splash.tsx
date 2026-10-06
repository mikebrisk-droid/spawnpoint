"use client";

export type SplashState = "loading" | "leaving" | "gone";

interface Props {
  state: SplashState;
  /** 0..1: room models loaded. */
  progress: number;
}

/**
 * The loading splash: the logo, large and centred. It is in the server HTML,
 * so it shows (and its arcs spin) before any script runs. The outer ring fills
 * as the room's models load; on leave the logo flies toward the viewer and
 * dissolves while the wall powers on behind it.
 */
export function Splash({ state, progress }: Props) {
  if (state === "gone") return null;
  const p = Math.min(1, Math.max(0, progress));
  return (
    <div className="splash" data-state={state} role="status" aria-live="polite" aria-hidden={state === "leaving"}>
      <div className="splash__mark">
        <svg className="splash__logo" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle className="splash__track" cx="12" cy="12" r="10" />
          <circle
            className="splash__progress"
            cx="12"
            cy="12"
            r="10"
            pathLength={1}
            strokeDasharray="1 1"
            strokeDashoffset={1 - p}
            transform="rotate(-90 12 12)"
          />
          <g className="splash__arcs">
            <path d="M5.2 5.2a9.6 9.6 0 0 0 0 13.6M18.8 5.2a9.6 9.6 0 0 1 0 13.6" />
          </g>
          <circle className="splash__dot" cx="12" cy="12" r="2.6" />
        </svg>
        <span className="splash__word">Spawnpoint</span>
      </div>
      <span className="sr-only">{state === "loading" ? "Loading the game room" : ""}</span>
    </div>
  );
}
