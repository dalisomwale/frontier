// Seller 06 Profile: the business, its pickup point, details, password.
import { router } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { Bell, ChartColumn, FileText, Lock, MapPin, User } from "lucide-react-native";
import { useSession } from "@/lib/session";
import { SwitchAccounts } from "@/features/common";
import { H1, Label, LinkText, Row, Screen, Small, Txt } from "@/ui/kit";
import { C, F, R, S } from "@/ui/theme";

export default function SellerProfile() {
  const { accounts, signOut } = useSession();
  const me = accounts.seller || {};
  const area = [me.pickup_district || me.address, me.province].filter(Boolean).join(", ");
  return (
    <Screen tabs>
      <H1 style={{ marginTop: S.xl }}>{me.business_name || me.name}</H1>
      <Small style={{ marginTop: 4 }}>{area}</Small>

      <Label style={{ marginTop: S.xl, marginBottom: 8 }}>Pickup point</Label>
      <Pressable onPress={() => router.push("/seller/pickup")} accessibilityRole="button" accessibilityLabel="Change pickup point" style={st.pickup}>
        <MapPin size={20} color={C.green} />
        <View style={{ flex: 1 }}>
          {me.pickup_lat ? (
            <>
              <Txt style={{ fontFamily: F.bold, fontSize: 14.5 }} numberOfLines={2}>{me.pickup_address}</Txt>
              <Small>{me.pickup_district} · where transporters collect from you</Small>
            </>
          ) : <Txt style={{ fontFamily: F.bold, fontSize: 14.5, color: C.orange }}>Not set: buyers can't book transport yet</Txt>}
        </View>
        <Small style={{ color: C.green, fontFamily: F.bold }}>{me.pickup_lat ? "Change" : "Set"}</Small>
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
  pickup: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: C.fill, borderRadius: R.lg, padding: 16 },
});
