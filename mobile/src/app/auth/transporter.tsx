// Transporter sign-up, one question per screen. Frontier reviews it before
// requests start.
// A driver (after name, phone, email and password in create-account):
// 5) delivery coverage, 6) vehicle type, 7) vehicle name and registration,
// 8) a live photo of the vehicle, 9) NRC and driver's licence.
// A company (straight from create-account's first question): 1) company
// name, 2) phone and email, 3) physical address, 4) password. It adds its
// drivers and vehicles afterwards.
import { useEffect, useRef, useState } from "react";
import { TextInputInstance, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Building2, Camera, IdCard, LockKeyhole, MapPinned, Phone, Truck } from "lucide-react-native";
import { getSignupDraft, setSignupDraft } from "@/lib/draft";
import { api, ApiError, appendFile } from "@/lib/api";
import { useSession } from "@/lib/session";
import { passwordRules, PROVINCES, zambia } from "@/shared";
import Wizard from "@/features/Wizard";
import { Button, ErrorNote, Field, Label, LinkText, normalPhone, PasswordField, PhoneField, Screen, Small } from "@/ui/kit";
import { Spot } from "@/ui/Illustrations";
import DistanceTiles from "@/ui/DistanceTiles";
import { Doc, DocSlot } from "@/ui/DocPicker";
import PhotoSlots, { Photo } from "@/ui/PhotoSlots";
import PointPicker from "@/ui/PointPicker";
import { Point } from "@/ui/place";
import Select from "@/ui/Select";
import SizeCards, { SizeOption } from "@/ui/SizeCards";
import VehicleIcon from "@/ui/VehicleIcon";
import { C, S } from "@/ui/theme";

type Kind = "individual" | "company";
type StepKey = "company" | "contact" | "location" | "password" | "coverage" | "type" | "details" | "photo" | "papers";
type Vehicle = { vehicle_type: string; registration: string; size_class: string };

const STEPS: Record<Kind, StepKey[]> = {
  individual: ["coverage", "type", "details", "photo", "papers"],
  company: ["company", "contact", "location", "password"],
};
// Until the server's list arrives (the same sizes).
const SIZES: SizeOption[] = [
  { key: "bike", label: "Bike", art: "bike", range: "Up to 10 kg" },
  { key: "small", label: "Small", art: "small", range: "10 kg – 1 t" },
  { key: "medium", label: "Medium", art: "medium", range: "1 t – 4 t" },
  { key: "large", label: "Large", art: "large", range: "4 t – 10 t" },
  { key: "extra_large", label: "Extra Large", art: "extra_large", range: "10 t – 30 t" },
];
// Which step a field the server sent back belongs to.
const FIELD_STEP: Record<string, StepKey> = {
  name: "company", contact_person: "company", phone: "contact", email: "contact", password: "password", confirm_password: "password",
  province: "coverage", district: "coverage", address: "coverage", preferred_coverage_km: "coverage",
  vehicles: "details", documents: "papers",
};
const icon = { size: 30, color: C.green, strokeWidth: 2 };

