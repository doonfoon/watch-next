"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// Movies the viewer marked "seen it". Saved on this device only and left out of every hunt.

export interface SeenMovie {
  id: number;
  title: string;
}

const STORAGE_KEY = "wolfpack:seen:v1";
const MAX_SEEN = 2000;
/** How many of the most recent ones to send with a hunt. */
export const MAX_EXCLUDE = 500;

export function useSeen() {
  const [seen, setSeen] = useState<SeenMovie[]>([]);
  const loaded = useRef(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as SeenMovie[];
        if (Array.isArray(parsed)) setSeen(parsed.filter((m) => Number.isInteger(m?.id)).slice(-MAX_SEEN));
      }
    } catch {}
    loaded.current = true;
  }, []);

  useEffect(() => {
    if (!loaded.current) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(seen));
    } catch {}
  }, [seen]);

  const add = useCallback(
    (m: SeenMovie) => setSeen((all) => [...all.filter((x) => x.id !== m.id), m].slice(-MAX_SEEN)),
    [],
  );
  const remove = useCallback((id: number) => setSeen((all) => all.filter((x) => x.id !== id)), []);
  const clear = useCallback(() => setSeen([]), []);

  return { seen, add, remove, clear };
}
