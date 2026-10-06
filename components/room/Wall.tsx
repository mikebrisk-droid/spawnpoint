"use client";

import { memo } from "react";
import { GAMES } from "@/lib/games";

export interface WallHandlers {
  onHover: (id: string) => void;
  onLeave: (id: string) => void;
  onActivate: (id: string, viaPointer: boolean) => void;
  onFocusKey: (id: string) => void;
}

/**
 * Every game as a real <button> (keyboard, screen readers, hit testing).
 * Sizes and 3D transforms are applied by the engine, so this renders once.
 */
function WallImpl({ handlers }: { handlers: WallHandlers }) {
  return (
    <ul className="wall" aria-label="Game library">
      {GAMES.map((g) => (
        <li key={g.id} className="wall__item">
          <button
            type="button"
            className="screen"
            data-screen={g.id}
            tabIndex={-1}
            aria-label={`${g.title}. ${g.genre.join(", ")}. ${g.blurb}`}
            style={{ ["--accent" as string]: g.accent }}
            onPointerEnter={(e) => {
              if (e.pointerType === "mouse") handlers.onHover(g.id);
            }}
            onPointerLeave={(e) => {
              if (e.pointerType === "mouse") handlers.onLeave(g.id);
            }}
            onFocus={() => handlers.onFocusKey(g.id)}
            onClick={(e) => handlers.onActivate(g.id, e.detail > 0)}
          >
            <canvas className="screen__canvas" width={160} height={90} />
            <span className="screen__glass" />
            <span className="screen__shade" />
          </button>
        </li>
      ))}
    </ul>
  );
}

export const Wall = memo(WallImpl);
