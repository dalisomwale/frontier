// A company's driver: details, their vehicle, how far they drive
// (coverage), their papers, their sign-in code (made here and shared by
// WhatsApp or SMS; they choose their own password when they first sign in),
// switch on or off.
import { useEffect, useState } from "react";
import { Linking, Share, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { api, ApiError, appendFile } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import { useSession } from "@/lib/session";
import { Button, Card, ErrorNote, Field, Label, LinkText, Loading, Note, Screen, Small } from "@/ui/kit";
import DistanceTiles from "@/ui/DistanceTiles";
import DocPicker, { Doc } from "@/ui/DocPicker";
import Select from "@/ui/Select";
import { C, F, S } from "@/ui/theme";

export default function Driver() {
  const { id, code: firstCode, papers: firstPapers } = useLocalSearchParams<{ id: string; code?: string; papers?: string }>();
  const isNew = id === "new";
  const { accounts } = useSession();
  const companyKm = accounts.transport?.coverage_km;
  const [d, setD] = useState<any>(null);
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [docTypes, setDocTypes] = useState<Record<string, string>>({});
  const [f, setF] = useState({ name: "", phone: "", licence_number: "", vehicle_id: "", coverage_km: "" });
  const [docs, setDocs] = useState<Doc[]>([]);
  const [code, setCode] = useState(firstCode || "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState(firstPapers || "");
  const [busy, setBusy] = useState(false);

  async function load() {
    const [list, vs] = await Promise.all([api<any[]>("transport", "/api/transport/drivers"), api<any[]>("transport", "/api/transport/vehicles")]);
    setVehicles(vs.data || []);
    if (!isNew) {
      const found = (list.data || []).find((x) => String(x.id) === String(id));
      setD(found || null);
      if (found) setF({ name: found.name, phone: found.phone, licence_number: found.licence_number || "", vehicle_id: found.vehicle ? String(found.vehicle.id) : "", coverage_km: found.coverage_km ? String(found.coverage_km) : "" });
    }
  }
  useEffect(() => {
    load().catch((e) => setMessage(e.message));
    api("transport", "/api/transport/meta").then(({ data }) => setDocTypes(data.doc_types || {})).catch(() => null);
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function save() {
    setBusy(true);
    setErrors({});
    setMessage("");
    try {
      const body = { ...f, vehicle_id: f.vehicle_id ? Number(f.vehicle_id) : "" };
      const res = isNew ? await api("transport", "/api/transport/drivers", { body }) : await api("transport", `/api/transport/drivers/${id}`, { method: "PUT", body });
      const driverId = isNew ? res.data?.id : id;
      // The driver is saved: papers that don't get through must not lose
      // their sign-in code (shown only once) or look like nothing was saved.
      let papers = "";
      if (docs.length && driverId) {
        try {
          const form = new FormData();
          for (const doc of docs) { await appendFile(form, "documents", doc); form.append("doc_types", doc.type); }
          await api("transport", `/api/transport/drivers/${driverId}/documents`, { body: form, form: true });
        } catch (e) {
          const err = e as ApiError;
          papers = `The driver is saved, but not their papers: ${Object.values(err.errors || {})[0] || err.message} Add them again below.`;
        }
      }
      if (isNew && driverId) router.replace({ pathname: "/transport/driver/[id]", params: { id: String(driverId), code: res.code || "", papers } });
      else { if (!papers) setDocs([]); await load(); setMessage(papers); }
    } catch (e) {
      const err = e as ApiError;
      setErrors(err.errors || {});
      setMessage(Object.keys(err.errors || {}).length ? "Please check the highlighted fields." : err.message);
    } finally {
      setBusy(false);
    }
  }

  async function newCode() {
    setBusy(true);
    try {
      const res = await api("transport", `/api/transport/drivers/${id}/code`, { body: {} });
      setCode(res.code);
      setD(res.data);
    } catch (e: any) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  }

  const share = () => {
    const text = `Your Frontier driver sign-in: phone ${d.phone}, code ${code}. Open the Frontier Marketplace app and sign in with your phone number and this code.`;
    Share.share({ message: text }).catch(() => Linking.openURL(`https://wa.me/?text=${encodeURIComponent(text)}`));
  };

  async function toggle() {
    try { setD((await api("transport", `/api/transport/drivers/${id}/status`, { method: "PATCH", body: { active: !d.is_active } })).data); } catch (e: any) { setMessage(e.message); }
  }

  if (!isNew && !d) return <Screen back="back" title="Driver">{message ? <ErrorNote message={message} /> : <Loading />}</Screen>;

  return (
    <Screen back="back" title={isNew ? "Add driver" : d.name}
      footer={<>
        <Button title={isNew ? "Add driver" : "Save"} onPress={save} loading={busy} />
        {!isNew ? <View style={{ alignItems: "center", paddingVertical: 6 }}><LinkText title={d.is_active ? "Switch off" : "Switch on"} tone={d.is_active ? "orange" : "green"} onPress={toggle} /></View> : null}
      </>}>
      {message ? <ErrorNote message={message} /> : null}
      {!isNew ? (
        <Card style={{ marginBottom: S.lg }}>
          <Label>Sign-in code</Label>
          {code ? (
            <>
              <Text style={{ fontFamily: F.heavy, fontSize: 30, letterSpacing: 6, color: C.ink, marginVertical: 6 }}>{code}</Text>
              <Small>Shown only now. Send it to {d.name}.</Small>
              <Button title="Send to driver" variant="outline" small style={{ marginTop: S.sm }} onPress={share} />
            </>
          ) : (
            <>
              <Small style={{ marginVertical: 6 }}>{d.has_code ? `Last signed in ${d.last_login_at ? timeAgo(d.last_login_at) : "never"}.` : "No code yet: they can't sign in."}</Small>
              <Button title={d.has_code ? "Make a new code" : "Make a sign-in code"} variant="outline" small loading={busy} onPress={newCode} />
            </>
          )}
        </Card>
      ) : null}
      {!isNew && !d.is_active ? <Note tone="warn">Switched off: this driver can’t sign in.</Note> : null}
      {!isNew && d.is_active ? <Note tone={d.is_available ? "good" : undefined}>{d.is_available ? "Online now" : "Offline"}{d.busy_booking ? ` · On delivery ${d.busy_booking.reference}` : ""}</Note> : null}
      <Field label="Full name" value={f.name} onChangeText={(t) => setF((x) => ({ ...x, name: t }))} error={errors.name} />
      <Field label="Phone number" value={f.phone} onChangeText={(t) => setF((x) => ({ ...x, phone: t }))} keyboardType="phone-pad" error={errors.phone} />
      <Field label="Driver's licence number (optional)" value={f.licence_number} onChangeText={(t) => setF((x) => ({ ...x, licence_number: t }))} error={errors.licence_number} />
      <Select label="Their vehicle" placeholder="Choose" title="Their vehicle" value={f.vehicle_id} error={errors.vehicle_id}
        options={[{ value: "", label: "No vehicle yet" }, ...vehicles.map((v) => ({ value: String(v.id), label: `${v.registration} · ${v.vehicle_type}`, hint: v.driver_name && v.driver_name !== d?.name ? `Driven by ${v.driver_name}` : v.size_label }))]}
        onChange={(v) => setF((x) => ({ ...x, vehicle_id: v }))} />
      <Label style={{ marginTop: S.md, marginBottom: 8 }}>How far they drive</Label>
      <DistanceTiles value={f.coverage_km} onChange={(km) => setF((x) => ({ ...x, coverage_km: km }))} none="Same as company" noneHint={companyKm ? `${companyKm} km` : undefined} error={errors.coverage_km} />
      <Label style={{ marginTop: S.md, marginBottom: 8 }}>Their NRC and driver’s licence</Label>
      {(d?.documents || []).length ? <Small style={{ marginBottom: 8 }}>On file: {d.documents.map((x: any) => x.type_label).join(", ")}</Small> : null}
      <DocPicker docs={docs} onChange={setDocs} types={docTypes} defaultType="nrc" />
    </Screen>
  );
}
