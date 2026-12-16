// How Frontier and customers reach the provider.
import { useState } from "react";
import { api, ApiError } from "@/lib/api";
import { useSession } from "@/lib/session";
import { Button, ErrorNote, Field, Note, Screen } from "@/ui/kit";

export default function Contact() {
  const { accounts, setAccount } = useSession();
  const me = accounts.transport || {};
  const [f, setF] = useState({ contact_person: me.contact_person || "", phone: me.phone || "", email: me.email || "" });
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
      const res = await api("transport", "/api/transport/me", { method: "PUT", body: { contact_person: f.contact_person.trim(), phone: f.phone.trim(), email: f.email.trim() } });
      setAccount("transport", { ...me, ...res.data });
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
    <Screen back="back" title="Contact details" footer={<Button title="Save" onPress={save} loading={busy} />}>
      {message ? <ErrorNote message={message} /> : null}
      {done ? <Note tone="good">{done}</Note> : null}
      {me.kind === "company" ? <Field label="Contact person" value={f.contact_person} onChangeText={(t) => setF((x) => ({ ...x, contact_person: t }))} error={errors.contact_person} /> : null}
      <Field label="Phone" value={f.phone} onChangeText={(t) => setF((x) => ({ ...x, phone: t }))} keyboardType="phone-pad" error={errors.phone} />
      <Field label="Email" value={f.email} onChangeText={(t) => setF((x) => ({ ...x, email: t }))} keyboardType="email-address" autoCapitalize="none" error={errors.email} />
    </Screen>
  );
}
