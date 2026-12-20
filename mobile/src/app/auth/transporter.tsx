// Transporter sign-up, after name, phone, email and password (steps 1-4 in
// create-account, where they chose: a driver with their own vehicle, or a
// company). One question per screen.
// A driver: 5) delivery coverage, 6) vehicle type, 7) vehicle name and
// registration, 8) a live photo of the vehicle, 9) NRC and driver's licence.
// A company: 5) the company, 6) delivery coverage, 7) each driver with their
// vehicle and papers. Frontier reviews it before requests start.
import { useEffect, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Building2, Camera, CarFront, IdCard, MapPinned, Plus, Trash2, Truck } from "lucide-react-native";
import { getSignupDraft, setSignupDraft } from "@/lib/draft";
import { api, ApiError, appendFile } from "@/lib/api";
import { useSession } from "@/lib/session";
import { PROVINCES, zambia } from "@/shared";
import Wizard from "@/features/Wizard";
import { Button, Card, ErrorNote, Field, H2, Label, LinkText, Screen, Small } from "@/ui/kit";
import { Spot } from "@/ui/Illustrations";
import DistanceTiles from "@/ui/DistanceTiles";
import DocPicker, { Doc, DocSlot } from "@/ui/DocPicker";
import PhotoSlots, { Photo } from "@/ui/PhotoSlots";
import PointPicker from "@/ui/PointPicker";
import { Point } from "@/ui/place";
import Select from "@/ui/Select";
import SizeCards, { SizeOption } from "@/ui/SizeCards";
import VehicleIcon from "@/ui/VehicleIcon";
import { C, F, S } from "@/ui/theme";

type Kind = "individual" | "company";
type StepKey = "company" | "coverage" | "type" | "details" | "photo" | "papers" | "drivers";
type Vehicle = { vehicle_type: string; registration: string; size_class: string };
type DriverRow = Vehicle & { name: string; phone: string; licence_number: string; nrc?: Doc; licence?: Doc };

const STEPS: Record<Kind, StepKey[]> = {
  individual: ["coverage", "type", "details", "photo", "papers"],
  company: ["company", "coverage", "drivers"],
};
// Until the server's list arrives (the same sizes).
const SIZES: SizeOption[] = [
  { key: "bike", label: "Bike", art: "bike", range: "Up to 10 kg" },
  { key: "small", label: "Small", art: "small", range: "10 kg – 1 t" },
  { key: "medium", label: "Medium", art: "medium", range: "1 t – 4 t" },
  { key: "large", label: "Large", art: "large", range: "4 t – 10 t" },
  { key: "extra_large", label: "Extra Large", art: "extra_large", range: "10 t – 30 t" },
];
const COMPANY_DOCS = { registration: "Business registration", permit: "Transport permit", insurance: "Insurance", other: "Other" };
const blankDriver = (): DriverRow => ({ name: "", phone: "", licence_number: "", vehicle_type: "", registration: "", size_class: "" });
// Which step a field the server sent back belongs to.
const FIELD_STEP: Record<string, StepKey> = {
  name: "company", contact_person: "company", province: "coverage", district: "coverage", address: "coverage", preferred_coverage_km: "coverage",
  vehicles: "details", documents: "papers", drivers: "drivers",
};
const icon = { size: 30, color: C.green, strokeWidth: 2 };

