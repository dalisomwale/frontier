// Trusted suppliers (Browse by Suppliers): what /api/suppliers returns.
export type Supplier = { slug: string; name: string; logo: string; url: string | null; product_count?: number; kinds?: Record<string, number> };

// The kinds a supplier's products can be (as on the website).
export const SUPPLY_KIND_NAMES: Record<string, string> = { livestock: "Livestock", feed: "Feed & Fodder", manure: "Manure & Compost", equipment: "Farm Equipment" };
