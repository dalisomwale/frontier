// A vehicle: add or edit (name, registration, size, photos, papers),
// switch it on or off, or delete it.
import { useEffect, useState } from "react";
import { Alert, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { api, ApiError, appendFile, fileUrl } from "@/lib/api";
import { Button, ErrorNote, Field, Label, LinkText, Loading, Note, Screen } from "@/ui/kit";
import DocPicker, { Doc } from "@/ui/DocPicker";
import PhotoSlots, { Photo } from "@/ui/PhotoSlots";
import SizeCards, { SizeRow } from "@/ui/SizeCards";
import { S } from "@/ui/theme";

export default function Vehicle() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === "new";
  const [v, setV] = useState<any>(null);
  const [sizes, setSizes] = useState<any[]>([]);
  const [docTypes, setDocTypes] = useState<Record<string, string>>({});
  const [f, setF] = useState({ vehicle_type: "", registration: "", size_class: "" });
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);

  useEffect(() => {
    api("transport", "/api/transport/vehicles").then((res: any) => {
      setSizes(res.sizes || []);
      if (!isNew) {
        const found = (res.data || []).find((x: any) => String(x.id) === String(id));
        setV(found || null);
        if (found) setF({ vehicle_type: found.vehicle_type, registration: found.registration, size_class: found.size_class });
      }
    }).catch((e) => setMessage(e.message));
    api("transport", "/api/transport/meta").then(({ data }) => setDocTypes(data.doc_types || {})).catch(() => null);
  }, [id, isNew]);

  async function save() {
    setBusy(true);
    setErrors({});
    setMessage("");
    try {
      const form = new FormData();
      Object.entries(f).forEach(([k, val]) => form.append(k, val.trim()));
      for (const p of photos) await appendFile(form, "photos", p);
      for (const d of docs) { await appendFile(form, "documents", d); form.append("doc_types", d.type); }
      if (isNew) await api("transport", "/api/transport/vehicles", { body: form, form: true });
      else await api("transport", `/api/transport/vehicles/${id}`, { method: "PUT", body: form, form: true });
      router.back();
    } catch (e) {
      const err = e as ApiError;
      setErrors(err.errors || {});
      setMessage(Object.keys(err.errors || {}).length ? "Please check the highlighted fields." : err.message);
    } finally {
      setBusy(false);
    }
  }

  async function toggle() {
    try {
      const { data } = await api("transport", `/api/transport/vehicles/${id}/status`, { method: "PATCH", body: { status: v.status === "active" ? "inactive" : "active" } });
      setV(data);
    } catch (e: any) {
      setMessage(e.message);
    }
  }

  // A saved photo's cross: removed from the vehicle straight away.
  async function removePhoto(left: (Photo & { id?: number })[]) {
    const gone = v.photos.find((p: any) => !left.some((x) => x.id === p.id));
    if (!gone) return;
    setMessage("");
    try {
      setV((await api("transport", `/api/transport/vehicles/${id}/files/${gone.id}`, { method: "DELETE" })).data);
    } catch (e: any) {
      setMessage(e.message);
    }
  }

  function remove() {
    Alert.alert("Delete this vehicle?", "It's kept on past deliveries' records.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: async () => { try { await api("transport", `/api/transport/vehicles/${id}`, { method: "DELETE" }); router.back(); } catch (e: any) { setMessage(e.message); } } },
    ]);
  }

  if (!isNew && !v) return <Screen back="back" title="Vehicle">{message ? <ErrorNote message={message} /> : <Loading />}</Screen>;

  // Transport 17 Vehicle size: a step of its own, back to the form after.
  if (picking) {
    return (
      <Screen back="back" onBack={() => setPicking(false)} title="Vehicle size" subtitle="Pick the size closest to your vehicle"
        footer={<Button title="Continue" onPress={() => setPicking(false)} disabled={!f.size_class} />}>
        <SizeCards options={sizes} value={f.size_class} onChange={(k) => setF((x) => ({ ...x, size_class: k }))} />
      </Screen>
    );
  }

  return (
    <Screen back={isNew ? "close" : "back"} title={isNew ? "Add vehicle" : v.vehicle_type}
      footer={<>
        <Button title="Save vehicle" onPress={save} loading={busy} />
        {!isNew ? (
          <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 6 }}>
            <LinkText title={v.status === "active" ? "Switch off" : "Switch on"} onPress={toggle} />
            {!v.busy_booking ? <LinkText title="Delete vehicle" tone="orange" onPress={remove} /> : null}
          </View>
        ) : null}
      </>}>
      {message ? <ErrorNote message={message} /> : null}
      {v?.busy_booking ? <Note>On delivery {v.busy_booking.reference || ""} now.</Note> : null}
      {v?.photos?.length ? <PhotoSlots photos={v.photos.map((p: any) => ({ uri: fileUrl(p.thumb_path || p.image_path) as string, remote: true, id: p.id }))} onChange={removePhoto} max={v.photos.length} size={70} /> : null}
      <View style={{ height: v?.photos?.length ? 8 : 0 }} />
      <PhotoSlots photos={photos} onChange={setPhotos} error={errors.photos} />
      <View style={{ height: S.lg }} />
      <Field placeholder="Vehicle name, e.g. Isuzu FTR" value={f.vehicle_type} onChangeText={(t) => setF((x) => ({ ...x, vehicle_type: t }))} error={errors.vehicle_type} />
      <Field placeholder="Registration number" value={f.registration} onChangeText={(t) => setF((x) => ({ ...x, registration: t.toUpperCase() }))} autoCapitalize="characters" error={errors.registration} />
      <SizeRow option={sizes.find((s) => s.key === f.size_class)} onPress={() => setPicking(true)} error={errors.size_class} />
      <Label style={{ marginTop: S.lg, marginBottom: 8 }}>Papers (optional): registration, insurance, permit</Label>
      <DocPicker docs={docs} onChange={setDocs} types={docTypes} defaultType="registration" error={errors.documents} />
    </Screen>
  );
}
