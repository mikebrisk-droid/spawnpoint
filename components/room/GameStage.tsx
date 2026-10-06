"use client";

import { AnimatePresence, motion } from "framer-motion";
import type { RefObject } from "react";
import { GAME_BY_ID, gameSrc } from "@/lib/games";
import type { Phase } from "@/lib/room/engine";
import { BackIcon } from "./icons";

interface Props {
  gameId: string | null;
  phase: Phase;
  ready: boolean;
  exiting: boolean;
  failed: boolean;
  portalRef: RefObject<HTMLDivElement | null>;
  portalCanvasRef: RefObject<HTMLCanvasElement | null>;
  frameRef: RefObject<HTMLIFrameElement | null>;
  onBack: () => void;
  onFrameLoad: () => void;
}

/**
 * The portal is the screen you fly into: the engine sizes it from the
 * selected screen's rectangle to the full viewport. The real game loads in an
 * iframe underneath and fades in once it reports ready.
 */
export function GameStage({ gameId, phase, ready, exiting, failed, portalRef, portalCanvasRef, frameRef, onBack, onFrameLoad }: Props) {
  const game = gameId ? GAME_BY_ID[gameId] : null;
  const showGame = phase === "playing" && ready && !exiting;
  return (
    <div className="game-stage" data-phase={phase}>
      {game && (
        <iframe
          key={game.id}
          ref={frameRef}
          className="game-frame"
          data-visible={showGame ? "true" : "false"}
          src={gameSrc(game.id)}
          title={`${game.title} — playable game`}
          allow="autoplay; gamepad; fullscreen"
          onLoad={onFrameLoad}
        />
      )}
      <div ref={portalRef} className="game-portal" data-covered={showGame ? "true" : "false"} style={{ ["--accent" as string]: game?.accent }}>
        <canvas ref={portalCanvasRef} className="game-portal__canvas" />
        <span className="game-portal__glass" />
      </div>
      <AnimatePresence>
        {phase === "playing" && !exiting && (
          <motion.button
            type="button"
            className="game-back"
            onClick={onBack}
            initial={{ opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.15 } }}
            transition={{ delay: 0.4, duration: 0.4 }}
            aria-label="Back to the room"
          >
            <BackIcon width={14} height={14} />
            <span>Room</span>
            <kbd className="key">Esc</kbd>
          </motion.button>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {phase === "playing" && !ready && game && (
          <motion.div
            className="game-loading"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ delay: failed ? 0 : 0.5, duration: 0.4 }}
          >
            {failed ? (
              <>
                <span>{game.title} isn&apos;t ready to play yet.</span>
                <button type="button" onClick={onBack}>
                  Back to the room
                </button>
              </>
            ) : (
              <span className="game-loading__bar">Loading {game.title}</span>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
