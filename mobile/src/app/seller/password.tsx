// Change Password, as on the website's Profile: the path Profile / Change
// Password, a card with the current and new password (each with Show), and
// Cancel / Update Password.
import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { Eye, EyeOff } from "lucide-react-native";
import { api, ApiError } from "@/lib/api";
import { useSession } from "@/lib/session";
import { passwordRules } from "@/shared";
import { ErrorNote, Note } from "@/ui/kit";
import { F } from "@/ui/theme";
import { GoldButton, OutlineButton, SellerPage, W, WCard, WLabel, WNote, webBox } from "@/features/seller/kit";

function Secret({ label, value, onChangeText, error, autoComplete }: { label: string; value: string; onChangeText: (v: string) => void; error?: string; autoComplete: "current-password" | "new-password" }) {
  const [show, setShow] = useState(false);
  return (
    <View style={{ marginBottom: 14 }}>
      <WLabel label={label} />
      <View style={webBox(error)}>
        <TextInput value={value} onChangeText={onChangeText} secureTextEntry={!show} autoComplete={autoComplete} autoCapitalize="none"
          accessibilityLabel={label} style={st.input} placeholderTextColor={W.faint} />
        <Pressable onPress={() => setShow((s) => !s)} hitSlop={8} accessibilityRole="button" accessibilityLabel={show ? "Hide password" : "Show password"}>
          {show ? <EyeOff size={18} color={W.faint} /> : <Eye size={18} color={W.faint} />}
        </Pressable>
      </View>
      <WNote error={error} />
    </View>
  );
}

export default function SellerPassword() {
  const { accounts } = useSession();
  const me = accounts.seller || {};
  const [current, setCurrent] = useState("");
  const [fresh, setFresh] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    setMessage("");
    setDone("");
    const problem = passwordRules.problem(fresh, { email: me.email, phone: me.phone });
    if (problem) return setErrors({ new_password: problem });
    setBusy(true);
    setErrors({});
    try {
      const res = await api("seller", "/api/seller/me/password", { method: "PATCH", body: { current_password: current, new_password: fresh } });
      setDone(res.message || "Password updated.");
      setCurrent("");
      setFresh("");
    } catch (e) {
      const err = e as ApiError;
      setErrors(err.errors || {});
      if (!Object.keys(err.errors || {}).length) setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SellerPage
      title="Profile"
      crumbs={[{ label: "Profile", onPress: () => router.back() }, { label: "Change Password" }]}
      footer={
        <View style={{ flexDirection: "row", gap: 10 }}>
          <OutlineButton title="Cancel" onPress={() => router.back()} style={{ flex: 1 }} />
          <GoldButton title="Update Password" onPress={save} loading={busy} style={{ flex: 1.3 }} />
        </View>
      }
    >
      {message ? <ErrorNote message={message} /> : null}
      {done ? <Note tone="good">{done}</Note> : null}
      <WCard>
        <Text style={st.title}>Change Password</Text>
        <Text style={st.sub}>{"You'll get an email whenever it changes."}</Text>
        <Secret label="Current password" value={current} onChangeText={setCurrent} autoComplete="current-password" error={errors.current_password} />
        <Secret label="New password" value={fresh} onChangeText={setFresh} autoComplete="new-password" error={errors.new_password} />
      </WCard>
    </SellerPage>
  );
}

const st = StyleSheet.create({
  title: { fontFamily: F.bold, fontSize: 16, color: W.ink },
  sub: { fontFamily: F.regular, fontSize: 13, color: W.muted, marginTop: 3, marginBottom: 14 },
  input: { flex: 1, fontFamily: F.regular, fontSize: 15, color: W.ink, paddingVertical: 10 },
});
