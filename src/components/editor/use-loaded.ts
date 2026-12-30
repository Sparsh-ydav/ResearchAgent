"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Loads something, again when the page is looked at again, and whenever refresh() is called. `load` answers null if it failed. */
export function useLoaded<T>(load: () => Promise<T | null>) {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const request = useRef(0);

  const refresh = useCallback(async () => {
    const mine = ++request.current;
    const loaded = await load().catch(() => null);
    if (mine !== request.current) return;
    setFailed(!loaded);
    if (loaded) setData(loaded);
  }, [load]);

  useEffect(() => {
    const onVisible = () => void (!document.hidden && refresh());
    onVisible();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [refresh]);

  return { data, failed, refresh };
}
