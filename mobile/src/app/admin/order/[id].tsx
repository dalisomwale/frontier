// Admin 07 Order: the order's facts beside its timeline. Changes (status,
// hand-over, payouts) are made in the web admin.
import { useCallback, useState } from "react";
import { Text, useWindowDimensions, View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { api } from "@/lib/api";
import { kwacha, stamp } from "@/lib/format";
import Shell, { openWebAdmin } from "@/features/admin/Shell";
import { Button, Card, ErrorNote, H2, Loading } from "@/ui/kit";
import Timeline, { Step } from "@/ui/Timeline";
import { C, F, S } from "@/ui/theme";

const OPERATOR: Record<string, string> = { airtel: "Airtel Money", mtn: "MTN MoMo", zamtel: "Zamtel Kwacha" };

function steps(o: any): Step[] {
  const t = o.transport;
  const raw: [string, string | null, boolean][] = [
    ["Ordered", stamp(o.created_at), true],
    ["Paid", stamp(o.paid_at), o.payment_status === "paid"],
    ...(t ? [["Frontier transport", t.status_label, ["completed"].includes(t.status)] as [string, string, boolean]] : []),
    [o.sent_method === "collected" ? "Customer collected" : "Handed over", stamp(o.sent_at || o.handed_over_at), Boolean(o.sent_at || o.handed_over_at)],
    ["Customer confirmed", stamp(o.received_at), Boolean(o.received_at)],
    ["Seller paid", stamp(o.seller_paid_at), Boolean(o.seller_paid_at)],
  ];
  if (o.status === "cancelled") return [...raw.filter(([, , d]) => d).map(([title, sub]) => ({ title, sub, state: "done" as const })), { title: "Cancelled", sub: stamp(o.updated_at), state: "now" }];
  const next = raw.findIndex(([, , d]) => !d);
  return raw.map(([title, sub, d], i) => ({ title, sub: d || i === next ? sub : null, state: d ? "done" : i === next ? "now" : "todo" }));
}

function Line({ label, value }: { label: string; value?: string | null }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.line }}>
      <Text style={{ fontFamily: F.regular, fontSize: 13.5, color: C.muted }}>{label}</Text>
      <Text style={{ fontFamily: F.semibold, fontSize: 13.5, color: C.ink, flexShrink: 1, textAlign: "right" }}>{value || "–"}</Text>
    </View>
  );
}

export default function AdminOrder() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { width } = useWindowDimensions();
  const [o, setO] = useState<any>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try { setO((await api("admin", `/api/admin/orders/${id}`)).data); } catch (e: any) { setError(e.message); }
  }, [id]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const paidWith = o ? (o.payment_method === "card" ? `Card${o.card_last4 ? ` ·••• ${o.card_last4}` : ""}` : OPERATOR[o.mobile_operator] || "Mobile money") : "";
  return (
    <Shell active="orders" title={o ? `Order ${o.reference}` : "Order"}
      action={<Button title="Open in web admin" small onPress={() => openWebAdmin(`/admin/orders?id=${id}`)} />}>
      {error ? <ErrorNote message={error} onRetry={load} /> : null}
      {!o ? (error ? null : <Loading />) : (
        <View style={{ flexDirection: width >= 980 ? "row" : "column", gap: S.md, alignItems: "flex-start" }}>
          <Card style={{ flex: 1.3, alignSelf: "stretch" }}>
            <H2 style={{ marginBottom: 4 }}>Order</H2>
            <Line label="Customer" value={o.full_name} />
            <Line label="Seller" value={o.seller_name || "Frontier"} />
            <Line label="Items" value={`${o.livestock_title} × ${o.quantity}`} />
            <Line label="Total" value={kwacha(o.total)} />
            <Line label="Delivery" value={o.transport ? `Frontier transport · ${o.transport.reference}` : o.delivery === "deliver" ? o.delivery_address : "Customer collects"} />
            <Line label="Paid with" value={paidWith} />
            <Line label="Payment reference" value={o.payment_reference} />
          </Card>
          <Card style={{ flex: 1, alignSelf: "stretch" }}>
            <H2 style={{ marginBottom: S.md }}>Timeline</H2>
            <Timeline steps={steps(o)} />
          </Card>
        </View>
      )}
      <View style={{ alignItems: "flex-start" }}>
        <Button title="All orders" variant="outline" small onPress={() => router.replace("/admin/orders")} />
      </View>
    </Shell>
  );
}
