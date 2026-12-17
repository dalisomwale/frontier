// How many notifications each account hasn't seen, for the dot on the
// Notifications / Alerts tab. Checked when the app opens or comes back to the
// front, and every minute while it is open; cleared when the tab is opened.
import { useEffect, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { api, Role } from "./api";

const PATH: Partial<Record<Role, string>> = { buyer: "/api/buyer/notifications", seller: "/api/seller/notifications", transport: "/api/transport/notifications" };
const counts: Partial<Record<Role, number>> = {};
const listeners = new Set<() => void>();

function set(role: Role, n: number) {
  if (counts[role] === n) return;
  counts[role] = n;
  listeners.forEach((f) => f());
}
function subscribe(f: () => void) {
  listeners.add(f);
  return () => { listeners.delete(f); };
}

export async function refreshUnread(role: Role) {
  const path = PATH[role];
  if (!path) return;
  try {
    const { data } = await api<any[]>(role, path);
    set(role, (data || []).filter((n) => !n.read_at).length);
  } catch {
    // Offline or signed out: keep the last count.
  }
}

// The person has seen them (the tab is open).
export function markSeen(role: Role) {
  set(role, 0);
}

export function useUnread(role: Role, signedIn: boolean): number {
  const n = useSyncExternalStore(subscribe, () => counts[role] || 0);
  useEffect(() => {
    if (!signedIn) return;
    refreshUnread(role);
    const timer = setInterval(() => refreshUnread(role), 60_000);
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") refreshUnread(role); });
    return () => { clearInterval(timer); sub.remove(); };
  }, [role, signedIn]);
  return signedIn ? n : 0;
}
