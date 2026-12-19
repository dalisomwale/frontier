// Transport 09 My deliveries: all of them (those on the go first), or only
// the delivered or cancelled ones, each with its state.
import { useCallback, useState } from "react";
import { router, useFocusEffect } from "expo-router";
import { Truck } from "lucide-react-native";
import { api } from "@/lib/api";
import { shortDate } from "@/lib/format";
import { headline, isActiveBooking, useProvider } from "@/lib/transport";
import { Badge, Chips, Empty, ErrorNote, Loading, Row, Screen } from "@/ui/kit";
import { C, S, Tone } from "@/ui/theme";

type Tab = "all" | "done" | "cancelled";
const CANCELLED = ["cancelled", "refunded", "refund_pending"];

function state(b: any): [string, Tone] {
  if (CANCELLED.includes(b.status)) return ["Cancelled", "off"];
  if (!isActiveBooking(b)) return ["Delivered", "good"];
  if (b.status === "disputed") return [headline(b.status), "bad"];
  return [headline(b.status), "warn"];
}

export default function Deliveries() {
  const { driver } = useProvider();
  const [tab, setTab] = useState<Tab>("all");
  const [items, setItems] = useState<any[] | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setError("");
    try { setItems((await api<any[]>("transport", "/api/transport/bookings")).data); } catch (e: any) { setError(e.message); }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const all = items || [];
  const list = tab === "all"
    ? [...all.filter(isActiveBooking), ...all.filter((b) => !isActiveBooking(b))]
    : all.filter((b) => (tab === "cancelled" ? CANCELLED.includes(b.status) : !isActiveBooking(b) && !CANCELLED.includes(b.status)));
  return (
    <Screen tabs title="Deliveries" onRefresh={load}>
      <Chips<Tab> options={[["all", "All"], ["done", "Delivered"], ["cancelled", "Cancelled"]]} value={tab} onChange={setTab} style={{ marginBottom: S.sm }} />
      {error ? <ErrorNote message={error} onRetry={load} /> : null}
      {!items ? <Loading /> : !list.length ? (
        <Empty art="truck" title={tab === "all" ? "No deliveries yet" : tab === "done" ? "Nothing delivered yet" : "Nothing cancelled"} text={tab === "all" ? "Accepted requests appear here." : undefined} />
      ) : list.map((b, i) => {
        const [label, tone] = state(b);
        return (
          <Row key={b.id} icon={<Truck size={18} color={C.green} />} title={`${b.from_area || ""} → ${b.to_area || ""}`}
            subtitle={[shortDate(b.completed_at || b.created_at), b.cargo_summary, b.driver_name && !driver ? b.driver_name : null].filter(Boolean).join(" · ")}
            right={<Badge label={label} tone={tone} />} last={i === list.length - 1} onPress={() => router.push(`/transport/delivery/${b.id}`)} />
        );
      })}
    </Screen>
  );
}
