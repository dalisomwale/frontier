// The delivery booked on the Book Delivery page, shared with the checkout:
// where to (point, province, district, address), who receives it, and
// whether the buyer chose delivery or self collection. Kept for the session,
// so the next checkout starts from the last delivery point.
import { useSyncExternalStore } from "react";
import type { Point } from "@/ui/place";

export type Booking = {
  point: Point;
  place: string; // what the map shows for the point
  province: string;
  district: string;
  address: string;
  contact_name: string;
  contact_phone: string;
  notes: string;
};
export type Mode = "transport" | "collect";

let state: { booking: Booking | null; mode: Mode } = { booking: null, mode: "collect" };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => { listeners.delete(f); };
};

// Confirm delivery: the checkout switches to delivery to this point.
export function confirmBooking(booking: Booking) {
  state = { booking, mode: "transport" };
  emit();
}
export function setMode(mode: Mode) {
  if (state.mode === mode) return;
  state = { ...state, mode };
  emit();
}

// The checkout's items, for pricing the delivery on the Book Delivery page.
let items: { id: number; qty: number }[] = [];
export const setBookingItems = (lines: { id: number; qty: number }[]) => { items = lines.map((l) => ({ id: l.id, qty: l.qty })); };
export const getBookingItems = () => items;

export function useBooking() {
  return useSyncExternalStore(subscribe, () => state);
}
