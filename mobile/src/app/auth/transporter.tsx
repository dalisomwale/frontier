// Transporter sign-up, after name, phone, email and password (steps 1-4 in
// create-account, where they chose: a driver with their own vehicle, or a
// company). A driver: 5) where you work from, 6) your vehicle and papers. A
// company: 5) the company, 6) where you work from, 7) each driver with their
// vehicle and papers. Frontier reviews it before requests start.
import { useState } from "react";
import { Pressable, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { getSignupDraft, setSignupDraft } from "@/lib/draft";
import { Building2, MapPinned, Plus, Trash2 } from "lucide-react-native";
import { api, ApiError, appendFile } from "@/lib/api";
import { useSession } from "@/lib/session";
import { PROVINCES, zambia } from "@/shared";
import Wizard from "@/features/Wizard";
import { Button, Card, ErrorNote, Field, H2, Label, Screen, Small } from "@/ui/kit";
import { Spot } from "@/ui/Illustrations";
import DocPicker, { Doc } from "@/ui/DocPicker";
import PointPicker from "@/ui/PointPicker";
import { Point } from "@/ui/place";
import Select from "@/ui/Select";
import { C, F, S } from "@/ui/theme";

type Kind = "individual" | "company";
type Vehicle = { vehicle_type: string; registration: string; size_class: string };
type DriverRow = Vehicle & { name: string; phone: string; licence_number: string; docs: Doc[] };

const SIZES = [
  { value: "bike", label: "Bike", hint: "Up to 10 kg" },
  { value: "small", label: "Small", hint: "10 kg – 1 t" },
  { value: "medium", label: "Medium", hint: "1 t – 4 t" },
  { value: "large", label: "Large", hint: "4 t – 10 t" },
  { value: "extra_large", label: "Extra Large", hint: "10 t – 30 t" },
];
const DOC_TYPES = { nrc: "NRC", drivers_licence: "Driver's licence", passport: "Passport", permit: "Transport permit", registration: "Business registration", insurance: "Insurance", other: "Other" };
const blankDriver = (): DriverRow => ({ name: "", phone: "", licence_number: "", vehicle_type: "", registration: "", size_class: "", docs: [] });

export default function TransporterSignUp() {
  const p = getSignupDraft() || { name: "", phone: "", email: "", password: "" };
  const { refresh, setActive } = useSession();
  const params = useLocalSearchParams<{ kind?: Kind }>();
  const kind: Kind = params.kind === "company" ? "company" : "individual";
  // A driver with their own vehicle skips the company step.
  const [step, setStep] = useState(kind === "company" ? 1 : 2);
  const n = (s: number) => (kind === "company" ? s + 4 : s + 3); // the step number shown
  const total = kind === "company" ? 7 : 6;
  const [f, setF] = useState({ company: "", province: "", district: "", address: "", km: "100", licence: "", registration_number: "" });
  const [point, setPoint] = useState<Point | null>(null);
  const [vehicle, setVehicle] = useState<Vehicle>({ vehicle_type: "", registration: "", size_class: "" });
  const [docs, setDocs] = useState<Doc[]>([]);
  const [fleet, setFleet] = useState<DriverRow[]>([blankDriver()]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));

  if (!p.email || !p.password) {
    return (
      <Screen back="back" title="Become a transporter">
        <Small>Start with your name, phone, email and password.</Small>
        <Button title="Start" style={{ marginTop: S.lg }} onPress={() => router.replace({ pathname: "/auth/create-account", params: { as: "transport" } })} />
      </Screen>
    );
  }

  function checkWho() {
    const e: Record<string, string> = {};
    if (kind === "company" && f.company.trim().length < 2) e.name = "Please enter the company name.";
    setErrors(e);
    return !Object.keys(e).length;
  }
  function checkWhere() {
    const e: Record<string, string> = {};
    if (!f.province) e.province = "Please choose your province.";
    if (!f.district) e.district = "Please choose your district.";
    if (f.address.trim().length < 3) e.address = "Please enter your physical address.";
    if (!/^\d+$/.test(f.km)) e.preferred_coverage_km = "Enter how far you'd travel, in km.";
    setErrors(e);
    return !Object.keys(e).length;
  }

  async function submit() {
    setBusy(true);
    setErrors({});
    setMessage("");
    try {
      const form = new FormData();
      const fields: Record<string, string> = {
        kind, name: kind === "company" ? f.company.trim() : String(p.name || ""), contact_person: kind === "company" ? String(p.name || "") : "",
        phone: String(p.phone || ""), email: String(p.email || ""), password: String(p.password || ""), confirm_password: String(p.password || ""), accept_terms: "1",
        province: f.province, district: f.district, address: f.address.trim(), preferred_coverage_km: f.km,
        licence_number: f.licence.trim(), registration_number: f.registration_number.trim(), remember: "true",
      };
      if (point) { fields.base_lat = String(point.lat); fields.base_lng = String(point.lng); }
      Object.entries(fields).forEach(([k, v]) => form.append(k, v));
      if (kind === "individual") {
        form.append("vehicles", JSON.stringify([vehicle]));
        for (const d of docs) { await appendFile(form, "documents", d); form.append("doc_types", d.type); form.append("doc_owner", ""); }
      } else {
        form.append("drivers", JSON.stringify(fleet.map(({ docs: _d, ...row }) => row)));
        for (const [i, row] of fleet.entries()) for (const d of row.docs) { await appendFile(form, "documents", d); form.append("doc_types", d.type); form.append("doc_owner", String(i)); }
        for (const d of docs) { await appendFile(form, "documents", d); form.append("doc_types", d.type); form.append("doc_owner", ""); }
      }
      await api("transport", "/api/transport/auth/register", { body: form, form: true });
      setSignupDraft(null);
      await refresh("transport");
      setActive("transport");
      router.replace("/transport/waiting");
    } catch (e) {
      const err = e as ApiError;
      const errs = err.errors || {};
      setErrors(errs);
      if (kind === "company" && ["name", "contact_person"].some((k) => errs[k])) setStep(1);
      else if (["province", "district", "address", "preferred_coverage_km"].some((k) => errs[k])) setStep(2);
      if (["email", "phone", "password"].some((k) => errs[k])) setMessage(`${errs.email || errs.phone || errs.password} Go back to change it.`);
      else setMessage(Object.keys(errs).length ? errs.drivers || errs.vehicles || errs.documents || "Please check the highlighted fields." : err.message);
    } finally {
      setBusy(false);
    }
  }

  const icon = { size: 30, color: C.green, strokeWidth: 2 };
  if (step === 1) {
    return (
      <Wizard step={n(1)} total={total} art={<Spot icon={<Building2 {...icon} />} tone="gold" />} title="Your company"
        text="Its name, as customers will see it." action="Continue" onAction={() => checkWho() && setStep(2)}>
        {message ? <ErrorNote message={message} /> : null}
        <Field label="Company name" value={f.company} onChangeText={set("company")} error={errors.name} />
        <Field label="Business registration number (optional)" value={f.registration_number} onChangeText={set("registration_number")} />
        <Field label="Transport licence number (optional)" value={f.licence} onChangeText={set("licence")} />
      </Wizard>
    );
  }

  if (step === 2) {
    return (
      <Wizard step={n(2)} total={total} onBack={() => (kind === "company" ? setStep(1) : router.back())} art={<Spot icon={<MapPinned {...icon} />} />} title="Where do you work from?"
        text="Requests come from around here, as far as you'd travel." action="Continue" onAction={() => checkWhere() && setStep(3)}>
        {message ? <ErrorNote message={message} /> : null}
        <Select placeholder="Province" title="Province" value={f.province} error={errors.province} options={PROVINCES.map((x) => ({ value: x, label: x }))}
          onChange={(v) => setF((x) => ({ ...x, province: v, district: zambia.match(v, x.district) ? x.district : "" }))} />
        <Select placeholder="District" title="District" value={f.district} disabled={!f.province} error={errors.district}
          options={(f.province ? zambia.list(f.province) : []).map((d) => ({ value: d, label: d }))} onChange={set("district")} />
        <Field placeholder="Physical address" value={f.address} onChangeText={set("address")} error={errors.address} />
        <PointPicker value={point} onChange={(pt) => setPoint(pt)} near={[f.district, f.province].filter(Boolean).join(", ")} />
        <Field label="How far would you travel? (km by road)" value={f.km} onChangeText={(t) => set("km")(t.replace(/\D/g, ""))} keyboardType="number-pad" error={errors.preferred_coverage_km} box={{ marginTop: S.md }} />
      </Wizard>
    );
  }

  const sizeSelect = (v: Vehicle, onChange: (val: string) => void, error?: string) => (
    <Select placeholder="Vehicle size" title="Vehicle size" value={v.size_class} options={SIZES} onChange={onChange} error={error} />
  );

  return (
    <Wizard step={n(3)} total={total} onBack={() => setStep(2)} title={kind === "company" ? "Your drivers" : "Your vehicle"}
      text={kind === "company" ? "Each driver with their vehicle, NRC and driver's licence." : "Your vehicle, NRC and driver's licence. Frontier checks them before requests start."}
      action="Create account" onAction={submit} busy={busy}>
      {message ? <ErrorNote message={message} /> : null}
      {kind === "individual" ? (
        <>
          <Field placeholder="Driver's licence number (optional)" value={f.licence} onChangeText={set("licence")} />
          <Field placeholder="Vehicle name, e.g. Toyota Dyna" value={vehicle.vehicle_type} onChangeText={(t) => setVehicle((x) => ({ ...x, vehicle_type: t }))} />
          <Field placeholder="Registration number" value={vehicle.registration} autoCapitalize="characters" onChangeText={(t) => setVehicle((x) => ({ ...x, registration: t.toUpperCase() }))} />
          {sizeSelect(vehicle, (val) => setVehicle((x) => ({ ...x, size_class: val })), errors.vehicles)}
          <Label style={{ marginTop: S.md, marginBottom: 8 }}>Your NRC and driver’s licence</Label>
          <DocPicker docs={docs} onChange={setDocs} types={DOC_TYPES} defaultType={docs.some((d) => d.type === "nrc") ? "drivers_licence" : "nrc"} error={errors.documents} />
        </>
      ) : (
        <>
          {fleet.map((row, i) => {
            const upd = (patch: Partial<DriverRow>) => setFleet((all) => all.map((r, j) => (j === i ? { ...r, ...patch } : r)));
            return (
              <Card key={i} style={{ marginBottom: S.md }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: S.sm }}>
                  <H2>Driver {i + 1}</H2>
                  {fleet.length > 1 ? (
                    <Pressable onPress={() => setFleet((all) => all.filter((_, j) => j !== i))} accessibilityRole="button" accessibilityLabel={`Remove driver ${i + 1}`} hitSlop={8}>
                      <Trash2 size={18} color={C.muted} />
                    </Pressable>
                  ) : null}
                </View>
                <Field placeholder="Full name" value={row.name} onChangeText={(t) => upd({ name: t })} />
                <Field placeholder="Phone (they sign in with it)" value={row.phone} keyboardType="phone-pad" onChangeText={(t) => upd({ phone: t })} />
                <Field placeholder="Driver's licence number (optional)" value={row.licence_number} onChangeText={(t) => upd({ licence_number: t })} />
                <Field placeholder="Vehicle name, e.g. Isuzu FTR" value={row.vehicle_type} onChangeText={(t) => upd({ vehicle_type: t })} />
                <Field placeholder="Registration number" value={row.registration} autoCapitalize="characters" onChangeText={(t) => upd({ registration: t.toUpperCase() })} />
                {sizeSelect(row, (val) => upd({ size_class: val }))}
                <Label style={{ marginTop: S.sm, marginBottom: 8 }}>Their NRC and driver’s licence</Label>
                <DocPicker docs={row.docs} onChange={(d) => upd({ docs: d })} types={DOC_TYPES} defaultType={row.docs.some((d) => d.type === "nrc") ? "drivers_licence" : "nrc"} />
              </Card>
            );
          })}
          {errors.drivers ? <Small style={{ color: C.redText, marginBottom: S.sm }}>{errors.drivers}</Small> : null}
          <Pressable onPress={() => setFleet((all) => [...all, blankDriver()])} accessibilityRole="button" style={{ flexDirection: "row", gap: 8, alignItems: "center", paddingVertical: 10 }}>
            <Plus size={18} color={C.green} />
            <Small style={{ color: C.green, fontFamily: F.bold, fontSize: 14 }}>Add another driver</Small>
          </Pressable>
          <Label style={{ marginTop: S.md, marginBottom: 8 }}>Company papers (optional): registration, permit</Label>
          <DocPicker docs={docs} onChange={setDocs} types={DOC_TYPES} defaultType="registration" />
        </>
      )}
    </Wizard>
  );
}
