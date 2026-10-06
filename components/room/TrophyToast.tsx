"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect } from "react";
import { METALS, TROPHY_BY_ID, trophyThumb } from "@/lib/room/trophies";

interface Props {
  /** Trophy ids waiting to be announced, oldest first. */
  queue: string[];
  onShown: () => void;
}

/** "Trophy earned" banner, one trophy at a time, above everything (games included). */
export function TrophyToast({ queue, onShown }: Props) {
  const id = queue[0];
  const t = id ? TROPHY_BY_ID[id] : null;
  const more = queue.length - 1;

  useEffect(() => {
    if (!id) return;
    const timer = window.setTimeout(onShown, more > 0 ? 2200 : 3400);
    return () => window.clearTimeout(timer);
  }, [id, more, onShown]);

  return (
    <div className="trophy-toast" role="status" aria-live="polite">
      <AnimatePresence mode="wait">
        {t && (
          <motion.div
            key={t.id}
            className="trophy-toast__card"
            data-metal={t.metal}
            initial={{ opacity: 0, y: -14, scale: 0.96, filter: "blur(6px)" }}
            animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
            exit={{ opacity: 0, y: -8, filter: "blur(4px)", transition: { duration: 0.2 } }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- tiny static renders */}
            <img src={trophyThumb(t)} alt="" width={160} height={200} />
            <div>
              <span className="trophy-toast__eyebrow">
                {METALS[t.metal].label} trophy earned{more > 0 ? ` · +${more} more` : ""}
              </span>
              <strong>{t.title}</strong>
              <span className="trophy-toast__how">{t.how}</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
