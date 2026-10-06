"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef } from "react";
import { METALS, trophyThumb, type TrophyDef } from "@/lib/room/trophies";
import type { ShelfUnit } from "@/lib/room/shelves";
import type { InputMode } from "./Hud";
import { TrophyIcon } from "./icons";

export interface ShelfFocusInfo {
  eyebrow: string;
  title: string;
  subtitle: string;
  /** A trophy standing on the focused plinth. */
  trophy: TrophyDef | null;
  /** The focused item is a cabinet plinth. */
  plinth: boolean;
}

interface Props {
  open: boolean;
  unit: ShelfUnit;
  unitIndex: number;
  unitCount: number;
  level: number;
  info: ShelfFocusInfo | null;
  earnedCount: number;
  totalCount: number;
  unplaced: TrophyDef[];
  trayOpen: boolean;
  traySel: number;
  inputMode: InputMode;
  onStep: (dx: number) => void;
  onLevel: (dy: number) => void;
  onToggleTray: () => void;
  onPlace: (trophyId: string) => void;
  onPlaceAll: () => void;
  onRemove: () => void;
  onBook: () => void;
  onClose: () => void;
}

const ease = [0.22, 1, 0.36, 1] as const;

function Chevron({ dir }: { dir: "left" | "right" | "up" | "down" }) {
  const d = { left: "M9 2.5 4.5 7 9 11.5", right: "M5 2.5 9.5 7 5 11.5", up: "M2.5 9 7 4.5 11.5 9", down: "M2.5 5 7 9.5 11.5 5" }[dir];
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
      <path d={d} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Hints({ mode, cabinet }: { mode: InputMode; cabinet: boolean }) {
  if (mode === "touch") return <span className="hints">Swipe to browse · tap an item</span>;
  if (mode === "gamepad")
    return (
      <span className="hints">
        <span>
          <kbd className="key">✛</kbd> Browse
        </span>
        {cabinet && (
          <span>
            <kbd className="key">A</kbd> Place
          </span>
        )}
        <span>
          <kbd className="key">B</kbd> Back
        </span>
      </span>
    );
  return (
    <span className="hints">
      <span>
        <kbd className="key">←</kbd>
        <kbd className="key">→</kbd>
        <kbd className="key">↑</kbd>
        <kbd className="key">↓</kbd> Browse
      </span>
      {cabinet && (
        <span>
          <kbd className="key">Enter</kbd> Place
        </span>
      )}
      <span>
        <kbd className="key">Esc</kbd> Back
      </span>
    </span>
  );
}

/** Close-up of a shelf unit: what you are looking at, and (in the cabinets) the trophy tray. */
export function ShelfView(p: Props) {
  const cabinet = p.unit.kind === "cabinet";
  const trayRef = useRef<HTMLUListElement>(null);

  // Keep the selected tray trophy in view.
  useEffect(() => {
    if (!p.trayOpen) return;
    trayRef.current?.children[p.traySel]?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
  }, [p.trayOpen, p.traySel]);

  return (
    <AnimatePresence>
      {p.open && (
        <motion.section
          className="shelfview"
          role="dialog"
          aria-label={p.unit.name}
          data-kind={p.unit.kind}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { delay: 0.6, duration: 0.6, ease } }}
          exit={{ opacity: 0, transition: { duration: 0.25 } }}
        >
          <div className="shelfview__head">
            <span className="rig__eyebrow">
              {p.unit.name} <em>Level {p.level + 1}</em>
            </span>
            <AnimatePresence mode="wait" initial={false}>
              {p.info && (
                <motion.div
                  key={`${p.info.title}|${p.info.subtitle}`}
                  initial={{ opacity: 0, y: 8, filter: "blur(6px)" }}
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  exit={{ opacity: 0, y: -6, filter: "blur(4px)", transition: { duration: 0.12 } }}
                  transition={{ duration: 0.32, ease }}
                >
                  <span className="shelfview__kind" data-metal={p.info.trophy?.metal}>
                    {p.info.eyebrow}
                  </span>
                  <h2 className="rig__name">{p.info.title}</h2>
                  <p className="shelfview__sub">{p.info.subtitle}</p>
                </motion.div>
              )}
            </AnimatePresence>
            {cabinet && p.info?.plinth && (
              <div className="shelfview__actions">
                <button type="button" className="play-btn" onClick={p.onToggleTray} aria-expanded={p.trayOpen} data-cursor="ui">
                  {p.info.trophy ? "Swap" : "Place trophy"}
                </button>
                {p.info.trophy && (
                  <button type="button" className="shelfview__link" onClick={p.onRemove} data-cursor="ui">
                    Remove
                  </button>
                )}
              </div>
            )}
            <button type="button" className="shelfview__book" onClick={p.onBook} data-cursor="ui">
              <TrophyIcon width={14} height={14} />
              <span>
                Trophies <em>{p.earnedCount} / {p.totalCount}</em>
              </span>
            </button>
          </div>

          <AnimatePresence>
            {cabinet && p.trayOpen && (
              <motion.div
                className="tray"
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 10, transition: { duration: 0.18 } }}
                transition={{ duration: 0.32, ease }}
              >
                <div className="tray__head">
                  <span>{p.unplaced.length ? `${p.unplaced.length} trophies to place` : "No trophies waiting"}</span>
                  {p.unplaced.length > 1 && (
                    <button type="button" className="shelfview__link" onClick={p.onPlaceAll} data-cursor="ui">
                      Fill empty plinths
                    </button>
                  )}
                </div>
                {p.unplaced.length ? (
                  <ul className="tray__list" ref={trayRef}>
                    {p.unplaced.map((t, i) => (
                      <li key={t.id}>
                        <button
                          type="button"
                          className="tray__item"
                          data-selected={i === p.traySel ? "true" : "false"}
                          onClick={() => p.onPlace(t.id)}
                          aria-label={`Place ${METALS[t.metal].label} ${t.title}`}
                          data-cursor="ui"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element -- tiny static renders */}
                          <img src={trophyThumb(t)} alt="" width={160} height={200} draggable={false} />
                          <span className="tray__metal" data-metal={t.metal}>
                            {METALS[t.metal].label}
                          </span>
                          <span className="tray__title">{t.title}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="tray__empty">
                    Finish runs to earn Bronze, hit score targets for Silver and Gold.{" "}
                    <button type="button" className="shelfview__link" onClick={p.onBook} data-cursor="ui">
                      See every trophy
                    </button>
                  </p>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          <div className="shelfview__dock">
            <div className="rig__strip shelfview__nav">
              <button type="button" className="rig__arrow" aria-label="Previous item" onClick={() => p.onStep(-1)} data-cursor="ui">
                <Chevron dir="left" />
              </button>
              <button type="button" className="rig__arrow" aria-label="Level down" onClick={() => p.onLevel(-1)} data-cursor="ui">
                <Chevron dir="down" />
              </button>
              <span className="shelfview__pos" aria-hidden="true">
                {Array.from({ length: p.unitCount }, (_, i) => (
                  <i key={i} data-on={i === p.unitIndex ? "true" : "false"} />
                ))}
              </span>
              <button type="button" className="rig__arrow" aria-label="Level up" onClick={() => p.onLevel(1)} data-cursor="ui">
                <Chevron dir="up" />
              </button>
              <button type="button" className="rig__arrow" aria-label="Next item" onClick={() => p.onStep(1)} data-cursor="ui">
                <Chevron dir="right" />
              </button>
            </div>
            <div className="rig__foot">
              <Hints mode={p.inputMode} cabinet={cabinet} />
              <button type="button" className="play-btn rig__done" onClick={p.onClose} data-cursor="ui">
                Done
              </button>
            </div>
          </div>
        </motion.section>
      )}
    </AnimatePresence>
  );
}
