// 02 Create account, one question at a time. First: buying, selling,
// driving your own vehicle, or a transport company. Then everyone gives
// their name, phone number (they sign in with it), email and a password;
// buyers are done after that. Sellers add their farm and pickup point;
// drivers continue to their own steps (/auth/transporter). A company goes
// straight to /auth/transporter (company name, contact, address, password).
import { useEffect, useRef, useState } from "react";
import { TextInputInstance, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Building2, LockKeyhole, Mail, MapPin, ShoppingBasket, Smartphone, Store, Tractor, Truck, UserRound } from "lucide-react-native";
import { api, ApiError } from "@/lib/api";
import { setSignupDraft } from "@/lib/draft";
import { useSession } from "@/lib/session";
import { PROVINCES, passwordRules, zambia } from "@/shared";
import Wizard, { ChoiceCard } from "@/features/Wizard";
import { ErrorNote, Field, Label, LinkText, normalPhone, PasswordField, PhoneField, Small, Txt } from "@/ui/kit";
import { Herd, Spot } from "@/ui/Illustrations";
import PointPicker from "@/ui/PointPicker";
import { Point } from "@/ui/place";
import Select from "@/ui/Select";
import { C, R, S } from "@/ui/theme";

type Kind = "buyer" | "seller" | "transport";
type StepKey = "name" | "phone" | "email" | "password" | "farm" | "pickup";

const FLOW: Record<Kind, StepKey[]> = {
  buyer: ["name", "phone", "email", "password"],
  seller: ["name", "phone", "email", "password", "farm", "pickup"],
  transport: ["name", "phone", "email", "password"], // then /auth/transporter
};
const TOTAL: Record<Kind, number> = { buyer: 4, seller: 6, transport: 9 }; // a driver; a company signs up in /auth/transporter
// Transport: a driver with their own vehicle, or a company with drivers.
type Transport = "individual" | "company";
// Which step a field the server sent back belongs to.
const FIELD_STEP: Record<string, StepKey> = {
  name: "name", full_name: "name", phone: "phone", email: "email", password: "password", confirm_password: "password",
  business_name: "farm", province: "farm", address: "farm",
  pickup_district: "pickup", pickup_address: "pickup", pickup_point: "pickup", pickup_lat: "pickup", pickup_lng: "pickup",
};
const icon = { size: 30, color: C.green, strokeWidth: 2 };

