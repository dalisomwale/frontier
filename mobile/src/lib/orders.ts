// A buyer's order: what to call where it is, and whether it's still going.
export type Order = {
  id: number; reference: string; checkout_reference: string; checkout_id: number; title: string; livestock_id: number;
  thumb_path: string | null; quantity: number; units: string; total: number; stage: "unpaid" | "paid" | "sent" | "received" | "completed" | "cancelled";
  paid: boolean; paid_with: string | null; ordered_at: string; paid_at: string | null; sent_method: string | null; sent_at: string | null;
  received_at: string | null; pay_url: string | null; photos: any[]; delivery_option: "transport" | "collect" | null;
  transport: { id: number; reference: string; status: string; status_label: string; group: string; fee: number } | null;
  platform_rating: { rated: boolean; stars: number | null };
  seller_review?: { can: boolean; stars: number | null };
};

export function statusText(o: Order) {
  if (o.stage === "cancelled") return "Cancelled";
  if (o.stage === "completed") return "Completed";
  if (o.stage === "received") return "Received";
  if (o.stage === "unpaid") return "Waiting for payment";
  if (o.transport && !["closed", "completed"].includes(o.transport.group)) {
    if (o.transport.status === "awaiting_confirmation") return "Delivered: confirm receipt";
    return o.transport.status_label;
  }
  if (o.stage === "sent") return o.sent_method === "collected" ? "Collected: confirm receipt" : "Delivered: confirm receipt";
  return "Paid";
}

export const isActive = (o: Order) => !["completed", "cancelled", "received"].includes(o.stage) || (o.transport?.status === "awaiting_confirmation");

// The four steps of the tracking bar: Ordered, Paid, Handed over, Receive.
export function stepOf(o: Order) {
  if (o.stage === "received" || o.stage === "completed") return 4;
  if (o.stage === "sent" || ["in_transit", "arrived", "delivery_submitted", "awaiting_confirmation", "disputed"].includes(o.transport?.status || "")) return 3;
  if (o.paid) return 2;
  return 1;
}

export function headline(o: Order) {
  if (o.stage === "cancelled") return "Cancelled";
  if (o.stage === "unpaid") return "Waiting for payment";
  if (o.stage === "received" || o.stage === "completed") return "Received";
  if (o.transport) {
    const t = o.transport.status;
    if (t === "awaiting_confirmation" || t === "delivery_submitted") return "Delivered";
    if (t === "in_transit") return "On its way";
    if (t === "arrived") return "Arrived";
    if (t === "disputed") return "Problem reported";
    if (["awaiting_collection", "provider_accepted", "vehicle_selected", "collection_submitted", "collection_confirmed"].includes(t)) return "Being collected";
    if (["awaiting_provider", "payment_confirmed", "awaiting_reassignment"].includes(t)) return "Finding transport";
    return o.transport.status_label;
  }
  if (o.stage === "sent") return o.sent_method === "collected" ? "Collected" : "Delivered";
  return "Being prepared";
}
