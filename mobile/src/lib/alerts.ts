// New notifications while the app is open: a pop-up at the top of the
// screen (AlertToast) and a short chime. They come from the unread check
// (every 20 seconds, and at once when a push arrives).
import { useSyncExternalStore } from "react";
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import type { Role } from "./api";

export type Alert = { key: string; role: Role; id: number; title: string; body?: string | null; link?: string | null };

let current: Alert | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => { listeners.delete(f); };
};

let player: AudioPlayer | null = null;
let modeSet = false;
function chime() {
  try {
    if (!modeSet) {
      modeSet = true;
      // Quiet when the phone is on silent; doesn't stop the person's music.
      setAudioModeAsync({ playsInSilentMode: false, interruptionMode: "mixWithOthers" }).catch(() => null);
    }
    if (!player) player = createAudioPlayer(require("../../assets/sounds/alert.wav"));
    player.seekTo(0).catch(() => null);
    player.play();
  } catch {
    // No sound (the browser blocks it before a tap, or audio is off): the pop-up still shows.
  }
}

// One or more new notifications for an account: pop up the newest, ring once.
export function announce(role: Role, rows: { id: number; title: string; body?: string | null; link?: string | null }[]) {
  if (!rows.length) return;
  const n = rows[0];
  const more = rows.length - 1;
  current = {
    key: `${role}:${n.id}`, role, id: n.id,
    title: n.title,
    body: more ? `${n.body ? `${n.body} · ` : ""}and ${more} more` : n.body,
    link: n.link,
  };
  emit();
  chime();
}

export function dismissAlert() {
  current = null;
  emit();
}

export function useAlert() {
  return useSyncExternalStore(subscribe, () => current);
}

// A notification tapped while the app was closed: opened once the app is up.
let pending: { role: Role; link?: string | null } | null = null;
export const setPendingOpen = (p: typeof pending) => { pending = p; };
export const takePendingOpen = () => {
  const p = pending;
  pending = null;
  return p;
};
