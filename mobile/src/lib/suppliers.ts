// Trusted suppliers (Browse by Suppliers): what /api/suppliers returns.
export type Supplier = { slug: string; name: string; logo: string; url: string | null; product_count?: number; kinds?: Record<string, number> };

// The kinds a supplier's products can be (as on the website).
export const SUPPLY_KIND_NAMES: Record<string, string> = { livestock: "Livestock", feed: "Feed & Fodder", manure: "Manure & Compost", equipment: "Farm Equipment" };

// A place a supplier's products are collected from (/api/suppliers/:slug/pickups).
// km: how far it is from the buyer, once they've asked for "Near me".
export type Pickup = { key: string; label: string; district: string | null; province: string | null; lat: number | null; lng: number | null; product_count: number; km?: number | null };
