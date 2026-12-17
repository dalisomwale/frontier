// Seller 06 Profile: the business, its pickup point, details, password.
import { router } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { Bell, ChartColumn, FileText, Lock, MapPin, User } from "lucide-react-native";
import { useSession } from "@/lib/session";
import { SwitchAccounts } from "@/features/common";
import { H1, Label, LinkText, Row, Screen, Small, Txt } from "@/ui/kit";
import MapArt from "@/ui/MapArt";
import { C, F, S } from "@/ui/theme";

export default function SellerProfile() {
  const { accounts, signOut } = useSession();
  const me = accounts.seller || {};
  const area = [me.pickup_district || me.address, me.province].filter(Boolean).join(", ");
  return (
    <Screen tabs>
      <H1 style={{ marginTop: S.xl }}>{me.business_name || me.name}</H1>
      <Small style={{ marginTop: 4 }}>{area}</Small>

      <Label style={{ marginTop: S.xl, marginBottom: 10 }}>Pickup point</Label>
      <Pressable onPress={() => router.push("/seller/pickup")} accessibilityRole="button" accessibilityLabel={me.pickup_lat ? `Pickup point: ${me.pickup_address}. Change` : "Set your pickup point"}>
        <MapArt />
        <View style={st.pickup}>
          <MapPin size={16} color={me.pickup_lat ? C.green : C.orange} />
          <Txt style={[st.pickupText, !me.pickup_lat && { color: C.orange }]} numberOfLines={1}>
            {me.pickup_lat ? [me.pickup_address, me.pickup_district].filter(Boolean).join(", ") : "Not set: buyers can't book transport yet"}
          </Txt>
          <Small style={{ color: C.green, fontFamily: F.semibold }}>{me.pickup_lat ? "Change" : "Set"}</Small>
        </View>
      </Pressable>

      <View style={{ marginTop: S.md }}>
        <Row icon={<User size={18} color={C.green} />} title="Your details" chevron onPress={() => router.push("/seller/details")} />
        <Row icon={<Lock size={18} color={C.green} />} title="Change password" chevron onPress={() => router.push("/seller/password")} />
        <Row icon={<Bell size={18} color={C.green} />} title="Notifications" chevron onPress={() => router.push("/seller/notifications")} />
        <Row icon={<ChartColumn size={18} color={C.green} />} title="Your analytics" chevron onPress={() => router.push("/seller/insights")} />
        <Row icon={<FileText size={18} color={C.green} />} title="Help and policies" chevron last onPress={() => router.push("/seller/help")} />
      </View>
      <SwitchAccounts current="seller" />
      <View style={{ marginTop: S.xl, alignItems: "flex-start" }}>
        <LinkText title="Sign out" tone="orange" onPress={async () => { await signOut("seller"); router.replace("/"); }} />
      </View>
    </Screen>
  );
}

const st = StyleSheet.create({
  pickup: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 10 },
  pickupText: { flex: 1, fontFamily: F.medium, fontSize: 14 },
});
