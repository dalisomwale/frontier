// One order for the seller: hand it over. Without Frontier transport: say
// how it went (delivered / collected) with photos, then mark it handed over
// once the buyer confirms. With Frontier transport: mark the goods ready,
// record the collection (photos and quantities), confirm the driver's.
import { useCallback, useState } from "react";
import { View } from "react-native";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { api, ApiError, appendFile } from "@/lib/api";
import { kwacha, stamp } from "@/lib/format";
import { SellerOrder } from "@/lib/sellerOrders";
import { Check, PackageCheck, Truck, Users } from "lucide-react-native";
import { Button, ErrorNote, Field, H2, Label, Loading, Note, Options, Screen, Small, Stepper, Txt } from "@/ui/kit";
import PhotoSlots, { Photo } from "@/ui/PhotoSlots";
import Timeline, { Step } from "@/ui/Timeline";
import { C, F, S } from "@/ui/theme";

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

  if (!o) return <Screen back="back">{message ? <ErrorNote message={message} /> : <Loading />}</Screen>;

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
    <Screen back="back" title={`${o.title} × ${o.quantity}`} subtitle={`${t?.destination?.district ? `To ${t.destination.district}` : o.reference} · ${kwacha(o.total)}`}>
      {message ? <ErrorNote message={message} /> : null}
      {done ? <Note tone="good">{done}</Note> : null}
      {o.status === "cancelled" ? <Note tone="bad">This order was cancelled.</Note> : <View style={{ marginTop: S.sm }}><Timeline steps={progress(o, t)} /></View>}

      {/* Without Frontier transport */}
      {!o.transport && o.can_send ? (
        <View style={{ marginTop: S.xl }}>
          <H2 style={{ marginBottom: S.sm }}>Hand it over</H2>
          <Options options={[["delivered", "I delivered it", <Truck key="d" size={26} color={C.green} />], ["collected", "Customer collected", <Users key="c" size={26} color={C.green} />]]} value={method} onChange={setMethod} />
          {errors.method ? <Small style={{ color: C.redText, marginTop: 4 }}>{errors.method}</Small> : null}
          <Label style={{ marginTop: S.lg, marginBottom: 8 }}>Photos</Label>
          <PhotoSlots photos={photos} onChange={setPhotos} error={errors.images} size={100} />
          <Field label="Note (optional)" value={note} onChangeText={setNote} multiline box={{ marginTop: S.md }} />
          <Button title="Handed over" icon={<Check size={18} color="#fff" />} loading={busy} disabled={!method} onPress={() => act(sent, "Saved. The customer is asked to confirm.")} />
        </View>
      ) : null}
      {!o.transport && o.can_hand_over ? (
        <View style={{ marginTop: S.xl }}>
          <Note tone="good">The customer confirmed they received it.</Note>
          <Button title="Handed over" icon={<Check size={18} color="#fff" />} loading={busy} onPress={() => act(() => api("seller", `/api/seller/orders/${o.id}/handover`, { body: {} }), "Handed over. Your payout is on its way.")} />
        </View>
      ) : null}

      {/* With Frontier transport */}
      {t ? (
        <View style={{ marginTop: S.xl }}>
          <H2 style={{ marginBottom: 4 }}>Frontier transport</H2>
          <Small>{t.status_label}{t.provider?.name ? ` · ${t.provider.name}` : ""}{t.vehicle?.registration ? ` · ${t.vehicle.registration}` : ""}</Small>
          {collecting && !t.times?.seller_ready_at ? (
            <Button title="My goods are ready" icon={<PackageCheck size={18} color="#fff" />} loading={busy} style={{ marginTop: S.md }}
              onPress={() => act(() => api("seller", `/api/seller/transport/${t.id}/ready`, { body: {} }), "The driver has been told.")} />
          ) : null}
          {collecting && !sellerRecorded ? (
            <View style={{ marginTop: S.lg }}>
              <Label style={{ marginBottom: 10, fontSize: 15 }}>How many did you give the driver?</Label>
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
              <Label style={{ marginTop: S.sm, marginBottom: 8 }}>Photos</Label>
              <PhotoSlots photos={photos} onChange={setPhotos} error={errors.images} size={100} />
              <Field label="Note (optional)" placeholder="Anything different from the order?" value={note} onChangeText={setNote} multiline error={errors.note} box={{ marginTop: S.md }} />
              <Button title="Given to the driver" icon={<Check size={18} color="#fff" />} loading={busy} onPress={() => act(collection, "Collection recorded.")} />
            </View>
          ) : null}
          {status === "collection_submitted" ? (
            <Button title="Yes, the driver has it" icon={<Check size={18} color="#fff" />} loading={busy} style={{ marginTop: S.md }}
              onPress={() => act(() => api("seller", `/api/seller/transport/${t.id}/confirm`, { body: {} }), "Collection confirmed. The delivery can start.")} />
          ) : null}
        </View>
      ) : null}
    </Screen>
  );
}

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
