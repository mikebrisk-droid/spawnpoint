"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef } from "react";
import { GAMES } from "@/lib/games";
import { ALL_TROPHIES, METALS, MILESTONES, TROPHY_BY_ID, gameTrophyId, milestoneId, trophyThumb } from "@/lib/room/trophies";
import { CloseIcon } from "./icons";

interface Props {
  open: boolean;
  earned: Record<string, number>;
  onClose: () => void;
}

const ease = [0.22, 1, 0.36, 1] as const;
const TIERS = ["bronze", "silver", "gold"] as const;

/** Every trophy there is to earn, and which ones you have. */
export function TrophyBook({ open, earned, onClose }: Props) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const count = Object.keys(earned).filter((id) => TROPHY_BY_ID[id]).length;

  useEffect(() => {
    if (open) closeRef.current?.focus({ preventScroll: true });
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="book"
          role="dialog"
          aria-modal="true"
          aria-label="Trophies"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.2 } }}
          transition={{ duration: 0.3, ease }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            className="book__panel"
            initial={{ y: 16, opacity: 0, filter: "blur(6px)" }}
            animate={{ y: 0, opacity: 1, filter: "blur(0px)" }}
            exit={{ y: 10, opacity: 0, transition: { duration: 0.18 } }}
            transition={{ duration: 0.4, ease }}
          >
            <header className="book__head">
              <div>
                <span className="rig__eyebrow">Trophies</span>
                <h2 className="book__title">
                  {count} <em>of {ALL_TROPHIES.length}</em>
                </h2>
              </div>
              <button type="button" className="book__close" onClick={onClose} aria-label="Close" ref={closeRef} data-cursor="ui">
                <CloseIcon width={16} height={16} />
              </button>
            </header>
            <div className="book__body">
              <h3 className="book__section">Milestones · Platinum</h3>
              <ul className="book__milestones">
                {MILESTONES.map((m) => {
                  const t = TROPHY_BY_ID[milestoneId(m.id)];
                  const on = !!earned[t.id];
                  return (
                    <li key={m.id} data-on={on ? "true" : "false"}>
                      {/* eslint-disable-next-line @next/next/no-img-element -- tiny static renders */}
                      <img src={trophyThumb(t)} alt="" width={160} height={200} />
                      <div>
                        <strong>{m.title}</strong>
                        <span>{m.how}</span>
                      </div>
                    </li>
                  );
                })}
              </ul>
              <h3 className="book__section">Games · Bronze, Silver, Gold</h3>
              <ul className="book__games">
                {GAMES.map((g) => (
                  <li key={g.id}>
                    <strong>{g.title}</strong>
                    <span className="book__tiers">
                      {TIERS.map((tier) => {
                        const t = TROPHY_BY_ID[gameTrophyId(g.id, tier)];
                        const on = !!earned[t.id];
                        return (
                          <span key={tier} className="book__tier" data-metal={tier} data-on={on ? "true" : "false"} title={`${METALS[tier].label}: ${t.how}`}>
                            <i aria-hidden="true" />
                            <span className="sr-only">{on ? "Earned: " : "Locked: "}</span>
                            {METALS[tier].label} · {t.how}
                          </span>
                        );
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
