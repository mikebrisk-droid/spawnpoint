"use client";

import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import { TRACK_NAMES } from "@/lib/audio/lofi";
import { FILTERS, type FilterId } from "@/lib/games";
import { BackIcon, ClockIcon, DiceIcon, FilterIcon, GamepadIcon, HeartIcon, LogoMark, NextIcon, SearchIcon, SoundIcon, TrophyIcon, UserIcon } from "./icons";

export type InputMode = "mouse" | "keyboard" | "gamepad" | "touch";

export interface ProfileStats {
  played: number;
  favorites: number;
  top: { title: string; best: number }[];
}

interface Props {
  visible: boolean;
  quiet: boolean;
  inputMode: InputMode;
  count: number;
  filter: FilterId;
  filtersOpen: boolean;
  searchOpen: boolean;
  profileOpen: boolean;
  muted: boolean;
  stats: ProfileStats;
  padConnected: boolean;
  onToggleFilters: () => void;
  onFilter: (f: FilterId) => void;
  onSearch: () => void;
  onFavorites: () => void;
  onRecent: () => void;
  onProfile: () => void;
  onRandom: () => void;
  onToggleMute: () => void;
  musicOn: boolean;
  onToggleMusic: () => void;
  /** Title of the lo-fi song playing; null before the first one is cued. */
  track: string | null;
  onPrevSong: () => void;
  onNextSong: () => void;
  /** Trophies are shown in the WebGL cabinets; hidden without WebGL. */
  trophiesAvailable: boolean;
  /** Earned trophies not yet on a plinth. */
  trophyBadge: number;
  onTrophies: () => void;
}

const ease = [0.22, 1, 0.36, 1] as const;

function Key({ children }: { children: React.ReactNode }) {
  return <kbd className="key">{children}</kbd>;
}

function Hints({ mode }: { mode: InputMode }) {
  if (mode === "touch")
    return (
      <span className="hints">
        <span>Swipe to look</span>
        <span>Tap to focus · tap again to play</span>
      </span>
    );
  if (mode === "gamepad")
    return (
      <span className="hints">
        <span>
          <Key>✛</Key> Browse
        </span>
        <span>
          <Key>A</Key> Play
        </span>
        <span>
          <Key>Y</Key> Search
        </span>
      </span>
    );
  return (
    <span className="hints">
      <span>
        <Key>←</Key>
        <Key>→</Key> Browse
      </span>
      <span>
        <Key>Enter</Key> Play
      </span>
      <span>
        <Key>/</Key> Search
      </span>
    </span>
  );
}

function countText(filter: FilterId, n: number): string {
  if (filter === "all") return `${n} Games`;
  if (filter === "favorites") return `${n} Favorite${n === 1 ? "" : "s"}`;
  if (filter === "recent") return `${n} Recently Played`;
  const label = FILTERS.find((f) => f.id === filter)?.label ?? "";
  return `${n} ${label} Game${n === 1 ? "" : "s"}`;
}

