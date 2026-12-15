// 04 Inquire (a sheet over the listing): ask Frontier about it. Signed-in
// buyers only type their question; others also give a name and email.
import { useState } from "react";
import { ScrollView, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { api, ApiError } from "@/lib/api";
import { useSession } from "@/lib/session";
import { Button, ErrorNote, Field, H1, Note, Small } from "@/ui/kit";
import { C, S } from "@/ui/theme";

export default function Inquire() {
  const { id, title } = useLocalSearchParams<{ id: string; title?: string }>();
  const { accounts } = useSession();
  const me = accounts.buyer;
  const [name, setName] = useState(me?.full_name || "");
  const [email, setEmail] = useState(me?.email || "");
  const [phone, setPhone] = useState(me?.phone || "");
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  async function send() {
    setBusy(true);
    setErrors({});
    setNote("");
    try {
      await api(null, "/api/inquiries", { body: { livestock_id: Number(id), full_name: name.trim(), email: email.trim(), phone: phone.trim(), message: message.trim() } });
      setSent(true);
    } catch (e) {
      const err = e as ApiError;
      setErrors(err.errors || {});
      if (!Object.keys(err.errors || {}).length) setNote(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (sent) return (
    <View style={{ flex: 1, backgroundColor: C.page, padding: S.gutter, paddingTop: S.xl }}>
      <H1>Sent</H1>
      <Small style={{ marginTop: 6 }}>Frontier will get back to you on {phone || "your phone"} soon.</Small>
      <Button title="Done" onPress={() => router.back()} style={{ marginTop: S.xl }} />
    </View>
  );

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.page }} contentContainerStyle={{ padding: S.gutter, paddingTop: S.xl }} keyboardShouldPersistTaps="handled">
      <H1>Ask about this</H1>
      {title ? <Small style={{ marginTop: 4, marginBottom: S.lg }}>{title}</Small> : <View style={{ height: S.lg }} />}
      {note ? <ErrorNote message={note} /> : null}
      {!me ? (
        <>
          <Field placeholder="Your name" value={name} onChangeText={setName} autoComplete="name" error={errors.full_name} />
          <Field placeholder="Your email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" error={errors.email} />
        </>
      ) : null}
      <Field placeholder="Your phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" error={errors.phone} />
      <Field placeholder="Your question" value={message} onChangeText={setMessage} multiline error={errors.message} />
      {me && (errors.full_name || errors.email) ? <Note tone="warn">{errors.full_name || errors.email}</Note> : null}
      <Button title="Send" onPress={send} loading={busy} style={{ marginTop: S.sm }} />
    </ScrollView>
  );
}
