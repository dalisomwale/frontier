// How many notifications each account hasn't seen, for the dot on the
// Notifications / Alerts tab. Checked when the app opens or comes back to the
// front, every 20 seconds while it is open, and at once when a push arrives;
// cleared when the tab is opened. Notifications newer than the last check
// pop up with a chime (alerts.ts).
import { useEffect, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { announce } from "./alerts";
import { api, Role } from "./api";

const PATH: Partial<Record<Role, string>> = { buyer: "/api/buyer/notifications", seller: "/api/seller/notifications", transport: "/api/transport/notifications" };
const counts: Partial<Record<Role, number>> = {};
// The newest notification already known, per account (none yet: the first
// check only takes note, so old ones don't pop up when the app opens).
const newest: Partial<Record<Role, number>> = {};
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
    const rows = data || [];
    set(role, rows.filter((n) => !n.read_at).length);
    const top = rows.reduce((m, n) => Math.max(m, Number(n.id) || 0), 0);
    const seen = newest[role];
    if (seen !== undefined) announce(role, rows.filter((n) => !n.read_at && Number(n.id) > seen));
    newest[role] = Math.max(seen || 0, top);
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
    const timer = setInterval(() => { if (AppState.currentState === "active") refreshUnread(role); }, 20_000);
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") refreshUnread(role); });
    return () => { clearInterval(timer); sub.remove(); };
  }, [role, signedIn]);
  return signedIn ? n : 0;
}
