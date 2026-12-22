// 03 Reset password: email, then the 6-digit code from the email and the
// new password. The code works for every account with that email (buyer,
// seller, transporter); drivers ask their company for a new code instead.
import { useRef, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, TextInputInstance, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { api, ApiError, Role } from "@/lib/api";
import { passwordRules } from "@/shared";
import { Button, ErrorNote, Field, PasswordField, LinkText, Note, Screen } from "@/ui/kit";
import { C, F, R, S } from "@/ui/theme";

const ROLES: Role[] = ["buyer", "seller", "transport"];

export default function Reset() {
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(params.email || "");
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const codeInput = useRef<TextInputInstance>(null);

  async function send() {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setErrors({ email: "Please enter a valid email address." });
    setBusy(true);
    setErrors({});
    setMessage("");
    // Every account type: the person may be a buyer and a seller.
    const results = await Promise.allSettled(ROLES.map((r) => api(r, `/api/${r === "transport" ? "transport" : r}/auth/forgot`, { body: { email: email.trim() } })));
    setBusy(false);
    const ok = results.some((r) => r.status === "fulfilled");
    if (!ok) {
      const first = results.find((r) => r.status === "rejected") as PromiseRejectedResult | undefined;
      setMessage(first?.reason?.message || "Couldn't send the code. Please try again.");
      return;
    }
    setSent(true);
    setTimeout(() => codeInput.current?.focus(), 300);
  }

  async function save() {
    const e: Record<string, string> = {};
    if (!/^\d{6}$/.test(code)) e.code = "Enter the 6-digit code from the email.";
    const problem = passwordRules.problem(pw, { email });
    if (problem) e.password = problem;
    else if (pw !== pw2) e.confirm = "The passwords don't match.";
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    setMessage("");
    // The code belongs to one of the account types; try each.
    const results = await Promise.allSettled(ROLES.map((r) => api(r, `/api/${r}/auth/reset`, { body: { email: email.trim(), code, password: pw } })));
    setBusy(false);
    if (results.some((r) => r.status === "fulfilled")) {
      router.replace({ pathname: "/auth/sign-in", params: {} });
      return;
    }
    const errs = results.map((r) => (r as PromiseRejectedResult).reason as ApiError);
    const pwErr = errs.find((x) => x?.errors?.password);
    const lost = errs.find((x) => x?.status === 0 || x?.status >= 500);
    if (pwErr) setErrors({ password: pwErr.errors.password });
    else if (lost) setMessage(lost.message); // no answer: the code may be fine
    else setMessage(errs.find((x) => /many/i.test(x?.message))?.message || "That code is wrong or has expired.");
  }

  if (!sent) {
    return (
      <Screen back="back" title="Reset password" subtitle="We'll email you a 6-digit code."
        footer={<Button title="Send code" onPress={send} loading={busy} />}>
        {message ? <ErrorNote message={message} /> : null}
        <Field placeholder="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" error={errors.email} onSubmitEditing={send} />
        <Note>Drivers: ask your company for a new sign-in code.</Note>
      </Screen>
    );
  }

  return (
    <Screen back="back" onBack={() => setSent(false)} title="Reset password" subtitle="We sent a code to your email"
      footer={
        <>
          <Button title="Save password" onPress={save} loading={busy} />
          <View style={{ alignItems: "center", paddingVertical: 6 }}><LinkText title="Resend code" onPress={send} /></View>
        </>
      }>
      {message ? <ErrorNote message={message} /> : null}
      {/* Six boxes, one hidden input: works with paste and SMS/email autofill. */}
      <Pressable onPress={() => codeInput.current?.focus()} accessibilityLabel="6-digit code" style={st.boxes}>
        {Array.from({ length: 6 }).map((_, i) => (
          <View key={i} style={[st.box, i === code.length && st.boxNow]}>
            <Text style={st.digit}>{code[i] || ""}</Text>
          </View>
        ))}
        <TextInput
          ref={codeInput}
          value={code}
          onChangeText={(t) => setCode(t.replace(/\D/g, "").slice(0, 6))}
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="one-time-code"
          maxLength={6}
          style={st.hidden}
          accessibilityLabel="Code"
        />
      </Pressable>
      {errors.code ? <Text style={st.err}>{errors.code}</Text> : null}
      <PasswordField placeholder="New password" value={pw} onChangeText={setPw} autoComplete="new-password" error={errors.password} box={{ marginTop: S.lg }} />
      <PasswordField placeholder="Confirm password" value={pw2} onChangeText={setPw2} autoComplete="new-password" error={errors.confirm} />
    </Screen>
  );
}

const st = StyleSheet.create({
  boxes: { flexDirection: "row", gap: 8, marginTop: S.sm },
  box: { flex: 1, height: 54, borderRadius: R.md, backgroundColor: C.fill, alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: "transparent" },
  boxNow: { borderColor: C.green },
  digit: { fontFamily: F.heavy, fontSize: 22, color: C.ink },
  hidden: { position: "absolute", opacity: 0.01, width: "100%", height: "100%" },
  err: { color: C.redText, fontFamily: F.regular, fontSize: 13, marginTop: 6 },
});