export function Hud(p: Props) {
  const countLabel = countText(p.filter, p.count);

  return (
    <motion.div
      className="hud"
      data-quiet={p.quiet ? "true" : "false"}
      initial={false}
      animate={{ opacity: p.visible ? 1 : 0 }}
      transition={{ duration: p.visible ? 1.1 : 0.35, ease }}
      style={{ pointerEvents: p.visible ? undefined : "none" }}
    >
      <header className="hud-top">
        <Link className="brand" href="/" aria-label="Spawnpoint home" data-cursor="ui">
          <LogoMark />
          <span>Spawnpoint</span>
        </Link>
        <nav className="nav" aria-label="Main">
          <button type="button" className="nav__item" onClick={p.onSearch} aria-pressed={p.searchOpen} data-cursor="ui">
            <SearchIcon />
            <span>Search</span>
          </button>
          <button type="button" className="nav__item" onClick={p.onFavorites} aria-pressed={p.filter === "favorites"} data-cursor="ui">
            <HeartIcon filled={p.filter === "favorites"} />
            <span>Favorites</span>
          </button>
          <button type="button" className="nav__item" onClick={p.onRecent} aria-pressed={p.filter === "recent"} data-cursor="ui">
            <ClockIcon />
            <span>Recently Played</span>
          </button>
          {p.trophiesAvailable && (
            <button
              type="button"
              className="nav__item"
              onClick={p.onTrophies}
              aria-label={p.trophyBadge ? `Trophies, ${p.trophyBadge} to place` : "Trophies"}
              data-cursor="ui"
            >
              <span className="nav__icon">
                <TrophyIcon />
                {p.trophyBadge > 0 && <span className="nav__badge">{p.trophyBadge > 99 ? "99+" : p.trophyBadge}</span>}
              </span>
              <span>Trophies</span>
            </button>
          )}
          <div className="nav__profile">
            <button
              type="button"
              className="nav__item nav__item--avatar"
              onClick={p.onProfile}
              aria-expanded={p.profileOpen}
              aria-label="Profile"
              data-cursor="ui"
            >
              <span className="avatar">
                <UserIcon width={14} height={14} />
              </span>
              <span>Profile</span>
            </button>
            <AnimatePresence>
              {p.profileOpen && (
                <motion.div
                  className="profile"
                  initial={{ opacity: 0, y: -6, filter: "blur(6px)" }}
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  exit={{ opacity: 0, y: -4, filter: "blur(4px)" }}
                  transition={{ duration: 0.28, ease }}
                >
                  <div className="profile__head">
                    <span className="avatar avatar--lg">
                      <UserIcon width={18} height={18} />
                    </span>
                    <div>
                      <div className="profile__name">Player One</div>
                      <div className="profile__sub">Guest · saved on this device</div>
                    </div>
                  </div>
                  <dl className="profile__stats">
                    <div>
                      <dt>Played</dt>
                      <dd>{p.stats.played}</dd>
                    </div>
                    <div>
                      <dt>Favorites</dt>
                      <dd>{p.stats.favorites}</dd>
                    </div>
                  </dl>
                  {p.stats.top.length > 0 && (
                    <ul className="profile__top">
                      {p.stats.top.map((t) => (
                        <li key={t.title}>
                          <span>{t.title}</span>
                          <span>{t.best.toLocaleString()}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <button type="button" className="profile__toggle" onClick={p.onToggleMute} data-cursor="ui">
                    <SoundIcon muted={p.muted} />
                    Game sound {p.muted ? "off" : "on"}
                  </button>
                  {p.padConnected && (
                    <div className="profile__pad">
                      <GamepadIcon /> Controller connected
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </nav>
      </header>

      <AnimatePresence>
        {p.filtersOpen && (
          <motion.div
            className="chips"
            role="toolbar"
            aria-label="Filter games"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6, transition: { duration: 0.18 } }}
            transition={{ duration: 0.35, ease }}
          >
            {FILTERS.map((f, i) => (
              <motion.button
                key={f.id}
                type="button"
                className="chip"
                aria-pressed={p.filter === f.id}
                onClick={() => p.onFilter(f.id)}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.025 * i, duration: 0.3, ease }}
                data-cursor="ui"
              >
                {f.label}
              </motion.button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      <footer className="hud-bottom">
        <button type="button" className="count" onClick={p.onToggleFilters} aria-expanded={p.filtersOpen} data-cursor="ui">
          <FilterIcon width={13} height={13} />
          <span>{countLabel}</span>
        </button>
        <div className="prompt" aria-hidden="true">
          <span className="prompt__title">Choose your game</span>
          <Hints mode={p.inputMode} />
        </div>
        <div className="hud-actions">
          <AnimatePresence>
            {p.musicOn && p.track && (
              <motion.div
                className="deck"
                role="group"
                aria-label="Lo-fi song"
                initial={{ opacity: 0, x: 8 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 6, transition: { duration: 0.18 } }}
                transition={{ duration: 0.35, ease }}
              >
                <button type="button" className="deck__skip" onClick={p.onPrevSong} aria-label="Previous song" data-cursor="ui">
                  <BackIcon width={13} height={13} />
                </button>
                {/* Every title is laid out invisibly in one cell, so the width never jumps between songs. */}
                <span className="deck__title" aria-live="polite">
                  {TRACK_NAMES.map((n) => (
                    <span key={n} className="deck__sizer" aria-hidden="true">
                      {n}
                    </span>
                  ))}
                  <AnimatePresence initial={false}>
                    <motion.span
                      key={p.track}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.3, ease }}
                    >
                      {p.track}
                    </motion.span>
                  </AnimatePresence>
                </span>
                <button type="button" className="deck__skip" onClick={p.onNextSong} aria-label="Next song" title="Next song (N)" data-cursor="ui">
                  <NextIcon width={13} height={13} />
                </button>
              </motion.div>
            )}
          </AnimatePresence>
          <button
            type="button"
            className="music"
            onClick={p.onToggleMusic}
            aria-pressed={p.musicOn}
            aria-label={p.musicOn ? "Pause lo-fi music" : "Play lo-fi music"}
            data-cursor="ui"
          >
            <span className="eq" data-on={p.musicOn ? "true" : "false"} aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
            </span>
            <span>Lo-fi</span>
          </button>
          <button type="button" className="random" onClick={p.onRandom} aria-label="Random game" data-cursor="ui">
            <DiceIcon width={14} height={14} />
            <span>Random Game</span>
          </button>
        </div>
      </footer>
    </motion.div>
  );
}
