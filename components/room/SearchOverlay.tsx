"use client";

import { motion } from "framer-motion";
import { useEffect, useRef } from "react";
import type { Game } from "@/lib/games";
import { SearchIcon } from "./icons";

interface Props {
  query: string;
  results: Game[];
  focusId: string | null;
  onQuery: (q: string) => void;
  onClose: () => void;
  onStep: (delta: 1 | -1) => void;
  onSubmit: () => void;
  onPick: (id: string) => void;
}

const ease = [0.22, 1, 0.36, 1] as const;

/** Floating search field. Matching screens stay lit on the wall behind it. */
export function SearchOverlay({ query, results, focusId, onQuery, onClose, onStep, onSubmit, onPick }: Props) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus({ preventScroll: true });
  }, []);

  const n = results.length;
  const status = !query.trim() ? "Type a title, genre or mood" : n === 0 ? "No games match" : `${n} ${n === 1 ? "game" : "games"} lit`;

  return (
    <motion.div
      className="search"
      role="dialog"
      aria-label="Search games"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.25 } }}
      transition={{ duration: 0.45, ease }}
    >
      <div className="search__veil" onPointerDown={onClose} />
      <motion.div
        className="search__panel"
        initial={{ opacity: 0, y: 14, filter: "blur(8px)" }}
        animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
        exit={{ opacity: 0, y: 8, filter: "blur(6px)" }}
        transition={{ duration: 0.5, ease }}
      >
        <label className="search__field">
          <SearchIcon width={20} height={20} />
          <input
            ref={input}
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            placeholder="Find a game…"
            aria-label="Find a game"
            aria-describedby="search-status"
            autoComplete="off"
            spellCheck={false}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                onClose();
              } else if (e.key === "ArrowDown" || (e.key === "Tab" && !e.shiftKey && n > 0)) {
                e.preventDefault();
                onStep(1);
              } else if (e.key === "ArrowUp" || (e.key === "Tab" && e.shiftKey && n > 0)) {
                e.preventDefault();
                onStep(-1);
              } else if (e.key === "Enter") {
                e.preventDefault();
                onSubmit();
              }
            }}
          />
          <kbd className="key">Esc</kbd>
        </label>
        <div className="search__status" id="search-status" aria-live="polite">
          {status}
        </div>
        {query.trim() && n > 0 && (
          <ul className="search__results">
            {results.slice(0, 8).map((g) => (
              <li key={g.id}>
                <button
                  type="button"
                  className="search__result"
                  aria-current={focusId === g.id}
                  style={{ ["--accent" as string]: g.accent }}
                  onClick={() => onPick(g.id)}
                  data-cursor="ui"
                >
                  <i aria-hidden="true" />
                  {g.title}
                </button>
              </li>
            ))}
            {n > 8 && <li className="search__more">+{n - 8}</li>}
          </ul>
        )}
      </motion.div>
    </motion.div>
  );
}
