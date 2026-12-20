// A company's driver who signed in with the code their company gave them:
// before anything else they choose their own password (the code stops
// working). Shown instead of the transport screens until it's done.
import { useState } from "react";
import { Text, View } from "react-native";
import { KeyRound } from "lucide-react-native";
import { api, ApiError } from "@/lib/api";
import { useSession } from "@/lib/session";
import { passwordRules } from "@/shared";
import { Button, ErrorNote, HeroIcon, PasswordField, Screen, Small } from "@/ui/kit";
import { C, F, S } from "@/ui/theme";

export default function FirstPassword() {
  const { accounts, setAccount } = useSession();
  const me = accounts.transport || {};
  const first = String(me.driver?.name || "").split(" ")[0];
  const [fresh, setFresh] = useState("");
  const [again, setAgain] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    const problem = passwordRules.problem(fresh, { phone: me.driver?.phone });
    if (problem) return setErrors({ new_password: problem });
    if (again !== fresh) return setErrors({ confirm_password: "The two passwords don't match." });
    setBusy(true);
    setErrors({});
    setMessage("");
    try {
      const res = await api("transport", "/api/transport/me/password", { method: "PATCH", body: { new_password: fresh } });
      setAccount("transport", { ...me, driver: res.data?.driver || { ...me.driver, must_change_password: false } });
    } catch (e) {
      const err = e as ApiError;
      setErrors(err.errors || {});
      if (!Object.keys(err.errors || {}).length) setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen footer={<Button title="Save password" onPress={save} loading={busy} disabled={!fresh || !again} />}>
      <View style={{ alignItems: "center", marginTop: S.xxl, marginBottom: S.xl }}>
        <HeroIcon tone="green"><KeyRound size={36} color="#fff" /></HeroIcon>
        <Text style={{ fontFamily: F.heavy, fontSize: 26, color: C.ink, marginTop: S.lg, textAlign: "center" }}>{first ? `Welcome, ${first}` : "Welcome"}</Text>
        <Small style={{ marginTop: 6, textAlign: "center", fontSize: 14 }}>Make your own password. Use it to sign in from now on.</Small>
      </View>
      {message ? <ErrorNote message={message} /> : null}
      <PasswordField label="New password" value={fresh} onChangeText={setFresh} autoComplete="new-password" error={errors.new_password} />
      <PasswordField label="Type it again" value={again} onChangeText={setAgain} autoComplete="new-password" error={errors.confirm_password} />
    </Screen>
  );
}
