// Listings the person hearted, kept on the phone (no account needed).
import { useCallback, useEffect, useState } from "react";
import { load, save } from "./storage";

let cache: number[] | null = null;
const listeners = new Set<(ids: number[]) => void>();

async function current() {
  if (!cache) cache = await load<number[]>("saved", []);
  return cache;
}

export function useSaved() {
  const [ids, setIds] = useState<number[]>(cache || []);
  useEffect(() => {
    current().then(setIds);
    listeners.add(setIds);
    return () => { listeners.delete(setIds); };
  }, []);
  const toggle = useCallback(async (id: number) => {
    const now = await current();
    cache = now.includes(id) ? now.filter((x) => x !== id) : [id, ...now].slice(0, 200);
    save("saved", cache);
    listeners.forEach((l) => l(cache as number[]));
  }, []);
  return { ids, has: (id: number) => ids.includes(id), toggle };
}
