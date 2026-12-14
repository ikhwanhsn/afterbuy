"use client";
import { useEffect, useState } from "react";
import type { LiveData } from "@/lib/live";

/** Server-rendered board data, refreshed every 5 seconds while the tab is visible. */
export function useLive(initial: LiveData) {
  const [data, setData] = useState(initial);
  const [stale, setStale] = useState(false);
  useEffect(() => {
    const id = setInterval(async () => {
      if (document.hidden) return;
      try {
        const res = await fetch("/api/live");
        if (!res.ok) throw new Error(String(res.status));
        setData(await res.json());
        setStale(false);
      } catch {
        setStale(true);
      }
    }, 5000);
    return () => clearInterval(id);
  }, []);
  return { data, stale };
}
