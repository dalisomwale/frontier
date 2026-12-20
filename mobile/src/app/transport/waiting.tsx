// Transport 02 Waiting for approval: shown after registering. Frontier checks
// the documents and vehicle before requests start.
import { View } from "react-native";
import { router } from "expo-router";
import { FileText, Plus } from "lucide-react-native";
import { useSession } from "@/lib/session";
import { Button, H1, HeroIcon, LinkText, Screen, Small } from "@/ui/kit";
import { C, S } from "@/ui/theme";

export default function TransportWaiting() {
  const { accounts, signOut } = useSession();
  // A company signs up without drivers: it adds them while it waits.
  const company = accounts.transport?.kind === "company";
  return (
    <Screen footer={
      <>
        {company ? <Button title="Add your drivers" icon={<Plus size={18} color="#fff" />} onPress={() => router.push("/transport/fleet")} style={{ marginBottom: S.sm }} /> : null}
        <Button title={company ? "Upload company papers" : "Upload documents"} variant="outline" onPress={() => router.push("/transport/documents")} />
        <View style={{ alignItems: "center", paddingVertical: 6, gap: 4 }}>
          <LinkText title="Go to my account" tone="muted" onPress={() => router.replace("/transport")} />
          <LinkText title="Sign out" tone="orange" onPress={async () => { await signOut("transport"); router.replace("/"); }} />
        </View>
      </>
    }>
      <View style={{ alignItems: "center", paddingTop: 96 }}>
        <HeroIcon tone="gold"><FileText size={34} color={C.ink} /></HeroIcon>
        <View style={{ marginTop: S.xl }}><H1 center style={{ fontSize: 30, lineHeight: 36 }}>Almost there</H1></View>
        <Small style={{ marginTop: 4, fontSize: 14, color: C.text, textAlign: "center" }}>{company ? "We’re checking your company. This usually takes a day. Meanwhile, add your drivers and their vehicles." : "We’re checking your documents and vehicle. This usually takes a day."}</Small>
      </View>
    </Screen>
  );
}
