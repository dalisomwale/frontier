// One order for the seller: hand it over. Without Frontier transport: say
// how it went (delivered / collected) with photos, then mark it handed over
// once the buyer confirms. With Frontier transport: mark the goods ready,
// record the collection (photos and quantities), confirm the driver's.
import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { Image } from "expo-image";
import { api, ApiError, appendFile, fileUrl } from "@/lib/api";
import { fullDate, kwacha } from "@/lib/format";
import { nextStep, SellerOrder } from "@/lib/sellerOrders";
import { Button, ErrorNote, Field, H2, Label, Loading, Note, Options, Screen, Small, Txt } from "@/ui/kit";
import PhotoSlots, { Photo } from "@/ui/PhotoSlots";
import { C, F, R, S } from "@/ui/theme";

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
    <Screen back="back" title={`${o.title} × ${o.quantity}`} subtitle={`${o.reference} · ${nextStep(o)}`}>
      {o.thumb_path ? <Image source={{ uri: fileUrl(o.thumb_path) }} style={st.photo} contentFit="cover" /> : null}
      {message ? <ErrorNote message={message} /> : null}
      {done ? <Note tone="good">{done}</Note> : null}

      <View style={{ marginTop: S.md }}>
        <Line label="Amount" value={kwacha(o.total)} />
        <Line label="Ordered" value={fullDate(o.ordered_at)} />
        <Line label="Delivery" value={o.transport ? `Frontier transport · ${o.transport.reference}` : "Buyer collects or you deliver"} />
        {o.seller_paid_at ? <Line label="Paid to you" value={fullDate(o.seller_paid_at)} /> : null}
      </View>

      {/* Without Frontier transport */}
      {!o.transport && o.can_send ? (
        <View style={{ marginTop: S.xl }}>
          <H2 style={{ marginBottom: S.sm }}>Hand it over</H2>
          <Options options={[["delivered", "I delivered it"], ["collected", "Buyer collected"]]} value={method} onChange={setMethod} />
          {errors.method ? <Small style={{ color: C.redText, marginTop: 4 }}>{errors.method}</Small> : null}
          <Label style={{ marginTop: S.lg, marginBottom: 8 }}>Photos of what you handed over</Label>
          <PhotoSlots photos={photos} onChange={setPhotos} error={errors.images} />
          <Field placeholder="Note (optional)" value={note} onChangeText={setNote} multiline box={{ marginTop: S.md }} />
          <Button title="Mark as handed over" loading={busy} onPress={() => act(sent, "Saved. The buyer is asked to confirm.")} />
        </View>
      ) : null}
      {!o.transport && o.can_hand_over ? (
        <View style={{ marginTop: S.xl }}>
          <Note tone="good">The buyer confirmed they received it.</Note>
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

function Line({ label, value }: { label: string; value: string }) {
  return (
    <View style={st.line}>
      <Small>{label}</Small>
      <Txt style={{ fontFamily: F.semibold, fontSize: 14, flexShrink: 1, textAlign: "right" }}>{value}</Txt>
    </View>
  );
}

const st = StyleSheet.create({
  photo: { height: 170, borderRadius: R.lg, backgroundColor: C.fill },
  line: { flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
});
