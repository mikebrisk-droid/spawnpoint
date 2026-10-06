"use client";

import { AnimatePresence, motion } from "framer-motion";
import type { Game } from "@/lib/games";
import { HeartIcon, PlayIcon } from "./icons";

interface Props {
  game: Game | null;
  favorite: boolean;
  best: number;
  /** Trophy tiers earned in this game (bronze / silver / gold). */
  tiers: string[];
  idle: boolean;
  onPlay: () => void;
  onToggleFavorite: () => void;
  onPointerEnter: () => void;
  onPointerLeave: () => void;
}

/** Title, genre and PLAY for the focused screen. Positioned by the engine. */
export function FocusCard({ game, favorite, best, tiers, idle, onPlay, onToggleFavorite, onPointerEnter, onPointerLeave }: Props) {
  return (
    <div
      className="focus-card"
      data-visible={game ? "true" : "false"}
      data-idle={idle ? "true" : "false"}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
    >
      <AnimatePresence initial={false} mode="popLayout">
        {game && (
          <motion.div
            key={game.id}
            className="focus-card__inner"
            style={{ ["--accent" as string]: game.accent }}
            initial={{ opacity: 0, y: 6, filter: "blur(6px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, filter: "blur(4px)", transition: { duration: 0.12 } }}
            transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="focus-card__title">{game.title}</div>
            <div className="focus-card__genre">
              {game.genre[0]}
              <span aria-hidden="true">•</span>
              {game.genre[1]}
              {game.isNew && <em>New</em>}
            </div>
            <div className="focus-card__actions">
              <button type="button" className="play-btn" onClick={onPlay} data-cursor="ui">
                <PlayIcon width={11} height={11} />
                Play
              </button>
              <button
                type="button"
                className="fav-btn"
                aria-pressed={favorite}
                aria-label={favorite ? `Remove ${game.title} from favorites` : `Add ${game.title} to favorites`}
                onClick={onToggleFavorite}
                data-cursor="ui"
              >
                <HeartIcon width={14} height={14} filled={favorite} />
              </button>
              {best > 0 && <span className="focus-card__best">Best {best.toLocaleString()}</span>}
              {tiers.length > 0 && (
                <span className="focus-card__tiers" aria-label={`Trophies: ${tiers.join(", ")}`}>
                  {(["bronze", "silver", "gold"] as const).map((t) => (
                    <i key={t} data-tier={t} data-on={tiers.includes(t) ? "true" : "false"} />
                  ))}
                </span>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
