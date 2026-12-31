// A seller's order: what it needs from them next.
export type SellerOrder = {
  id: number; reference: string; livestock_id: number; title: string; thumb_path: string | null; location: string; quantity: number; units: string;
  total: number; status: string; paid: boolean; ordered_at: string; handover_method: string | null; handed_over_at: string | null; handed_over_by: string | null;
  received_at: string | null; sent_method: string | null; sent_at: string | null; seller_paid_at: string | null; can_send: boolean; can_hand_over: boolean;
  photos: any[]; transport: { id: number; reference: string; status: string; status_label: string; group: string } | null;
};

// Still waiting on the seller (or on the hand-over to finish).
export const toHandOver = (o: SellerOrder) =>
  o.status !== "cancelled" && !o.handed_over_at && (o.paid || o.can_send || o.can_hand_over);

export function nextStep(o: SellerOrder): string {
  if (o.status === "cancelled") return "Cancelled";
  if (o.seller_paid_at) return "Paid to you";
  if (o.handed_over_at) return "Handed over · payout due";
  if (o.transport) {
    const t = o.transport.status;
    if (["payment_confirmed", "awaiting_provider", "awaiting_reassignment"].includes(t)) return "Frontier transport · finding a driver";
    if (["provider_accepted", "vehicle_selected", "awaiting_collection"].includes(t)) return "Frontier transport · get it ready";
    if (t === "collection_submitted") return "Frontier transport · confirm the collection";
    return `Frontier transport · ${o.transport.status_label.toLowerCase()}`;
  }
  if (o.can_send) return "Deliver it or let the customer collect";
  if (o.can_hand_over) return "Customer confirmed · mark as handed over";
  if (o.sent_at) return "Waiting for the customer to confirm";
  if (!o.paid) return "Waiting for payment";
  return "Paid";
}

// The website's order tabs and status pills.
export const ORDER_TABS: [string, string][] = [
  ["all", "All"], ["send", "To deliver"], ["buyer", "Waiting for customer"], ["open", "To hand over"],
  ["payout", "Awaiting payment"], ["completed", "Completed"], ["cancelled", "Cancelled"],
];
const isOpen = (o: SellerOrder) => o.status !== "cancelled" && o.status !== "completed";
export function inOrderTab(o: SellerOrder, tab: string) {
  if (tab === "all") return true;
  if (tab === "send") return isOpen(o) && !o.sent_at;
  if (tab === "open") return isOpen(o) && Boolean(o.received_at) && !o.handed_over_at;
  if (tab === "buyer") return isOpen(o) && Boolean(o.sent_at) && !o.received_at;
  if (tab === "payout") return Boolean(o.handed_over_at) && !o.seller_paid_at && o.status !== "cancelled";
  if (tab === "completed") return o.status === "completed" && !(o.handed_over_at && !o.seller_paid_at);
  return o.status === tab;
}
// [label, tone]: act = needs the seller, open = waiting on someone else.
export function orderPill(o: SellerOrder): [string, "act" | "open" | "done" | "off"] {
  if (o.status === "cancelled") return ["Cancelled", "off"];
  if (o.transport && !o.handed_over_at) {
    const needsMe = ["awaiting_collection", "collection_submitted"].includes(o.transport.status);
    return [needsMe ? "Transport collection" : o.transport.status_label, needsMe ? "act" : "open"];
  }
  if (o.handed_over_at && !o.seller_paid_at) return ["Awaiting payment", "open"];
  if (o.status === "completed") return ["Completed", "done"];
  if (o.received_at) return ["To hand over", "act"];
  if (o.sent_at) return ["Waiting for customer", "open"];
  return ["To deliver", "act"];
}