export default function TransporterSignUp() {
  const p = getSignupDraft() || { name: "", phone: "", email: "", password: "" };
  const { refresh, setActive } = useSession();
  const params = useLocalSearchParams<{ kind?: Kind }>();
  const kind: Kind = params.kind === "company" ? "company" : "individual";
  const steps = STEPS[kind];
  const [at, setAt] = useState(0);
  const key = steps[at];
  const total = 4 + steps.length;
  const [f, setF] = useState({ company: "", province: "", district: "", address: "", km: "100", licence: "", registration_number: "" });
  const [point, setPoint] = useState<Point | null>(null);
  // Province and district come from the pin; chosen by hand only when the
  // map doesn't know them (or the driver wants to change them).
  const [manual, setManual] = useState(false);
  const [sizes, setSizes] = useState<SizeOption[]>(SIZES);
  const [vehicle, setVehicle] = useState<Vehicle>({ vehicle_type: "", registration: "", size_class: "" });
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [nrc, setNrc] = useState<Doc | null>(null);
  const [licenceDoc, setLicenceDoc] = useState<Doc | null>(null);
  const [docs, setDocs] = useState<Doc[]>([]); // a company's own papers
  const [fleet, setFleet] = useState<DriverRow[]>([blankDriver()]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => { setF((x) => ({ ...x, [k]: v })); setErrors((e) => (e[k] ? { ...e, [k]: "" } : e)); };

  useEffect(() => {
    api(null, "/api/transport/auth/options").then(({ data }) => { if (data?.sizes?.length) setSizes(data.sizes); }).catch(() => null);
  }, []);

  // The pin moved: the street, district and province under it fill in (an
  // address the driver typed is kept).
  const typed = useRef(false);
  useEffect(() => {
    if (!point) return;
    const t = setTimeout(() => {
      api(null, `/api/geocode/reverse?${new URLSearchParams({ lat: String(point.lat), lng: String(point.lng) })}`)
        .then(({ data }) => {
          const district = String(data?.district || "");
          const named = String(data?.province || "").replace(/\s*province$/i, "");
          const province = PROVINCES.find((x) => x.toLowerCase() === named.toLowerCase()) || zambia.provinceOf(district) || "";
          const d = province ? zambia.match(province, district) : null;
          setF((x) => ({ ...x, province: province || x.province, district: d || (province === x.province ? x.district : ""), address: typed.current ? x.address : String(data?.label || x.address) }));
          if (!province || !d) setManual(true);
          setErrors((e) => ({ ...e, province: "", district: "", address: "" }));
        })
        .catch(() => setManual(true));
    }, 400);
    return () => clearTimeout(t);
  }, [point]);

  if (!p.email || !p.password) {
    return (
      <Screen back="back" title="Become a transporter">
        <Small>Start with your name, phone, email and password.</Small>
        <Button title="Start" style={{ marginTop: S.lg }} onPress={() => router.replace({ pathname: "/auth/create-account", params: { as: "transport" } })} />
      </Screen>
    );
  }

  function check(k: StepKey): Record<string, string> {
    const e: Record<string, string> = {};
    if (k === "company" && f.company.trim().length < 2) e.name = "Please enter the company name.";
    if (k === "coverage") {
      if (!point) e.point = "Place the pin where you start from, or tap My location.";
      if (!f.province) e.province = "Please choose your province.";
      if (!f.district) e.district = "Please choose your district.";
      if (f.address.trim().length < 3) e.address = "Please add the area, street or plot number.";
      if (!/^\d+$/.test(f.km) || Number(f.km) < 1) e.preferred_coverage_km = "Choose how far you'll deliver.";
    }
    if (k === "type" && !vehicle.size_class) e.size_class = "Choose your vehicle type.";
    if (k === "details") {
      if (vehicle.vehicle_type.trim().length < 2) e.vehicle_type = "Please enter the vehicle name, e.g. Toyota Dyna.";
      if (vehicle.registration.trim().length < 3) e.registration = "Please enter the registration number.";
    }
    if (k === "photo" && !photos.length) e.photos = "Take a photo of your vehicle.";
    if (k === "papers") {
      if (!nrc) e.nrc = "Please upload your NRC.";
      if (!licenceDoc) e.licence = "Please upload your driver's licence.";
    }
    if (k === "drivers") {
      const i = fleet.findIndex((r) => !r.name.trim() || !r.phone.trim() || !r.size_class || !r.vehicle_type.trim() || !r.registration.trim() || !r.nrc || !r.licence);
      if (i >= 0) {
        const r = fleet[i];
        const missing = !r.name.trim() ? "name" : !r.phone.trim() ? "phone number" : !r.size_class ? "vehicle type" : !r.vehicle_type.trim() ? "vehicle name" : !r.registration.trim() ? "registration number" : !r.nrc ? "NRC" : "driver's licence";
        e.drivers = `Driver ${i + 1}: please add their ${missing}.`;
      }
    }
    return e;
  }

  function next() {
    const e = check(key);
    setErrors(e);
    setMessage("");
    if (Object.keys(e).length) return;
    if (at < steps.length - 1) setAt(at + 1);
    else submit();
  }
  const back = () => { setMessage(""); if (at > 0) setAt(at - 1); else router.back(); };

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
      const addDoc = async (d: Doc, owner: string) => { await appendFile(form, "documents", d); form.append("doc_types", d.type); form.append("doc_owner", owner); };
      if (kind === "individual") {
        form.append("vehicles", JSON.stringify([{ ...vehicle, vehicle_type: vehicle.vehicle_type.trim(), registration: vehicle.registration.trim() }]));
        for (const d of [nrc, licenceDoc]) if (d) await addDoc(d, "");
        for (const ph of photos) await appendFile(form, "photos", ph);
      } else {
        form.append("drivers", JSON.stringify(fleet.map(({ nrc: _n, licence: _l, ...row }) => row)));
        for (const [i, row] of fleet.entries()) for (const d of [row.nrc, row.licence]) if (d) await addDoc(d, String(i));
        for (const d of docs) await addDoc(d, "");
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
      const first = steps.findIndex((s) => Object.keys(errs).some((k) => errs[k] && FIELD_STEP[k] === s));
      if (first >= 0) setAt(first);
      if (["email", "phone", "password"].some((k) => errs[k])) setMessage(`${errs.email || errs.phone || errs.password} Go back to change it.`);
      else setMessage(Object.keys(errs).length ? errs.drivers || errs.vehicles || errs.documents || "Please check the highlighted fields." : err.message);
    } finally {
      setBusy(false);
    }
  }

  const last = at === steps.length - 1;
  const common = { step: 4 + at + 1, total, onBack: back, action: last ? "Create account" : "Continue", onAction: next, busy };
  const note = message ? <ErrorNote message={message} /> : null;

  if (key === "company") return (
    <Wizard {...common} art={<Spot icon={<Building2 {...icon} />} tone="gold" />} title="Your company" text="Its name, as customers will see it.">
      {note}
      <Field label="Company name" value={f.company} onChangeText={set("company")} error={errors.name} autoFocus />
      <Field label="Business registration number (optional)" value={f.registration_number} onChangeText={set("registration_number")} />
      <Field label="Transport licence number (optional)" value={f.licence} onChangeText={set("licence")} />
    </Wizard>
  );

  if (key === "coverage") return (
    <Wizard {...common} art={<Spot icon={<MapPinned {...icon} />} />} title="Your delivery coverage"
      text={kind === "company" ? "Pin where your vehicles start from, then how far you deliver. Requests come from inside that distance." : "Pin where you start from, then how far you'll deliver. Requests come from inside that distance."}>
      {note}
      <PointPicker value={point} onChange={(pt) => { setPoint(pt); setErrors((e) => ({ ...e, point: "" })); }} near={[f.district, f.province].filter(Boolean).join(", ")} error={errors.point} />
      <Field label="Area, street or plot no." placeholder="e.g. Plot 12, Kafue Road, Chilanga" value={f.address} onChangeText={(t) => { typed.current = Boolean(t.trim()); set("address")(t); }} error={errors.address} box={{ marginTop: S.md }} />
      {manual || errors.province || errors.district ? (
        <>
          <Select label="Province" placeholder="Province" title="Province" value={f.province} error={errors.province} options={PROVINCES.map((x) => ({ value: x, label: x }))}
            onChange={(v) => { setF((x) => ({ ...x, province: v, district: zambia.match(v, x.district) ? x.district : "" })); setErrors((e) => ({ ...e, province: "" })); }} />
          <Select label="District" placeholder="District" title="District" value={f.district} disabled={!f.province} error={errors.district}
            options={(f.province ? zambia.list(f.province) : []).map((d) => ({ value: d, label: d }))} onChange={set("district")} />
        </>
      ) : f.district ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: S.sm }}>
          <Small style={{ flex: 1, color: C.text }}>{f.district}, {f.province} Province</Small>
          <LinkText title="Change" onPress={() => setManual(true)} />
        </View>
      ) : null}
      <Label style={{ marginTop: S.md, marginBottom: 8 }}>How far will you deliver? (km by road)</Label>
      <DistanceTiles value={f.km} onChange={set("km")} error={errors.preferred_coverage_km} />
    </Wizard>
  );

  if (key === "type") return (
    <Wizard {...common} art={<Spot icon={<Truck {...icon} />} tone="gold" />} title="Your vehicle type" text="Pick the one closest to yours. It decides which loads you're offered.">
      {note}
      <SizeCards options={sizes} value={vehicle.size_class} onChange={(k) => { setVehicle((x) => ({ ...x, size_class: k })); setErrors((e) => ({ ...e, size_class: "" })); }} />
      {errors.size_class ? <Small style={{ color: C.redText }}>{errors.size_class}</Small> : null}
    </Wizard>
  );

  if (key === "details") {
    const chosen = sizes.find((s) => s.key === vehicle.size_class);
    return (
      <Wizard {...common} art={<Spot icon={<VehicleIcon art={chosen?.art || vehicle.size_class} width={64} />} />} title="Your vehicle" text="Its name and the number on its plate.">
        {note}
        <Field label="Vehicle name" placeholder="e.g. Toyota Dyna" value={vehicle.vehicle_type} autoFocus
          onChangeText={(t) => { setVehicle((x) => ({ ...x, vehicle_type: t })); setErrors((e) => ({ ...e, vehicle_type: "" })); }} error={errors.vehicle_type} />
        <Field label="Registration number" placeholder="e.g. ABC 1234" value={vehicle.registration} autoCapitalize="characters"
          onChangeText={(t) => { setVehicle((x) => ({ ...x, registration: t.toUpperCase() })); setErrors((e) => ({ ...e, registration: "" })); }} error={errors.registration || errors.vehicles} />
      </Wizard>
    );
  }

  if (key === "photo") return (
    <Wizard {...common} art={<Spot icon={<Camera {...icon} />} tone="gold" />} title="Take a photo of your vehicle"
      text="Use your camera now. Stand back so the whole vehicle and its number plate show.">
      {note}
      <View style={{ alignItems: "center", marginTop: S.sm }}>
        <PhotoSlots photos={photos} onChange={(ph) => { setPhotos(ph); setErrors((e) => ({ ...e, photos: "" })); }} max={1} size={200} cameraOnly error={errors.photos} />
      </View>
    </Wizard>
  );

  if (key === "papers") return (
    <Wizard {...common} art={<Spot icon={<IdCard {...icon} />} />} title="Your NRC and driver’s licence"
      text="A clear photo or PDF of each. Frontier checks them before requests start.">
      {note}
      <DocSlot label="your NRC" type="nrc" doc={nrc || undefined} onChange={(d) => { setNrc(d); setErrors((e) => ({ ...e, nrc: "" })); }} error={errors.nrc} />
      <DocSlot label="your driver’s licence" type="drivers_licence" doc={licenceDoc || undefined} onChange={(d) => { setLicenceDoc(d); setErrors((e) => ({ ...e, licence: "" })); }} error={errors.licence || errors.documents} />
      <Field label="Driver’s licence number (optional)" value={f.licence} onChangeText={set("licence")} box={{ marginTop: S.sm }} />
    </Wizard>
  );

  // A company's drivers, each with their vehicle and papers.
  return (
    <Wizard {...common} art={<Spot icon={<CarFront {...icon} />} />} title="Your drivers" text="Each driver with their vehicle, NRC and driver's licence.">
      {note}
      {fleet.map((row, i) => {
        const upd = (patch: Partial<DriverRow>) => { setFleet((all) => all.map((r, j) => (j === i ? { ...r, ...patch } : r))); setErrors((e) => ({ ...e, drivers: "" })); };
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
            <Label style={{ marginTop: S.sm, marginBottom: 8 }}>Vehicle type</Label>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: S.sm }}>
              {sizes.map((s) => {
                const on = row.size_class === s.key;
                return (
                  <Pressable key={s.key} onPress={() => upd({ size_class: s.key })} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={s.label}
                    style={{ width: "31%", alignItems: "center", paddingVertical: 8, borderRadius: 12, borderWidth: on ? 2 : 1, borderColor: on ? "#EAB308" : C.border, backgroundColor: on ? "#FEF9C3" : "#fff" }}>
                    <VehicleIcon art={s.art || s.key} width={40} color={on ? C.ink : C.green} />
                    <Small style={{ fontFamily: F.semibold, color: C.ink, marginTop: 2 }}>{s.label}</Small>
                  </Pressable>
                );
              })}
            </View>
            <Field placeholder="Vehicle name, e.g. Isuzu FTR" value={row.vehicle_type} onChangeText={(t) => upd({ vehicle_type: t })} />
            <Field placeholder="Registration number" value={row.registration} autoCapitalize="characters" onChangeText={(t) => upd({ registration: t.toUpperCase() })} />
            <Field placeholder="Driver's licence number (optional)" value={row.licence_number} onChangeText={(t) => upd({ licence_number: t })} />
            <DocSlot label="their NRC" type="nrc" doc={row.nrc} onChange={(d) => upd({ nrc: d || undefined })} />
            <DocSlot label="their driver’s licence" type="drivers_licence" doc={row.licence} onChange={(d) => upd({ licence: d || undefined })} />
          </Card>
        );
      })}
      {errors.drivers ? <Small style={{ color: C.redText, marginBottom: S.sm }}>{errors.drivers}</Small> : null}
      <Pressable onPress={() => setFleet((all) => [...all, blankDriver()])} accessibilityRole="button" style={{ flexDirection: "row", gap: 8, alignItems: "center", paddingVertical: 10 }}>
        <Plus size={18} color={C.green} />
        <Small style={{ color: C.green, fontFamily: F.bold, fontSize: 14 }}>Add another driver</Small>
      </Pressable>
      <Label style={{ marginTop: S.md, marginBottom: 8 }}>Company papers (optional): registration, permit</Label>
      <DocPicker docs={docs} onChange={setDocs} types={COMPANY_DOCS} defaultType="registration" />
    </Wizard>
  );
}
