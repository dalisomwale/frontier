// 27 Confirm your email: after creating an account (and from Account while
// the email isn't confirmed). The link in the email confirms it; this
// screen can send it again.
import { useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { Mail } from "lucide-react-native";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import { Button, H1, HeroIcon, LinkText, Note, Screen, Small } from "@/ui/kit";
import { C, S } from "@/ui/theme";

export default function ConfirmEmail() {
  const { accounts } = useSession();
  const me = accounts.buyer;
  const [note, setNote] = useState<{ text: string; tone: "good" | "bad" } | null>(null);
  const [busy, setBusy] = useState(false);

  async function resend() {
    setBusy(true);
    try {
      const res = await api("buyer", "/api/buyer/auth/resend", { method: "POST", body: {} });
      setNote({ text: res.message || "Sent.", tone: "good" });
    } catch (e: any) {
      setNote({ text: e.message, tone: "bad" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen footer={
      <>
        <Button title="Go to my account" onPress={() => router.replace("/shop/account")} />
        <View style={{ alignItems: "center", paddingVertical: 6 }}>
          <LinkText title={busy ? "Sending…" : "Send the link again"} onPress={busy ? undefined : resend} />
        </View>
      </>
    }>
      <View style={{ alignItems: "center", paddingTop: 96 }}>
        <HeroIcon tone="gold"><Mail size={34} color={C.ink} /></HeroIcon>
        <View style={{ marginTop: S.xl }}><H1 center style={{ fontSize: 30, lineHeight: 36 }}>Confirm your email</H1></View>
        <Small style={{ marginTop: 4, fontSize: 14, color: C.text, textAlign: "center" }}>We sent a link to {me?.email || "your email"}</Small>
      </View>
      {note ? <View style={{ marginTop: S.xl }}><Note tone={note.tone}>{note.text}</Note></View> : null}
    </Screen>
  );
}
