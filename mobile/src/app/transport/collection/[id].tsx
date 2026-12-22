// Transport 03 Collection record: photos of the goods and how they looked.
// Each order counts as handed over in full ("Fewer handed over" says if not).
import { useEffect, useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { api, ApiError, appendFile } from "@/lib/api";
import { currentPosition } from "@/lib/position";
import { Check, MessageCircle, PackageMinus, TriangleAlert } from "lucide-react-native";
import { Button, ErrorNote, Field, Label, Loading, Options, Screen, Small } from "@/ui/kit";
import PhotoSlots, { Photo } from "@/ui/PhotoSlots";
import { C, S } from "@/ui/theme";

const COMMENTS: [string, string, React.ReactNode][] = [
  ["ok", "All good", <Check key="ok" size={24} color={C.green} />],
  ["unwell", "Unwell or damaged", <TriangleAlert key="unwell" size={24} color={C.orange} />],
  ["short", "Fewer handed over", <PackageMinus key="short" size={24} color={C.orange} />],
  ["other", "Other", <MessageCircle key="other" size={24} color={C.muted} />],
];

export default function Collection() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [d, setD] = useState<any>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [comment, setComment] = useState("ok");
  const [details, setDetails] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api("transport", `/api/transport/bookings/${id}`).then(({ data }) => setD(data)).catch((e) => setMessage(e.message));
  }, [id]);

  // Back to the delivery (also when this page was opened from a link).
  const leave = () => (router.canGoBack() ? router.back() : router.replace(`/transport/delivery/${id}`));

  async function submit() {
    // Said now, before anything is sent.
    const missing: Record<string, string> = {};
    if (!photos.length) missing.images = "Please add at least one photo of the goods.";
    if (comment !== "ok" && !details.trim()) missing.details = "Please add a few words about what isn't right.";
    setErrors(missing);
    setMessage("");
    if (Object.keys(missing).length) return;
    setBusy(true);
    try {
      const form = new FormData();
      for (const o of (d.orders || []).filter((x: any) => !x.cancelled)) {
        form.append(`qty_${o.id}`, String(o.quantity));
      }
      form.append("comment", comment);
      if (comment !== "ok") form.append("details", details.trim());
      // The record works without the point.
      const pos = await currentPosition();
      if (pos) {
        form.append("lat", String(pos.coords.latitude));
        form.append("lng", String(pos.coords.longitude));
      }
      for (const p of photos) await appendFile(form, "images", p);
      await api("transport", `/api/transport/bookings/${id}/collection`, { body: form, form: true });
      leave();
    } catch (e) {
      const err = e as ApiError;
      // The connection dropped: the record may still have arrived.
      if (err.status === 0) {
        const now = await api("transport", `/api/transport/bookings/${id}`).then((r) => r.data).catch(() => null);
        if (now && now.status !== d.status) { leave(); return; }
      }
      setErrors(err.errors || {});
      setMessage(Object.keys(err.errors || {}).length ? "Please check the highlighted fields." : err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!d) return <Screen back="back" title="Collection record">{message ? <ErrorNote message={message} /> : <Loading />}</Screen>;

  return (
    <Screen back="back" title="Loading" subtitle={`${d.pickup?.district || ""} · ${d.cargo_summary || ""}`}
      footer={<Button title="Done loading" icon={<Check size={18} color="#fff" />} onPress={submit} loading={busy} />}>
      {message ? <ErrorNote message={message} /> : null}
      <Label style={{ marginBottom: 8, fontSize: 15 }}>Take photos of the goods</Label>
      <PhotoSlots photos={photos} onChange={setPhotos} error={errors.images} size={100} />
      <Label style={{ marginTop: S.xl, marginBottom: 8, fontSize: 15 }}>How were the goods?</Label>
      <Options options={COMMENTS.slice(0, 2)} value={comment} onChange={setComment} />
      <View style={{ height: 8 }} />
      <Options options={COMMENTS.slice(2)} value={comment} onChange={setComment} />
      {errors.comment ? <Small style={{ color: "#B91C1C" }}>{errors.comment}</Small> : null}
      <Field placeholder={comment === "ok" ? "Notes (optional)" : "What isn't right?"} value={details} onChangeText={setDetails} multiline error={errors.details} box={{ marginTop: S.md }} />
    </Screen>
  );
}