export default function TransporterSignUp() {
  const draft = getSignupDraft() || { name: "", phone: "", email: "", password: "" };
  const { refresh, setActive } = useSession();
  const params = useLocalSearchParams<{ kind?: Kind }>();
  const kind: Kind = params.kind === "company" ? "company" : "individual";
  const steps = STEPS[kind];
  const [at, setAt] = useState(0);
  const key = steps[at];
  // A driver's first 4 steps were in create-account; a company's are here.
  const before = kind === "company" ? 0 : 4;
  const total = before + steps.length;
  const [f, setF] = useState({ company: "", phone: "", email: "", password: "", confirm: "", province: "", district: "", address: "", km: "100", licence: "", registration_number: "" });
  const p = kind === "company" ? { name: f.company, phone: normalPhone(f.phone), email: f.email.trim(), password: f.password } : draft;
  const confirmRef = useRef<TextInputInstance>(null);
  const emailRef = useRef<TextInputInstance>(null);
  const [point, setPoint] = useState<Point | null>(null);
  // Province and district come from the pin; chosen by hand only when the
  // map doesn't know them (or the driver wants to change them).
  const [manual, setManual] = useState(false);
  const [sizes, setSizes] = useState<SizeOption[]>(SIZES);
  const [vehicle, setVehicle] = useState<Vehicle>({ vehicle_type: "", registration: "", size_class: "" });
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [nrc, setNrc] = useState<Doc | null>(null);
  const [licenceDoc, setLicenceDoc] = useState<Doc | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => {
    setF((x) => ({ ...x, [k]: v }));
    const ek = k === "confirm" ? "confirm_password" : k === "company" ? "name" : k;
    setErrors((e) => (e[ek] ? { ...e, [ek]: "" } : e));
  };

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

  if (kind === "individual" && (!p.email || !p.password)) {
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
    if (k === "contact") {
      if (!/^0\d{9}$/.test(normalPhone(f.phone))) e.phone = "Please enter a valid phone number, e.g. 0977 123 456.";
      if (!/^\S+@\S+\.\S+$/.test(f.email.trim())) e.email = "Please enter a valid email address.";
    }
    if (k === "coverage" || k === "location") {
      if (!point) e.point = k === "location" ? "Place the pin on your premises, or tap My location." : "Place the pin where you start from, or tap My location.";
      if (!f.province) e.province = "Please choose your province.";
      if (!f.district) e.district = "Please choose your district.";
      if (f.address.trim().length < 3) e.address = "Please add the area, street or plot number.";
    }
    if (k === "coverage" && (!/^\d+$/.test(f.km) || Number(f.km) < 1)) e.preferred_coverage_km = "Choose how far you'll deliver.";
    if (k === "password") {
      const pw = passwordRules.problem(f.password, { email: f.email, phone: normalPhone(f.phone) });
      if (pw) e.password = pw;
      else if (!f.confirm) e.confirm_password = "Please type your password again.";
      else if (f.confirm !== f.password) e.confirm_password = "The passwords don't match. Type them again.";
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
        kind, name: kind === "company" ? f.company.trim() : String(p.name || ""), contact_person: "",
        phone: String(p.phone || ""), email: String(p.email || ""), password: String(p.password || ""), confirm_password: kind === "company" ? f.confirm : String(p.password || ""), accept_terms: "1",
        province: f.province, district: f.district, address: f.address.trim(), preferred_coverage_km: kind === "company" ? "" : f.km,
        licence_number: f.licence.trim(), registration_number: f.registration_number.trim(), remember: "true",
      };
      if (point) { fields.base_lat = String(point.lat); fields.base_lng = String(point.lng); }
      Object.entries(fields).forEach(([k, v]) => form.append(k, v));
      const addDoc = async (d: Doc, owner: string) => { await appendFile(form, "documents", d); form.append("doc_types", d.type); form.append("doc_owner", owner); };
      if (kind === "individual") {
        form.append("vehicles", JSON.stringify([{ ...vehicle, vehicle_type: vehicle.vehicle_type.trim(), registration: vehicle.registration.trim() }]));
        for (const d of [nrc, licenceDoc]) if (d) await addDoc(d, "");
        for (const ph of photos) await appendFile(form, "photos", ph);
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
      if (kind === "individual" && ["email", "phone", "password"].some((k) => errs[k])) setMessage(`${errs.email || errs.phone || errs.password} Go back to change it.`);
      else setMessage(Object.keys(errs).length ? errs.vehicles || errs.documents || "Please check the highlighted fields." : err.message);
    } finally {
      setBusy(false);
    }
  }

  const last = at === steps.length - 1;
  const common = { step: before + at + 1, total, onBack: back, action: last ? "Create account" : "Continue", onAction: next, busy };
  const note = message ? <ErrorNote message={message} /> : null;

  // The pin and the address. A company: the address under the search bar,
  // then the map. A driver: the map with their coverage circle, then the
  // address. The province and district are asked only when the map doesn't
  // know them.
  const addressField = (
    <Field label="Area, street or plot no." placeholder="e.g. Plot 12, Kafue Road, Chilanga" value={f.address} onChangeText={(t) => { typed.current = Boolean(t.trim()); set("address")(t); }} error={errors.address} box={{ marginTop: S.sm }} />
  );
  const place = (coverage: boolean) => (
    <>
      <PointPicker value={point} onChange={(pt) => { setPoint(pt); setErrors((e) => ({ ...e, point: "" })); }} near={[f.district, f.province].filter(Boolean).join(", ")} error={errors.point}
        radiusKm={coverage && Number(f.km) > 0 ? Number(f.km) : undefined} between={coverage ? null : addressField} />
      {coverage ? addressField : null}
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
    </>
  );

  if (key === "company") return (
    <Wizard {...common} art={<Spot icon={<Building2 {...icon} />} tone="gold" />} title="Your company name" text="As customers will see it on their deliveries."
      below={<View style={{ alignItems: "center", paddingVertical: 6 }}><LinkText title="I already have an account" onPress={() => router.replace("/auth/sign-in")} /></View>}>
      {note}
      <Field placeholder="Company name" value={f.company} onChangeText={set("company")} error={errors.name} autoFocus autoCapitalize="words" returnKeyType="next" onSubmitEditing={next} />
    </Wizard>
  );

  if (key === "contact") return (
    <Wizard {...common} art={<Spot icon={<Phone {...icon} />} />} title="Company contact"
      text="You'll sign in with the phone number. Frontier sends updates and password resets to the email.">
      {note}
      <Label style={{ marginBottom: 6 }}>Phone number</Label>
      <PhoneField placeholder="977 123 456" value={f.phone} onChangeText={set("phone")} autoFocus returnKeyType="next" onSubmitEditing={() => emailRef.current?.focus()} submitBehavior="submit" error={errors.phone} />
      <Field ref={emailRef} label="Email" placeholder="name@company.co.zm" value={f.email} onChangeText={set("email")} keyboardType="email-address" autoCapitalize="none" autoComplete="email" textContentType="emailAddress" returnKeyType="next" onSubmitEditing={next} error={errors.email} box={{ marginTop: S.sm }} />
    </Wizard>
  );

  if (key === "location") return (
    <Wizard {...common} art={<Spot icon={<MapPinned {...icon} />} tone="gold" />} title="Your physical address" text="Where your company is. Pin it on the map, or tap My location if you're there now.">
      {note}
      {place(false)}
    </Wizard>
  );

  if (key === "password") return (
    <Wizard {...common} art={<Spot icon={<LockKeyhole {...icon} />} />} title="Create a password"
      text={`At least ${passwordRules.MIN} characters, no spaces. Type it twice to be sure; tap the eye to check what you typed.`}>
      {note}
      <PasswordField label="Password" placeholder="Password" value={f.password} onChangeText={set("password")} autoComplete="new-password" textContentType="newPassword" autoFocus returnKeyType="next" onSubmitEditing={() => confirmRef.current?.focus()} submitBehavior="submit" error={errors.password} />
      <PasswordField ref={confirmRef} label="Confirm password" placeholder="Type the password again" value={f.confirm} onChangeText={set("confirm")} autoComplete="new-password" textContentType="newPassword" returnKeyType="go" onSubmitEditing={next} error={errors.confirm_password} />
      <Small style={{ marginTop: S.md, color: C.muted, lineHeight: 19 }}>
        By creating an account you accept Frontier’s terms and policies. After signing up, add your drivers and vehicles while Frontier checks your company.
      </Small>
    </Wizard>
  );

  if (key === "coverage") return (
    <Wizard {...common} art={<Spot icon={<MapPinned {...icon} />} />} title="Your delivery coverage"
      text="How far you'll deliver, and where you start from. Requests come from inside the circle.">
      {note}
      <Label style={{ marginBottom: 8 }}>How far will you deliver? (km by road)</Label>
      <DistanceTiles value={f.km} onChange={set("km")} error={errors.preferred_coverage_km} />
      <Label style={{ marginTop: S.md, marginBottom: 8 }}>Where you start from</Label>
      {place(true)}
    </Wizard>
  );

  if (key === "type") return (
    <Wizard {...common} art={<Spot icon={<Truck {...icon} />} tone="gold" />} title="Your vehicle type" text="Pick the one closest to yours. It decides which loads you're offered.">
      {note}
      <SizeCards grid options={sizes} value={vehicle.size_class} onChange={(k) => { setVehicle((x) => ({ ...x, size_class: k })); setErrors((e) => ({ ...e, size_class: "" })); }} />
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

  return (
    <Wizard {...common} art={<Spot icon={<IdCard {...icon} />} />} title="Your NRC and driver’s licence"
      text="A clear photo or PDF of each. Frontier checks them before requests start.">
      {note}
      <DocSlot label="your NRC" type="nrc" doc={nrc || undefined} onChange={(d) => { setNrc(d); setErrors((e) => ({ ...e, nrc: "" })); }} error={errors.nrc} />
      <DocSlot label="your driver’s licence" type="drivers_licence" doc={licenceDoc || undefined} onChange={(d) => { setLicenceDoc(d); setErrors((e) => ({ ...e, licence: "" })); }} error={errors.licence || errors.documents} />
    </Wizard>
  );
}
