// Seller 02 Waiting for approval: shown after registering. Frontier checks
// every seller; listings added meanwhile go live once the account is approved.
import { View } from "react-native";
import { router } from "expo-router";
import { Lock } from "lucide-react-native";
import { useSession } from "@/lib/session";
import { Button, H1, HeroIcon, LinkText, Screen, Small } from "@/ui/kit";
import { C, S } from "@/ui/theme";

export default function SellerWaiting() {
  const { signOut } = useSession();
  return (
    <Screen footer={
      <>
        <Button title="Contact Frontier" variant="outline" onPress={() => router.push("/contact")} />
        <View style={{ alignItems: "center", paddingVertical: 6, gap: 4 }}>
          <LinkText title="Add listings while you wait" tone="muted" onPress={() => router.replace("/seller")} />
          <LinkText title="Sign out" tone="orange" onPress={async () => { await signOut("seller"); router.replace("/"); }} />
        </View>
      </>
    }>
      <View style={{ alignItems: "center", paddingTop: 96 }}>
        <HeroIcon tone="gold"><Lock size={34} color={C.ink} /></HeroIcon>
        <View style={{ marginTop: S.xl }}><H1 center style={{ fontSize: 30, lineHeight: 36 }}>We’re reviewing you</H1></View>
        <Small style={{ marginTop: 4, fontSize: 14, color: C.text, textAlign: "center" }}>Frontier checks every seller. We’ll text you once you’re approved.</Small>
      </View>
    </Screen>
  );
}
