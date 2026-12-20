// A company's driver: the vehicle their company gave them and how far they
// drive. Both are set by the company.
import { useCallback } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { Radius, Truck } from "lucide-react-native";
import { useSession } from "@/lib/session";
import { useProvider } from "@/lib/transport";
import { Badge, Card, Empty, H1, Row, Screen, Small } from "@/ui/kit";
import VehicleIcon from "@/ui/VehicleIcon";
import { C, F, S } from "@/ui/theme";

export default function DriverVehicle() {
  const { me } = useProvider();
  const { refresh } = useSession();
  useFocusEffect(useCallback(() => { refresh("transport").catch(() => null); }, [refresh]));
  const v = me.driver?.vehicle;
  const km = me.driver?.coverage_km ?? me.coverage_km;

  return (
    <Screen tabs onRefresh={() => refresh("transport")}>
      <H1 style={{ marginTop: S.lg, marginBottom: S.lg }}>My vehicle</H1>
      {!v ? (
        <Empty art="truck" title="No vehicle yet" text={`Ask ${me.name || "your company"} to give you a vehicle.`} />
      ) : (
        <>
          <Card style={{ alignItems: "center", paddingVertical: S.xl }}>
            <VehicleIcon art={v.art || v.size_class} width={120} color={C.green} />
            <Text style={st.reg}>{v.registration}</Text>
            <Small style={{ fontSize: 14 }}>{[v.vehicle_type, v.size_label].filter(Boolean).join(" · ")}</Small>
            <View style={{ marginTop: S.md }}><Badge label={v.active ? "Active" : "Switched off by your company"} tone={v.active ? "good" : "off"} /></View>
          </Card>
          <View style={{ marginTop: S.lg }}>
            <Row icon={<Radius size={18} color={C.green} />} title="How far I drive" subtitle={km ? `${km} km from ${me.district || "the base"}` : "Not set"} />
            <Row icon={<Truck size={18} color={C.green} />} title="Company" subtitle={me.name} last />
          </View>
        </>
      )}
    </Screen>
  );
}

const st = StyleSheet.create({
  reg: { fontFamily: F.heavy, fontSize: 28, color: C.ink, marginTop: S.md, letterSpacing: 1 },
});
