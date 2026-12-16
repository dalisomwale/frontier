// Transport 03 Collection record: photos of the goods, how many of each
// order were handed over (with ear tags or other IDs), how they looked.
import { useEffect, useState } from "react";
import { View } from "react-native";
import * as Location from "expo-location";
import { router, useLocalSearchParams } from "expo-router";
import { api, ApiError, appendFile } from "@/lib/api";
import { Button, ErrorNote, Field, Label, Loading, Options, Screen, Small } from "@/ui/kit";
import PhotoSlots, { Photo } from "@/ui/PhotoSlots";
import { S } from "@/ui/theme";

const COMMENTS: [string, string][] = [["ok", "All good"], ["unwell", "Unwell or damaged"], ["short", "Fewer handed over"], ["other", "Other"]];

export default function Collection() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [d, setD] = useState<any>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [qty, setQty] = useState<Record<number, string>>({});
  const [ids, setIds] = useState<Record<number, string>>({});
  const [comment, setComment] = useState("ok");
  const [details, setDetails] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api("transport", `/api/transport/bookings/${id}`).then(({ data }) => setD(data)).catch((e) => setMessage(e.message));
  }, [id]);

  async function submit() {
    setBusy(true);
    setErrors({});
    setMessage("");
    try {
      const form = new FormData();
      for (const o of (d.orders || []).filter((x: any) => !x.cancelled)) {
        form.append(`qty_${o.id}`, qty[o.id] ?? String(o.quantity));
        if (ids[o.id]) form.append(`id_${o.id}`, ids[o.id].trim());
      }
      form.append("comment", comment);
      if (comment !== "ok") form.append("details", details.trim());
      try {
        const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
        form.append("lat", String(pos.coords.latitude));
        form.append("lng", String(pos.coords.longitude));
      } catch { /* the record works without the point */ }
      for (const p of photos) await appendFile(form, "images", p);
      await api("transport", `/api/transport/bookings/${id}/collection`, { body: form, form: true });
      router.back();
    } catch (e) {
      const err = e as ApiError;
      setErrors(err.errors || {});
      setMessage(Object.keys(err.errors || {}).length ? "Please check the highlighted fields." : err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!d) return <Screen back="back" title="Collection record">{message ? <ErrorNote message={message} /> : <Loading />}</Screen>;

  return (
    <Screen back="back" title="Collection record" subtitle={`${d.pickup?.district || ""} · ${d.cargo_summary || ""}`} footer={<Button title="Collected" onPress={submit} loading={busy} />}>
      {message ? <ErrorNote message={message} /> : null}
      <PhotoSlots photos={photos} onChange={setPhotos} error={errors.images} />
      <View style={{ marginTop: S.lg }}>
        {(d.orders || []).filter((o: any) => !o.cancelled).map((o: any) => (
          <View key={o.id} style={{ marginBottom: S.sm }}>
            <Label style={{ marginBottom: 6 }}>{o.title}: ordered {o.units}</Label>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <Field placeholder="How many" value={qty[o.id] ?? String(o.quantity)} onChangeText={(v) => setQty((q) => ({ ...q, [o.id]: v.replace(/\D/g, "") }))}
                keyboardType="number-pad" error={errors[`qty_${o.id}`]} box={{ width: 110 }} />
              <Field placeholder="Ear tags / IDs (optional)" value={ids[o.id] || ""} onChangeText={(v) => setIds((x) => ({ ...x, [o.id]: v }))} box={{ flex: 1 }} />
            </View>
          </View>
        ))}
      </View>
      <Label style={{ marginTop: S.sm, marginBottom: 8 }}>How were the goods?</Label>
      <Options options={COMMENTS.slice(0, 2)} value={comment} onChange={setComment} />
      <View style={{ height: 8 }} />
      <Options options={COMMENTS.slice(2)} value={comment} onChange={setComment} />
      {errors.comment ? <Small style={{ color: "#B91C1C" }}>{errors.comment}</Small> : null}
      <Field placeholder={comment === "ok" ? "Notes (optional)" : "What isn't right?"} value={details} onChangeText={setDetails} multiline error={errors.details} box={{ marginTop: S.md }} />
    </Screen>
  );
}
