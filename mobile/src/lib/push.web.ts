// The web build has no push notifications: the 20-second check and the
// in-app pop-up (alerts.ts) cover it.
import type { Role } from "./api";

export type PushData = { role?: Role; id?: number; link?: string | null };
export function setupPush(_onArrive: (d: PushData) => void, _onOpen: (d: PushData) => void): () => void {
  return () => null;
}
export async function registerPush(_role: Role): Promise<string | null> {
  return null;
}
export async function unregisterPush(_role: Role, _token: string) {}
