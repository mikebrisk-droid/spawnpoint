"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef } from "react";
import { CASES, CASE_BY_ID, caseThumbUrl } from "@/lib/room/cases";
import type { InputMode } from "./Hud";

interface Props {
  open: boolean;
  caseId: string;
  inputMode: InputMode;
  onPick: (id: string) => void;
  onStep: (delta: number) => void;
  onClose: () => void;
}

const ease = [0.22, 1, 0.36, 1] as const;

function Hints({ mode }: { mode: InputMode }) {
  if (mode === "touch") return <span className="hints">Drag to look around</span>;
  if (mode === "gamepad")
    return (
      <span className="hints">
        <span>
          <kbd className="key">LB</kbd>
          <kbd className="key">RB</kbd> Case
        </span>
        <span>
          <kbd className="key">A</kbd> Done
        </span>
      </span>
    );
  return (
    <span className="hints">
      <span>
        <kbd className="key">←</kbd>
        <kbd className="key">→</kbd> Case
      </span>
      <span>Drag to look around</span>
      <span>
        <kbd className="key">Esc</kbd> Done
      </span>
    </span>
  );
}

/** The case picker shown while the camera admires the player's PC. */
export function RigPicker(p: Props) {
  const current = CASE_BY_ID[p.caseId] ?? CASES[0];
  const index = CASES.indexOf(current);
  const listRef = useRef<HTMLUListElement>(null);

  // Keyboard users land on the selected case.
  useEffect(() => {
    if (!p.open || p.inputMode !== "keyboard") return;
    const t = window.setTimeout(() => {
      listRef.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
    }, 60);
    return () => window.clearTimeout(t);
  }, [p.open, p.inputMode]);

  return (
    <AnimatePresence>
      {p.open && (
        <motion.section
          className="rig"
          role="dialog"
          aria-label="Choose your PC case"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { delay: 0.55, duration: 0.6, ease } }}
          exit={{ opacity: 0, transition: { duration: 0.25 } }}
        >
          <div className="rig__head">
            <span className="rig__eyebrow">
              Your rig <em>{String(index + 1).padStart(2, "0")} / {String(CASES.length).padStart(2, "0")}</em>
            </span>
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={current.id}
                initial={{ opacity: 0, y: 8, filter: "blur(6px)" }}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                exit={{ opacity: 0, y: -6, filter: "blur(4px)", transition: { duration: 0.14 } }}
                transition={{ duration: 0.35, ease }}
              >
                <h2 className="rig__name">{current.name}</h2>
                <p className="rig__tag">{current.tagline}</p>
              </motion.div>
            </AnimatePresence>
          </div>

          <div className="rig__dock">
            <div className="rig__strip">
              <button type="button" className="rig__arrow" aria-label="Previous case" onClick={() => p.onStep(-1)} data-cursor="ui">
                <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                  <path d="M9 2.5 4.5 7 9 11.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              <ul className="rig__list" ref={listRef}>
                {CASES.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      className="rig__thumb"
                      aria-pressed={c.id === current.id}
                      aria-label={`${c.name}: ${c.tagline}`}
                      onClick={() => p.onPick(c.id)}
                      data-cursor="ui"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element -- tiny static renders, no optimizer needed */}
                      <img src={caseThumbUrl(c.id)} alt="" width={256} height={320} draggable={false} />
                    </button>
                  </li>
                ))}
              </ul>
              <button type="button" className="rig__arrow" aria-label="Next case" onClick={() => p.onStep(1)} data-cursor="ui">
                <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                  <path d="M5 2.5 9.5 7 5 11.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </div>
            <div className="rig__foot">
              <Hints mode={p.inputMode} />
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
