// 02 Create account. Buyer / Seller / Transporter. Everyone starts with name,
// phone, email and password; buyers are done after that. Sellers add their
// farm and pickup point; transporters continue to their own steps.
import { useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { api, ApiError } from "@/lib/api";
import { setSignupDraft } from "@/lib/draft";
import { useSession } from "@/lib/session";
import { PROVINCES, passwordRules, zambia } from "@/shared";
import { Button, Chips, ErrorNote, Field, H2, Label, LinkText, Screen, Small } from "@/ui/kit";
import PointPicker from "@/ui/PointPicker";
import { Point } from "@/ui/place";
import Select from "@/ui/Select";
import { C, S } from "@/ui/theme";

type Kind = "buyer" | "seller" | "transport";

export default function CreateAccount() {
  const params = useLocalSearchParams<{ next?: string; as?: Kind }>();
  const { refresh, setActive } = useSession();
  const [kind, setKind] = useState<Kind>(params.as || "buyer");
  const [step, setStep] = useState(1);
  const [f, setF] = useState({ name: "", phone: "", email: "", password: "", business_name: "", province: "", address: "", pickup_district: "", pickup_address: "" });
  const [point, setPoint] = useState<Point | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));

  function checkFirst() {
    const e: Record<string, string> = {};
    if (f.name.trim().length < 2) e.name = "Please enter your full name.";
    if (!/^[+\d][\d\s-]{6,}$/.test(f.phone.trim())) e.phone = "Please enter a valid phone number, e.g. 0977 123 456.";
    if (!/^\S+@\S+\.\S+$/.test(f.email.trim())) e.email = "Please enter a valid email address.";
    const pw = passwordRules.problem(f.password, { email: f.email, phone: f.phone });
    if (pw) e.password = pw;
    setErrors(e);
    return !Object.keys(e).length;
  }

  async function finish(role: "buyer" | "seller", body: Record<string, unknown>) {
    setBusy(true);
    setErrors({});
    setMessage("");
    try {
      await api(role, `/api/${role}/auth/register`, { body: { ...body, remember: true } });
      await refresh(role);
      setActive(role);
      // A new buyer confirms their email next, unless they were on their way somewhere (checkout).
      if (role === "buyer") router.replace((params.next as any) || "/shop/confirm-email");
      else router.replace("/seller/waiting");
    } catch (e) {
      const err = e as ApiError;
      setErrors(err.errors || {});
      // Mistakes in the first step's fields: back to it.
      if (role === "seller" && ["name", "phone", "email", "password"].some((k) => err.errors?.[k])) setStep(1);
      setMessage(Object.keys(err.errors || {}).length ? "" : err.message);
    } finally {
      setBusy(false);
    }
  }

  function next() {
    if (!checkFirst()) return;
    const base = { phone: f.phone.trim(), email: f.email.trim(), password: f.password, confirm_password: f.password, accept_terms: true };
    if (kind === "buyer") return finish("buyer", { ...base, full_name: f.name.trim() });
    if (kind === "transport") {
      setSignupDraft({ name: f.name.trim(), phone: base.phone, email: base.email, password: f.password });
      return router.push("/auth/transporter");
    }
    setStep(2);
  }

  const districts = f.province ? zambia.list(f.province) : [];

  if (step === 2) {
    return (
      <Screen
        back="back"
        onBack={() => setStep(1)}
        title="Your farm"
        subtitle="Step 2 of 2 · Buyers see your area. Transporters collect from your pickup point."
        footer={<Button title="Create account" loading={busy} onPress={() => finish("seller", {
          name: f.name.trim(), phone: f.phone.trim(), email: f.email.trim(), password: f.password, confirm_password: f.password, accept_terms: true,
          business_name: f.business_name.trim(), province: f.province, address: f.address.trim(),
          pickup_district: f.pickup_district, pickup_address: f.pickup_address.trim(), pickup_lat: point?.lat ?? "", pickup_lng: point?.lng ?? "",
        })} />}
      >
        {message ? <ErrorNote message={message} /> : null}
        <Field placeholder="Farm or business name (optional)" value={f.business_name} onChangeText={set("business_name")} error={errors.business_name} />
        <Select placeholder="Province" title="Your province" value={f.province} error={errors.province}
          options={PROVINCES.map((p) => ({ value: p, label: p }))}
          onChange={(v) => setF((x) => ({ ...x, province: v, pickup_district: zambia.match(v, x.pickup_district) ? x.pickup_district : "" }))} />
        <Field placeholder="Town or farm location" value={f.address} onChangeText={set("address")} error={errors.address} />
        <H2 style={{ marginTop: S.lg, marginBottom: S.sm }}>Pickup point</H2>
        <Select placeholder="District" title="Pickup district" value={f.pickup_district} error={errors.pickup_district} disabled={!f.province}
          options={districts.map((d) => ({ value: d, label: d }))} onChange={set("pickup_district")} />
        <Field placeholder="Address or directions" value={f.pickup_address} onChangeText={set("pickup_address")} error={errors.pickup_address} />
        <PointPicker value={point} onChange={(p) => setPoint(p)} near={[f.pickup_district, f.province].filter(Boolean).join(", ")} error={errors.pickup_point} />
      </Screen>
    );
  }

  return (
    <Screen
      back="back"
      title={kind === "seller" ? "Sell on Frontier" : kind === "transport" ? "Drive with Frontier" : "Create account"}
      subtitle={kind === "seller" ? "Step 1 of 2" : kind === "transport" ? "Step 1 of 3" : undefined}
      footer={
        <>
          <Button title="Continue" onPress={next} loading={busy} />
          <View style={{ alignItems: "center", paddingVertical: 6 }}>
            <LinkText title="I have an account" onPress={() => (router.canGoBack() ? router.back() : router.replace("/auth/sign-in"))} />
          </View>
        </>
      }
    >
      {params.as ? null : <Chips<Kind> options={[["buyer", "Buyer"], ["seller", "Seller"], ["transport", "Transporter"]]} value={kind} onChange={setKind} style={{ marginBottom: S.lg }} />}
      {message ? <ErrorNote message={message} /> : null}
      <Field placeholder="Full name" value={f.name} onChangeText={set("name")} autoComplete="name" textContentType="name" error={errors.name || errors.full_name} />
      <Field placeholder={kind === "seller" ? "Phone number (WhatsApp)" : "Phone number"} value={f.phone} onChangeText={set("phone")} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" error={errors.phone} />
      <Field placeholder="Email" value={f.email} onChangeText={set("email")} keyboardType="email-address" autoCapitalize="none" autoComplete="email" textContentType="emailAddress" error={errors.email} />
      <Field placeholder="Password" value={f.password} onChangeText={set("password")} secureTextEntry autoComplete="new-password" textContentType="newPassword" error={errors.password} />
      <Label style={{ marginTop: 2 }}>At least {passwordRules.MIN} characters, no spaces.</Label>
      <Small style={{ marginTop: S.lg, color: C.muted }}>
        By continuing you accept Frontier’s terms and policies (Account, Help and policies).
      </Small>
    </Screen>
  );
}
