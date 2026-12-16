// The provider's deliveries: on the go, then done.
import { useCallback, useState } from "react";
import { router, useFocusEffect } from "expo-router";
import { Truck } from "lucide-react-native";
import { api } from "@/lib/api";
import { kwacha, shortDate } from "@/lib/format";
import { headline, isActiveBooking } from "@/lib/transport";
import { useProvider } from "@/lib/transport";
import { Badge, Chips, Empty, ErrorNote, Loading, Row, Screen, Small } from "@/ui/kit";
import { C, S } from "@/ui/theme";

export default function Deliveries() {
  const { driver } = useProvider();
  const [tab, setTab] = useState<"now" | "done">("now");
  const [items, setItems] = useState<any[] | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setError("");
    try { setItems((await api<any[]>("transport", "/api/transport/bookings")).data); } catch (e: any) { setError(e.message); }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const list = (items || []).filter((b) => (tab === "now" ? isActiveBooking(b) : !isActiveBooking(b)));
  return (
    <Screen tabs title="Deliveries" onRefresh={load}>
      <Chips options={[["now", "On the go"], ["done", "Done"]]} value={tab} onChange={setTab} style={{ marginBottom: S.sm }} />
      {error ? <ErrorNote message={error} onRetry={load} /> : null}
      {!items ? <Loading /> : !list.length ? <Empty title={tab === "now" ? "Nothing on the go" : "No finished deliveries yet"} text={tab === "now" ? "Accepted requests appear here." : undefined} /> : list.map((b, i) => (
        <Row key={b.id} icon={<Truck size={18} color={C.green} />} title={`${b.from_area || ""} → ${b.to_area || ""}`}
          subtitle={`${b.reference} · ${b.cargo_summary || ""}${b.driver_name && !driver ? ` · ${b.driver_name}` : ""}`}
          right={tab === "now" ? <Badge label={headline(b.status)} tone={b.status === "in_transit" ? "good" : "info"} /> : <Small>{driver ? shortDate(b.completed_at || b.updated_at) : kwacha(b.provider_earning)}</Small>}
          chevron last={i === list.length - 1} onPress={() => router.push(`/transport/delivery/${b.id}`)} />
      ))}
    </Screen>
  );
}
