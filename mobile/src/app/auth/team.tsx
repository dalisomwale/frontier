// The Frontier team's sign-in (admin accounts are separate).
import { useState } from "react";
import { router } from "expo-router";
import { ApiError } from "@/lib/api";
import { useSession } from "@/lib/session";
import { Button, ErrorNote, Field, Screen } from "@/ui/kit";

export default function TeamSignIn() {
  const { signInAdmin } = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function submit() {
    setBusy(true);
    setMessage("");
    try {
      await signInAdmin(email, password);
      router.replace("/admin");
    } catch (e) {
      setMessage((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen back="back" title="Frontier team" subtitle="Administrator sign in" footer={<Button title="Sign in" onPress={submit} loading={busy} />}>
      {message ? <ErrorNote message={message} /> : null}
      <Field placeholder="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
      <Field placeholder="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" onSubmitEditing={submit} />
    </Screen>
  );
}
