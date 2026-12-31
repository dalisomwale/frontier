// One order for the seller: hand it over. Without Frontier transport: say
// how it went (delivered / collected) with photos, then mark it handed over
// once the buyer confirms. With Frontier transport: mark the goods ready,
// record the collection (photos and quantities), confirm the driver's.
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { api, ApiError, appendFile } from "@/lib/api";
import { fullDate, kwacha, stamp } from "@/lib/format";
import { SellerOrder } from "@/lib/sellerOrders";
import { Check, ExternalLink, PackageCheck, Truck, Users } from "lucide-react-native";
import { ErrorNote, Loading, Note, Options, Small, Stepper, Txt } from "@/ui/kit";
import PhotoSlots, { Photo } from "@/ui/PhotoSlots";
import Timeline, { Step } from "@/ui/Timeline";
import { C, F, S } from "@/ui/theme";
import { Fact, GoldButton, SellerPage, W, WCard, WField, WLabel } from "@/features/seller/kit";
import { OrderPill } from "../(tabs)/orders";

const Btn = ({ title, onPress, loading, disabled, style }: { title: string; onPress: () => void; loading?: boolean; disabled?: boolean; style?: any }) => (
  <GoldButton title={title} icon={<Check size={18} color={W.goldInk} />} onPress={onPress} loading={loading} disabled={disabled} style={[{ marginTop: S.md }, style]} />
);

export default function SellerOrderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [o, setO] = useState<SellerOrder | null>(null);
  const [t, setT] = useState<any>(null); // the Frontier transport booking
  const [method, setMethod] = useState<"delivered" | "collected" | null>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [note, setNote] = useState("");
  const [qty, setQty] = useState<Record<number, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setMessage("");
    try {
      const list = (await api<SellerOrder[]>("seller", "/api/seller/orders")).data;
      const found = list.find((x) => String(x.id) === String(id)) || null;
      setO(found);
      if (found?.transport) setT((await api("seller", `/api/seller/transport/${found.transport.id}`)).data);
    } catch (e: any) {
      setMessage(e.message);
    }
  }, [id]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function act(fn: () => Promise<any>, ok: string) {
    setBusy(true);
    setErrors({});
    setMessage("");
    setDone("");
    try {
      const res = await fn();
      setDone(res?.message || ok);
      setPhotos([]);
      setNote("");
      await load();
    } catch (e) {
      const err = e as ApiError;
      setErrors(err.errors || {});
      if (!Object.keys(err.errors || {}).length) setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  const crumbs = [{ label: "Orders", onPress: () => router.navigate("/seller/orders") }, { label: o?.reference || "Order" }];
  if (!o) return <SellerPage title="Orders" crumbs={crumbs}>{message ? <ErrorNote message={message} /> : <Loading />}</SellerPage>;

  const sent = async () => {
    const form = new FormData();
    form.append("method", method || "");
    if (note.trim()) form.append("note", note.trim());
    for (const p of photos) await appendFile(form, "images", p);
    return api("seller", `/api/seller/orders/${o.id}/sent`, { body: form, form: true });
  };
  const collection = async () => {
    const form = new FormData();
    for (const ord of t.orders || []) form.append(`qty_${ord.id}`, qty[ord.id] ?? String(ord.quantity));
    if (note.trim()) form.append("note", note.trim());
    for (const p of photos) await appendFile(form, "images", p);
    return api("seller", `/api/seller/transport/${t.id}/collection`, { body: form, form: true });
  };

  const status = t?.status;
  const collecting = ["awaiting_collection", "collection_submitted"].includes(status);
  const sellerRecorded = (t?.submissions || []).some((s: any) => s.stage === "seller_collection" || s.kind === "seller_collection");

  return (
    <SellerPage title="Orders" crumbs={crumbs} onRefresh={load}>
      {message ? <ErrorNote message={message} /> : null}
      {done ? <Note tone="good">{done}</Note> : null}
      <View style={st.head}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={st.title} accessibilityRole="header">{o.title}</Text>
          <Text style={st.date}>{fullDate(o.ordered_at)}</Text>
        </View>
        <OrderPill o={o} large />
      </View>

      <WCard style={st.gap}>
        {o.status === "cancelled" ? <Note tone="bad">This order was cancelled.</Note> : <Timeline steps={progress(o, t)} />}
      </WCard>

      <WCard style={st.gap}>
        <Fact label="Quantity" value={o.units} />
        <Fact label="Total" value={kwacha(o.total)} />
        <Fact label="Payment" value={o.paid ? "Paid" : "Arranged by Frontier"} last={!o.livestock_id} />
        {o.livestock_id ? (
          <View style={[st.factRow]}>
            <Text style={st.factLabel}>Listing</Text>
            <Pressable onPress={() => router.push(`/shop/listing/${o.livestock_id}`)} hitSlop={8} accessibilityRole="link" accessibilityLabel="View listing">
              <ExternalLink size={18} color={W.green} />
            </Pressable>
          </View>
        ) : null}
      </WCard>

      {/* Without Frontier transport */}
      {!o.transport && o.can_send ? (
        <WCard title="Hand it over" style={st.gap}>
          <Options options={[["delivered", "I delivered it", <Truck key="d" size={26} color={C.green} />], ["collected", "Customer collected", <Users key="c" size={26} color={C.green} />]]} value={method} onChange={setMethod} />
          {errors.method ? <Small style={{ color: C.redText, marginTop: 4 }}>{errors.method}</Small> : null}
          <View style={{ marginTop: S.lg }}><WLabel label="Photos" required /></View>
          <PhotoSlots photos={photos} onChange={setPhotos} error={errors.images} size={100} />
          <WField label="Note (optional)" value={note} onChangeText={setNote} multiline box={{ marginTop: S.md }} />
          <Btn title="Handed over" loading={busy} disabled={!method} onPress={() => act(sent, "Saved. The customer is asked to confirm.")} />
        </WCard>
      ) : null}
      {!o.transport && o.can_hand_over ? (
        <WCard title="Hand it over" style={st.gap}>
          <Note tone="good">The customer confirmed they received it.</Note>
          <Btn title="Mark as handed over" loading={busy} onPress={() => act(() => api("seller", `/api/seller/orders/${o.id}/handover`, { body: {} }), "Handed over. Your payout is on its way.")} />
        </WCard>
      ) : null}

      {/* With Frontier transport */}
      {t ? (
        <WCard title={`Transport ${t.reference || ""}`.trim()} style={st.gap}>
          <Small>{t.status_label}{t.provider?.name ? ` · ${t.provider.name}` : ""}{t.vehicle?.registration ? ` · ${t.vehicle.registration}` : ""}</Small>
          {collecting && !t.times?.seller_ready_at ? (
            <GoldButton title="My goods are ready" icon={<PackageCheck size={18} color={W.goldInk} />} loading={busy} style={{ marginTop: S.md }}
              onPress={() => act(() => api("seller", `/api/seller/transport/${t.id}/ready`, { body: {} }), "The driver has been told.")} />
          ) : null}
          {collecting && !sellerRecorded ? (
            <View style={{ marginTop: S.lg }}>
              <WLabel label="How many did you give the driver?" />
              {(t.orders || []).map((ord: any) => {
                const n = Number(qty[ord.id] ?? ord.quantity);
                return (
                  <View key={ord.id} style={{ flexDirection: "row", alignItems: "center", gap: 12, marginBottom: S.md }}>
                    <View style={{ flex: 1 }}>
                      <Txt style={{ fontFamily: F.bold }} numberOfLines={2}>{ord.title || ord.livestock_title}</Txt>
                      <Small>Ordered {ord.quantity}</Small>
                      {errors[`qty_${ord.id}`] ? <Small style={{ color: C.redText }}>{errors[`qty_${ord.id}`]}</Small> : null}
                    </View>
                    <Stepper value={n} min={0} max={Number(ord.quantity)} label={ord.title || "items"} onChange={(v) => setQty((q) => ({ ...q, [ord.id]: String(v) }))} />
                  </View>
                );
              })}
              <WLabel label="Photos" />
              <PhotoSlots photos={photos} onChange={setPhotos} error={errors.images} size={100} />
              <WField label="Note (optional)" placeholder="Anything different from the order?" value={note} onChangeText={setNote} multiline error={errors.note} box={{ marginTop: S.md }} />
              <Btn title="Given to the driver" loading={busy} onPress={() => act(collection, "Collection recorded.")} />
            </View>
          ) : null}
          {status === "collection_submitted" ? (
            <Btn title="Yes, the driver has it" loading={busy} onPress={() => act(() => api("seller", `/api/seller/transport/${t.id}/confirm`, { body: {} }), "Collection confirmed. The delivery can start.")} />
          ) : null}
        </WCard>
      ) : null}
    </SellerPage>
  );
}

const st = StyleSheet.create({
  gap: { marginBottom: 14 },
  head: { flexDirection: "row", alignItems: "flex-start", gap: 12, marginBottom: 14 },
  title: { fontFamily: F.bold, fontSize: 20, color: W.ink, lineHeight: 26 },
  date: { fontFamily: F.regular, fontSize: 13.5, color: W.muted, marginTop: 2 },
  factRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 12 },
  factLabel: { fontFamily: F.regular, fontSize: 14.5, color: W.muted },
});

