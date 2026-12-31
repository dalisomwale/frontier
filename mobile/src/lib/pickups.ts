// Pickup points: where a listing is collected from.
//
// Sellers: their main pickup point and store branches (/api/seller/me/pickups),
// shown by the place they chose. Customers: a listing's `pickup` (key, name,
// label, km once they've used Near me) and the points to filter by
// (/api/pickups).
import { api } from "./api";

// One of the seller's pickup points (id null = the main one).
export type SellerPoint = {
  id: number | null; main: boolean; name: string | null; district: string | null; province: string | null;
  address: string | null; lat: number | null; lng: number | null; set: boolean; listing_count: number;
};

// A listing's pickup point, as customers see it.
export type ListingPickup = { key: string; name: string | null; district: string | null; province: string | null; label: string; km?: number };

// How a seller's pickup point is shown: the place they chose.
export const pointLabel = (p: SellerPoint | null | undefined) =>
  !p ? "" : p.address || p.name || p.district || p.province || "Pickup point";

export async function loadSellerPoints(): Promise<SellerPoint[]> {
  const { data } = await api<SellerPoint[]>("seller", "/api/seller/me/pickups");
  return data || [];
}

// A pickup point just added from the listing form: the form picks it when
// the seller comes back.
let added: number | null = null;
export const noteAdded = (id: number) => { added = id; };
export const takeAdded = () => { const id = added; added = null; return id; };

// The customer's position once they've used Near me (this session): cards
// and listing details then say how far each pickup point is.
let near: { lat: number; lng: number } | null = null;
export const setNear = (p: { lat: number; lng: number } | null) => { near = p; };
export const nearParam = () => (near ? `${near.lat.toFixed(5)},${near.lng.toFixed(5)}` : "");

export const kmText = (km: number) => (km < 1 ? "under 1 km" : km < 10 ? `${km.toFixed(1)} km` : `${Math.round(km)} km`);

// "Ngokwam Street, Munali, Lusaka · 3.2 km" for a card.
export function pickupText(item: { pickup?: ListingPickup | null; location?: string | null }) {
  const p = item.pickup;
  if (!p) return item.location || "";
  return p.km != null ? `${p.label} · ${kmText(p.km)}` : p.label;
}
