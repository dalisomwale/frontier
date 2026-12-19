// The design's (+) tab for buyers: sell on Frontier. Opens the seller side
// for someone who already sells, or starts a seller account.
import { router } from "expo-router";
import { View } from "react-native";
import { Store, Truck } from "lucide-react-native";
import { useSession } from "@/lib/session";
import { Button, H1, Row, Screen, Small } from "@/ui/kit";
import { C, S } from "@/ui/theme";

export default function Sell() {
  const { accounts, setActive } = useSession();
  return (
    <Screen tabs>
      <H1 style={{ marginTop: S.xl }}>Sell on Frontier</H1>
      <Small style={{ marginTop: 6, fontSize: 14 }}>List your animals and farm supplies. Frontier handles the customers, payment and transport; you hand over and get paid.</Small>
      <View style={{ marginTop: S.xl, gap: S.sm }}>
        {accounts.seller ? (
          <Button title="Open my seller account" onPress={() => { setActive("seller"); router.replace("/seller"); }} />
        ) : (
          <>
            <Button title="Start selling" onPress={() => router.push({ pathname: "/auth/create-account", params: { as: "seller" } })} />
            <Button title="I already sell on Frontier" variant="outline" onPress={() => router.push("/auth/sign-in")} />
          </>
        )}
      </View>
      <View style={{ marginTop: S.xxl }}>
        <Row icon={<Truck size={18} color={C.green} />} title="Drive for Frontier" subtitle="Register as a transport provider" chevron last
          onPress={() => (accounts.transport ? (setActive("transport"), router.replace("/transport")) : router.push({ pathname: "/auth/create-account", params: { as: "transport" } }))} />
      </View>
      <View style={{ marginTop: S.md }}>
        <Row icon={<Store size={18} color={C.green} />} title="How selling works" chevron last onPress={() => router.push("/shop/help")} />
      </View>
    </Screen>
  );
}