export default function CreateAccount() {
  const params = useLocalSearchParams<{ next?: string; as?: Kind }>();
  const { refresh, setActive } = useSession();
  const [kind, setKind] = useState<Kind | null>(params.as || null);
  // From "Provide delivery": still choose own vehicle or company.
  const [choosing, setChoosing] = useState(!params.as || params.as === "transport");
  const [transport, setTransport] = useState<Transport | null>(null);
  const [at, setAt] = useState(0);
  const [f, setF] = useState({ name: "", phone: "", email: "", password: "", confirm: "", business_name: "", province: "", address: "", pickup_district: "", pickup_address: "" });
  const [point, setPoint] = useState<Point | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const confirmRef = useRef<TextInputInstance>(null);
  // The pickup point: the place searched (or pinned) names it; its district
  // comes from the map. A district list shows only if the map can't tell.
  const [placeName, setPlaceName] = useState("");
  const [askDistrict, setAskDistrict] = useState(false);
  useEffect(() => {
    if (!point) return;
    const t = setTimeout(() => {
      api(null, `/api/geocode/reverse?${new URLSearchParams({ lat: String(point.lat), lng: String(point.lng) })}`)
        .then(({ data }) => data)
        .catch(() => null)
        .then((data) => {
          const label = placeName || String(data?.label || "") || `Pinned point ${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}`;
          setF((x) => {
            const inLabel = zambia.list(x.province).find((d) => label.toLowerCase().includes(d.toLowerCase())) || "";
            const district = zambia.match(x.province, String(data?.district || "")) || inLabel;
            setAskDistrict(!district);
            return { ...x, pickup_address: label.slice(0, 255), pickup_district: district };
          });
          setErrors((e) => ({ ...e, pickup_address: "", pickup_district: "" }));
        });
    }, 300);
    return () => clearTimeout(t);
  }, [point, placeName]);
  const set = (k: keyof typeof f) => (v: string) => {
    setF((x) => ({ ...x, [k]: v }));
    const ek = k === "confirm" ? "confirm_password" : k;
    setErrors((e) => (e[ek] ? { ...e, [ek]: "" } : e));
  };
  const haveAccount = (
    <View style={{ alignItems: "center", paddingVertical: 6 }}>
      <LinkText title="I already have an account" onPress={() => router.replace({ pathname: "/auth/sign-in", params: params.next ? { next: params.next } : {} })} />
    </View>
  );

  // 1. Buying, selling or delivering.
  if (choosing || !kind) {
    const onlyTransport = params.as === "transport";
    const ready = kind && (kind !== "transport" || transport);
    return (
      <Wizard step={0} total={1} art={<Herd width={210} />} title={onlyTransport ? "How do you deliver?" : "How will you use Frontier?"} text="Choose one. You can add another kind of account later."
        action="Continue" disabled={!ready} below={haveAccount}
        onAction={() => {
          if (kind === "transport" && transport === "company") return router.push({ pathname: "/auth/transporter", params: { kind: "company" } });
          setChoosing(false);
          setAt(0);
        }}>
        {onlyTransport ? null : (
          <>
            <ChoiceCard title="I want to buy" text="Livestock, feed and farm supplies, delivered to you." icon={<ShoppingBasket {...icon} size={26} />} on={kind === "buyer"} onPress={() => setKind("buyer")} />
            <ChoiceCard title="I want to sell" text="List animals and farm goods, and reach customers across Zambia." icon={<Store {...icon} size={26} />} on={kind === "seller"} onPress={() => setKind("seller")} />
          </>
        )}
        <ChoiceCard title="I’m a driver" text="I drive my own vehicle and earn per trip." icon={<Truck {...icon} size={26} />} on={kind === "transport" && transport === "individual"} onPress={() => { setKind("transport"); setTransport("individual"); }} />
        <ChoiceCard title="Transport company" text="I have vehicles and drivers." icon={<Building2 {...icon} size={26} />} on={kind === "transport" && transport === "company"} onPress={() => { setKind("transport"); setTransport("company"); }} />
      </Wizard>
    );
  }

  const flow = FLOW[kind];
  const key = flow[at];
  const back = () => {
    setMessage("");
    if (at > 0) setAt(at - 1);
    else if (!params.as || params.as === "transport") setChoosing(true);
    else if (router.canGoBack()) router.back();
    else router.replace("/");
  };

  function check(k: StepKey): Record<string, string> {
    const e: Record<string, string> = {};
    if (k === "name" && f.name.trim().length < 2) e.name = "Please enter your full name.";
    if (k === "phone" && !/^0\d{9}$/.test(normalPhone(f.phone))) e.phone = "Please enter a valid phone number, e.g. 0977 123 456.";
    if (k === "email" && !/^\S+@\S+\.\S+$/.test(f.email.trim())) e.email = "Please enter a valid email address.";
    if (k === "password") {
      const pw = passwordRules.problem(f.password, { email: f.email, phone: normalPhone(f.phone) });
      if (pw) e.password = pw;
      else if (!f.confirm) e.confirm_password = "Please type your password again.";
      else if (f.confirm !== f.password) e.confirm_password = "The passwords don't match. Type them again.";
    }
    if (k === "farm") {
      if (!f.province) e.province = "Please choose your province.";
      if (f.address.trim().length < 2) e.address = "Please enter your town or farm location.";
    }
    if (k === "pickup") {
      if (!point) e.pickup_point = "Search your farm or tap the map where transporters collect from you.";
      else if (!f.pickup_address) e.pickup_point = "One moment: finding the place on the map.";
      else if (!f.pickup_district) e.pickup_district = "Please choose the district.";
    }
    return e;
  }

  async function finish() {
    if (!kind || kind === "transport") return;
    setBusy(true);
    setErrors({});
    setMessage("");
    const base = { phone: normalPhone(f.phone), email: f.email.trim(), password: f.password, confirm_password: f.confirm, accept_terms: true, remember: true };
    const body = kind === "buyer" ? { ...base, full_name: f.name.trim() } : {
      ...base, name: f.name.trim(), business_name: f.business_name.trim(), province: f.province, address: f.address.trim(),
      pickup_district: f.pickup_district, pickup_address: f.pickup_address.trim(), pickup_lat: point?.lat ?? "", pickup_lng: point?.lng ?? "",
    };
    try {
      await api(kind, `/api/${kind}/auth/register`, { body });
      await refresh(kind);
      setActive(kind);
      // A new buyer confirms their email next, unless they were on their way somewhere (checkout).
      if (kind === "buyer") router.replace((params.next as any) || "/shop/confirm-email");
      else router.replace("/seller/waiting");
    } catch (e) {
      const err = e as ApiError;
      const errs = err.errors || {};
      setErrors(errs);
      // Back to the first step with a problem.
      const first = flow.findIndex((s) => Object.keys(errs).some((k) => errs[k] && FIELD_STEP[k] === s));
      if (first >= 0) setAt(first);
      setMessage(Object.keys(errs).length ? "" : err.message);
    } finally {
      setBusy(false);
    }
  }

  function next() {
    if (!kind) return;
    const e = check(key);
    setErrors(e);
    if (Object.keys(e).length) return;
    if (at < flow.length - 1) return setAt(at + 1);
    if (kind === "transport") {
      setSignupDraft({ name: f.name.trim(), phone: normalPhone(f.phone), email: f.email.trim(), password: f.password });
      return router.push({ pathname: "/auth/transporter", params: { kind: "individual" } });
    }
    finish();
  }

  const last = at === flow.length - 1 && kind !== "transport";
  const common = { step: at + 1, total: TOTAL[kind], onBack: back, action: last ? "Create account" : "Continue", onAction: next, busy, below: at === 0 ? haveAccount : undefined };
  const note = message ? <ErrorNote message={message} /> : null;

  if (key === "name") return (
    <Wizard {...common} art={<Spot icon={<UserRound {...icon} />} />} title="What's your name?"
      text={kind === "seller" ? "Customers see it on your listings." : kind === "transport" ? "Your own name, as on your driver’s licence." : "So sellers and drivers know who you are."}>
      {note}
      <Field placeholder="Full name" value={f.name} onChangeText={set("name")} autoComplete="name" textContentType="name" autoFocus returnKeyType="next" onSubmitEditing={next} error={errors.name || errors.full_name} />
    </Wizard>
  );
  if (key === "phone") return (
    <Wizard {...common} art={<Spot icon={<Smartphone {...icon} />} tone="gold" />} title="Your phone number"
      text={kind === "seller" ? "You'll sign in with it, and customers can reach you on it (WhatsApp works best)." : "You'll sign in with it. Drivers and Frontier call it about your orders."}>
      {note}
      <PhoneField placeholder="977 123 456" value={f.phone} onChangeText={set("phone")} autoFocus returnKeyType="next" onSubmitEditing={next} error={errors.phone} />
    </Wizard>
  );
  if (key === "email") return (
    <Wizard {...common} art={<Spot icon={<Mail {...icon} />} />} title="Your email" text="For receipts, updates, and resetting your password.">
      {note}
      <Field placeholder="name@example.com" value={f.email} onChangeText={set("email")} keyboardType="email-address" autoCapitalize="none" autoComplete="email" textContentType="emailAddress" autoFocus returnKeyType="next" onSubmitEditing={next} error={errors.email} />
    </Wizard>
  );
  if (key === "password") return (
    <Wizard {...common} art={<Spot icon={<LockKeyhole {...icon} />} tone="gold" />} title="Create a password"
      text={`At least ${passwordRules.MIN} characters, no spaces. Type it twice to be sure; tap the eye to check what you typed.`}>
      {note}
      <PasswordField label="Password" placeholder="Password" value={f.password} onChangeText={set("password")} autoComplete="new-password" textContentType="newPassword" autoFocus returnKeyType="next" onSubmitEditing={() => confirmRef.current?.focus()} submitBehavior="submit" error={errors.password} />
      <PasswordField ref={confirmRef} label="Confirm password" placeholder="Type the password again" value={f.confirm} onChangeText={set("confirm")} autoComplete="new-password" textContentType="newPassword" returnKeyType={last ? "go" : "next"} onSubmitEditing={next} error={errors.confirm_password} />
      <Small style={{ marginTop: S.md, color: C.muted, lineHeight: 19 }}>
        By creating an account you accept Frontier’s terms and policies (Profile › Help and policies).
      </Small>
    </Wizard>
  );
  if (key === "farm") return (
    <Wizard {...common} art={<Spot icon={<Tractor {...icon} />} />} title="Tell us about your farm" text="Customers see your area on your listings.">
      {note}
      <Field placeholder="Farm or business name (optional)" value={f.business_name} onChangeText={set("business_name")} error={errors.business_name} />
      <Select placeholder="Province" title="Your province" value={f.province} error={errors.province}
        options={PROVINCES.map((p) => ({ value: p, label: p }))}
        onChange={(v) => { setF((x) => ({ ...x, province: v, pickup_district: zambia.match(v, x.pickup_district) ? x.pickup_district : "" })); setErrors((e) => ({ ...e, province: "" })); }} />
      <Field placeholder="Town or farm location" value={f.address} onChangeText={set("address")} error={errors.address} />
    </Wizard>
  );
  return (
    <Wizard {...common} art={<Spot icon={<MapPin {...icon} />} tone="gold" />} title="Your pickup point" text="Where transporters collect what you sell. Search your farm, or tap the map at your farm gate.">
      {note}
      <Label style={{ marginBottom: 6 }}>Pickup point</Label>
      <View style={{ minHeight: 54, borderRadius: R.md, backgroundColor: C.fill, paddingHorizontal: 16, paddingVertical: 12, flexDirection: "row", alignItems: "center", gap: 10, marginBottom: S.sm, borderWidth: errors.pickup_point ? 1 : 0, borderColor: "#F2B8B5" }}
        accessibilityLabel={f.pickup_address ? `Pickup point: ${f.pickup_address}` : "No pickup point yet"}>
        <MapPin size={18} color={f.pickup_address ? C.green : C.faint} />
        <Txt style={{ flex: 1, fontSize: 15, color: f.pickup_address ? C.ink : C.faint }} numberOfLines={2}>{f.pickup_address || "Search below or tap the map"}</Txt>
      </View>
      {askDistrict || errors.pickup_district ? (
        <Select placeholder="District" title="Pickup district" value={f.pickup_district} error={errors.pickup_district} disabled={!f.province}
          options={(f.province ? zambia.list(f.province) : []).map((d) => ({ value: d, label: d }))}
          onChange={(v) => { set("pickup_district")(v); }} />
      ) : null}
      <PointPicker value={point} near={f.province ? `${f.address}, ${f.province}` : f.address} error={errors.pickup_point || errors.pickup_address}
        onChange={(p, label) => { setPlaceName(label || ""); setPoint(p); setF((x) => ({ ...x, pickup_address: "" })); setErrors((e) => ({ ...e, pickup_point: "" })); }} />
    </Wizard>
  );
}
