// Transport provider helpers: the booking statuses in plain words, and who
// is signed in (the company or one of its drivers).
import { useSession } from "./session";

export function useProvider() {
  const { accounts } = useSession();
  const me = accounts.transport || {};
  return { me, driver: me.role === "driver", company: me.kind === "company", approved: me.status === "approved" };
}

export function headline(status: string) {
  switch (status) {
    case "provider_accepted": case "vehicle_selected": case "awaiting_collection": return "Go to the pickup";
    case "collection_submitted": return "Waiting for the seller";
    case "collection_confirmed": return "Ready to go";
    case "in_transit": return "On the way";
    case "arrived": return "Arrived";
    case "delivery_submitted": case "awaiting_confirmation": return "Delivered";
    case "completed": return "Completed";
    case "disputed": return "Problem reported";
    case "cancelled": return "Cancelled";
    default: return "Delivery";
  }
}

export const ACTIVE_GROUPS = ["active", "open", "current"];
export const isActiveBooking = (b: any) => !["completed", "cancelled", "refunded", "refund_pending", "awaiting_confirmation", "delivery_submitted"].includes(b.status);

export const duration = (min?: number | null) => {
  if (!min && min !== 0) return "";
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h ? `${h} h ${m} min` : `${m} min`;
};
