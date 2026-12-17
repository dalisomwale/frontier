// The seller's details: name, farm, WhatsApp number, email, province, town.
import { useState } from "react";
import { api, ApiError } from "@/lib/api";
import { useSession } from "@/lib/session";
import { PROVINCES } from "@/shared";
import { Button, ErrorNote, Field, Note, Screen } from "@/ui/kit";
import Select from "@/ui/Select";

export default function SellerDetails() {
  const { accounts, setAccount } = useSession();
  const me = accounts.seller || {};
  const [f, setF] = useState({ name: me.name || "", business_name: me.business_name || "", phone: me.phone || "", email: me.email || "", province: me.province || "", address: me.address || "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));

  async function save() {
    setBusy(true);
    setErrors({});
    setMessage("");
    setDone("");
    try {
      const res = await api("seller", "/api/seller/me", { method: "PUT", body: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim()])) });
      if (res.data) setAccount("seller", res.data);
      setDone(res.message || "Saved.");
    } catch (e) {
      const err = e as ApiError;
      setErrors(err.errors || {});
      if (!Object.keys(err.errors || {}).length) setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen back="back" title="Your details" footer={<Button title="Save details" onPress={save} loading={busy} />}>
      {message ? <ErrorNote message={message} /> : null}
      {done ? <Note tone="good">{done}</Note> : null}
      <Field placeholder="Your name" value={f.name} onChangeText={set("name")} error={errors.name} />
      <Field placeholder="Farm or business name" value={f.business_name} onChangeText={set("business_name")} error={errors.business_name} />
      <Field placeholder="WhatsApp number" value={f.phone} onChangeText={set("phone")} keyboardType="phone-pad" error={errors.phone} />
      <Field placeholder="Email" value={f.email} onChangeText={set("email")} keyboardType="email-address" autoCapitalize="none" error={errors.email} />
      <Select placeholder="Province" title="Province" value={f.province} options={PROVINCES.map((p) => ({ value: p, label: p }))} onChange={set("province")} error={errors.province} />
      <Field placeholder="Town or farm location" value={f.address} onChangeText={set("address")} error={errors.address} />
    </Screen>
  );
}
