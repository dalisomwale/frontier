// 10 Report a problem with a delivery: what's wrong, what happened, photos.
// Frontier investigates; the delivery isn't completed meanwhile.
import { useEffect, useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { api, ApiError, appendFile } from "@/lib/api";
import { Button, Chips, ErrorNote, Field, Options, Screen, Small } from "@/ui/kit";
import PhotoSlots, { Photo } from "@/ui/PhotoSlots";
import { C, S } from "@/ui/theme";

// The design's three first; the others underneath.
const MAIN: [string, string][] = [["missing", "Missing"], ["damaged", "Injured"], ["other", "Other"]];
const MORE: [string, string][] = [["quantity", "Wrong quantity"], ["condition", "Not as expected"]];

export default function Report() {
  const { id, title } = useLocalSearchParams<{ id: string; title?: string }>();
  const [reason, setReason] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [extra, setExtra] = useState<[string, string][]>(MORE);

  // The server's own list, in case it changes.
  useEffect(() => {
    api("buyer", `/api/buyer/deliveries/${id}`).then(({ data }) => {
      const keys = Object.keys(data.dispute_reasons || {});
      if (keys.length) setExtra(keys.filter((k) => !MAIN.some(([m]) => m === k)).map((k) => [k, MORE.find(([m]) => m === k)?.[1] || data.dispute_reasons[k]]));
    }).catch(() => null);
  }, [id]);

  async function send() {
    setBusy(true);
    setErrors({});
    setMessage("");
    try {
      const form = new FormData();
      form.append("reason", reason || "");
      form.append("description", description.trim());
      for (const p of photos) await appendFile(form, "images", p);
      await api("buyer", `/api/buyer/deliveries/${id}/dispute`, { body: form, form: true });
      router.back();
    } catch (e) {
      const err = e as ApiError;
      setErrors(err.errors || {});
      if (!Object.keys(err.errors || {}).length) setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen back="back" title="Report a problem" subtitle={title} footer={<Button title="Send report" onPress={send} loading={busy} />}>
      {message ? <ErrorNote message={message} /> : null}
      <Options options={MAIN} value={MAIN.some(([k]) => k === reason) ? reason : null} onChange={setReason} />
      <View style={{ marginTop: S.sm }}>
        <Chips options={extra} value={(extra.some(([k]) => k === reason) ? reason : "") as string} onChange={setReason} />
      </View>
      {errors.reason ? <Small style={{ color: C.redText, marginTop: 4 }}>{errors.reason}</Small> : null}
      <Field placeholder="What happened?" value={description} onChangeText={setDescription} multiline box={{ marginTop: S.lg }} error={errors.description} />
      <PhotoSlots photos={photos} onChange={setPhotos} error={errors.images} />
    </Screen>
  );
}