// The order's steps, from what has happened so far.
function progress(o: SellerOrder, t: any): Step[] {
  const tm = t?.times || {};
  const raw: [string, string | null, boolean][] = t
    ? [
        ["Paid", stamp(tm.paid_at || o.ordered_at), o.paid],
        ["Provider assigned", t.provider?.name || null, Boolean(tm.accepted_at)],
        ["Collected", tm.collection_confirmed_at ? `From your farm, ${stamp(tm.collection_confirmed_at).replace(/^\w+ /, "")}` : null, Boolean(tm.collection_confirmed_at)],
        ["On the way to the customer", tm.started_at ? stamp(tm.started_at) : null, Boolean(tm.arrived_at || tm.completed_at)],
        ["Delivered", tm.completed_at ? stamp(tm.completed_at) : null, Boolean(tm.completed_at)],
        ["Paid to you", o.seller_paid_at ? stamp(o.seller_paid_at) : null, Boolean(o.seller_paid_at)],
      ]
    : [
        ["Paid", stamp(o.ordered_at), o.paid],
        [o.sent_method === "collected" ? "Customer collected" : "Handed over", stamp(o.sent_at || o.handed_over_at), Boolean(o.sent_at || o.handed_over_at)],
        ["Customer confirmed", stamp(o.received_at), Boolean(o.received_at || o.handed_over_at)],
        ["Paid to you", stamp(o.seller_paid_at), Boolean(o.seller_paid_at)],
      ];
  const next = raw.findIndex(([, , d]) => !d);
  return raw.map(([title, sub, d], i) => ({ title, sub: d || i === next ? sub : null, state: d ? "done" : i === next ? "now" : "todo" }));
}
