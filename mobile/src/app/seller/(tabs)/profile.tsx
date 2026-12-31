// Seller 06 Profile: the business (with a pencil to edit it), its pickup
// points (opens Pickup Points), password, analytics, help, and sign out
// (after a check).
import { useCallback, useState } from "react";
import { router, useFocusEffect } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { ChartColumn, FileText, Lock, MapPin } from "lucide-react-native";
import { loadSellerPoints, pointLabel, SellerPoint } from "@/lib/pickups";
import { useSession } from "@/lib/session";
import { ProfileCard, SignOutButton, SwitchAccounts } from "@/features/common";
import { Label, Row, Screen, Small, Txt } from "@/ui/kit";
import MapArt from "@/ui/MapArt";
import { C, F, S } from "@/ui/theme";

export default function SellerProfile() {
  const { accounts } = useSession();
  const me = accounts.seller || {};
  const area = [me.pickup_district || me.address, me.province].filter(Boolean).join(", ");
  const [points, setPoints] = useState<SellerPoint[]>([]);
  useFocusEffect(useCallback(() => { loadSellerPoints().then(setPoints).catch(() => null); }, []));
  const main = points.find((p) => p.main);
  const more = points.filter((p) => !p.main).length;
  const mainText = main?.set ? pointLabel(main) : me.pickup_lat ? [me.pickup_address, me.pickup_district].filter(Boolean).join(", ") : "";
  return (
    <Screen tabs title="Profile">
      <ProfileCard name={me.business_name || me.name || "Your business"} caption={me.business_name && me.name !== me.business_name ? me.name : null}
        phone={me.phone} email={me.email} location={area} onEdit={() => router.push("/seller/details")} />

      <Label style={{ marginTop: S.sm, marginBottom: 10 }}>Pickup Points</Label>
      <Pressable onPress={() => router.push("/seller/pickups")} accessibilityRole="button"
        accessibilityLabel={mainText ? `Pickup points: ${mainText}${more ? ` and ${more} more` : ""}. Manage` : "Set your pickup point"}>
        <MapArt />
        <View style={st.pickup}>
          <MapPin size={16} color={mainText ? C.green : C.orange} />
          <Txt style={[st.pickupText, !mainText && { color: C.orange }]} numberOfLines={1}>
            {mainText ? `${mainText}${more ? ` +${more} more` : ""}` : "Not set: customers can't book transport yet"}
          </Txt>
          <Small style={{ color: C.green, fontFamily: F.semibold }}>{mainText ? "Manage" : "Set"}</Small>
        </View>
      </Pressable>

      <View style={{ marginTop: S.md }}>
        <Row icon={<Lock size={18} color={C.green} />} title="Change password" chevron onPress={() => router.push("/seller/password")} />
        <Row icon={<ChartColumn size={18} color={C.green} />} title="Your analytics" chevron onPress={() => router.push("/seller/insights")} />
        <Row icon={<FileText size={18} color={C.green} />} title="Help and policies" chevron last onPress={() => router.push("/seller/help")} />
      </View>
      <SwitchAccounts current="seller" />
      <SignOutButton role="seller" then="/" />
    </Screen>
  );
}

const st = StyleSheet.create({
  pickup: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 10 },
  pickupText: { flex: 1, fontFamily: F.medium, fontSize: 14 },
});
