// Your details: name, phone, email, town or area.
import { useState } from "react";
import { api, ApiError } from "@/lib/api";
import { useSession } from "@/lib/session";
import { Button, ErrorNote, Field, Note, Screen } from "@/ui/kit";

export default function Details() {
  const { accounts, setAccount } = useSession();
  const me = accounts.buyer || {};
  const [f, setF] = useState({ full_name: me.full_name || "", phone: me.phone || "", email: me.email || "", location: me.location || "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setErrors({});
    setMessage("");
    setDone("");
    try {
      const res = await api("buyer", "/api/buyer/me", { method: "PUT", body: { full_name: f.full_name.trim(), phone: f.phone.trim(), email: f.email.trim(), location: f.location.trim() } });
      if (res.data) setAccount("buyer", res.data);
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
      <Field placeholder="Full name" accessibilityLabel="Full name" value={f.full_name} onChangeText={(v) => setF((x) => ({ ...x, full_name: v }))} autoComplete="name" error={errors.full_name} />
      <Field placeholder="Phone number" accessibilityLabel="Phone number" value={f.phone} onChangeText={(v) => setF((x) => ({ ...x, phone: v }))} keyboardType="phone-pad" autoComplete="tel" error={errors.phone} />
      <Field placeholder="Email" accessibilityLabel="Email" value={f.email} onChangeText={(v) => setF((x) => ({ ...x, email: v }))} keyboardType="email-address" autoCapitalize="none" autoComplete="email" error={errors.email} />
      <Field placeholder="Town or area, e.g. Chongwe" accessibilityLabel="Town or area" value={f.location} onChangeText={(v) => setF((x) => ({ ...x, location: v }))} autoComplete="postal-address-locality" error={errors.location} />
    </Screen>
  );
}
