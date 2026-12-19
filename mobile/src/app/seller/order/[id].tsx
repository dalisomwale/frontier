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
import { Button, ErrorNote, Field, H2, Label, Loading, Note, Options, Screen, Small } from "@/ui/kit";
import PhotoSlots, { Photo } from "@/ui/PhotoSlots";
import Timeline, { Step } from "@/ui/Timeline";
import { C, S } from "@/ui/theme";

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
          <Options options={[["delivered", "I delivered it"], ["collected", "Customer collected"]]} value={method} onChange={setMethod} />
          {errors.method ? <Small style={{ color: C.redText, marginTop: 4 }}>{errors.method}</Small> : null}
          <Label style={{ marginTop: S.lg, marginBottom: 8 }}>Photos of what you handed over</Label>
          <PhotoSlots photos={photos} onChange={setPhotos} error={errors.images} />
          <Field placeholder="Note (optional)" value={note} onChangeText={setNote} multiline box={{ marginTop: S.md }} />
          <Button title="Mark as handed over" loading={busy} onPress={() => act(sent, "Saved. The customer is asked to confirm.")} />
        </View>
      ) : null}
      {!o.transport && o.can_hand_over ? (
        <View style={{ marginTop: S.xl }}>
          <Note tone="good">The customer confirmed they received it.</Note>
          <Button title="Mark as handed over" loading={busy} onPress={() => act(() => api("seller", `/api/seller/orders/${o.id}/handover`, { body: {} }), "Handed over. Your payout is on its way.")} />
        </View>
      ) : null}

      {/* With Frontier transport */}
      {t ? (
        <View style={{ marginTop: S.xl }}>
          <H2 style={{ marginBottom: 4 }}>Frontier transport</H2>
          <Small>{t.status_label}{t.provider?.name ? ` · ${t.provider.name}` : ""}{t.vehicle?.registration ? ` · ${t.vehicle.registration}` : ""}</Small>
          {collecting && !t.times?.seller_ready_at ? (
            <Button title="Goods are ready" variant="outline" loading={busy} style={{ marginTop: S.md }}
              onPress={() => act(() => api("seller", `/api/seller/transport/${t.id}/ready`, { body: {} }), "The driver has been told.")} />
          ) : null}
          {collecting && !sellerRecorded ? (
            <View style={{ marginTop: S.lg }}>
              <Label style={{ marginBottom: 8 }}>Record the collection: what you release to the driver</Label>
              {(t.orders || []).map((ord: any) => (
                <Field key={ord.id} label={`${ord.title || ord.livestock_title} (ordered ${ord.quantity})`} value={qty[ord.id] ?? String(ord.quantity)}
                  onChangeText={(v) => setQty((q) => ({ ...q, [ord.id]: v.replace(/\D/g, "") }))} keyboardType="number-pad" error={errors[`qty_${ord.id}`]} />
              ))}
              <PhotoSlots photos={photos} onChange={setPhotos} error={errors.images} />
              <Field placeholder="Notes (say if anything differs from the order)" value={note} onChangeText={setNote} multiline error={errors.note} box={{ marginTop: S.md }} />
              <Button title="Record collection" loading={busy} onPress={() => act(collection, "Collection recorded.")} />
            </View>
          ) : null}
          {status === "collection_submitted" ? (
            <Button title="Confirm collection" loading={busy} style={{ marginTop: S.md }}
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
