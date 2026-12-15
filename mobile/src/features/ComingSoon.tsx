// Holding screen for the parts still being built in the app (transport,
// admin): the website does all of it meanwhile.
import { View } from "react-native";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { API_URL, Role } from "@/lib/api";
import { useSession } from "@/lib/session";
import { SwitchAccounts } from "./common";
import { Button, LinkText, Screen, Small } from "@/ui/kit";
import { S } from "@/ui/theme";

export default function ComingSoon({ role, title, webPath }: { role: Role; title: string; webPath: string }) {
  const { signOut } = useSession();
  return (
    <Screen title={title} subtitle="This part of the app is coming in the next update. Everything works on the website meanwhile, with the same account.">
      <View style={{ gap: S.sm, marginTop: S.lg }}>
        <Button title="Open the website" onPress={() => WebBrowser.openBrowserAsync(`${API_URL}${webPath}`).catch(() => null)} />
        <Button title="Go to the shop" variant="outline" onPress={() => router.replace("/shop")} />
      </View>
      <SwitchAccounts current={role} />
      <View style={{ marginTop: S.xl, alignItems: "flex-start" }}>
        <LinkText title="Sign out" tone="orange" onPress={async () => { await signOut(role); router.replace("/shop"); }} />
      </View>
      <Small style={{ marginTop: S.xl }}>Frontier Marketplace</Small>
    </Screen>
  );
}
