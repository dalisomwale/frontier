// Transport 06 Account: the business, fleet, documents, operating location,
// coverage, contact details, password. A driver sees their own part.
import { useCallback, useState } from "react";
import { View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Bell, FileText, Lock, MapPin, Phone, Radius, Truck } from "lucide-react-native";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useProvider } from "@/lib/transport";
import { SwitchAccounts } from "@/features/common";
import { Badge, H1, LinkText, Row, Screen, Small } from "@/ui/kit";
import { C, S } from "@/ui/theme";

const STATUS: Record<string, string> = { approved: "Approved transporter", pending: "Waiting for Frontier's approval", rejected: "Not approved", suspended: "Suspended" };
const REQUIRED = ["nrc", "drivers_licence"];

export default function TransportAccount() {
  const { me, driver } = useProvider();
  const { signOut } = useSession();
  const [docs, setDocs] = useState<any[] | null>(null);

  useFocusEffect(useCallback(() => {
    if (!driver) api<any[]>("transport", "/api/transport/me/documents").then(({ data }) => setDocs(data)).catch(() => null);
  }, [driver]));

  const own = (docs || []).filter((d) => !d.driver_name);
  const have = REQUIRED.filter((t) => own.some((d) => d.doc_type === t)).length;

  if (driver) return (
    <Screen tabs>
      <H1 style={{ marginTop: S.xl }}>{me.driver?.name}</H1>
      <Small style={{ marginTop: 4, marginBottom: S.lg }}>Driver for {me.name}</Small>
      <Row icon={<Lock size={18} color={C.green} />} title="Change password" chevron onPress={() => router.push("/transport/password")} />
      <Row icon={<Bell size={18} color={C.green} />} title="Notifications" chevron onPress={() => router.push("/transport/notifications")} />
      <Row icon={<FileText size={18} color={C.green} />} title="Help and policies" chevron last onPress={() => router.push("/transport/help")} />
      <View style={{ marginTop: S.xl, alignItems: "flex-start" }}>
        <LinkText title="Sign out" tone="orange" onPress={async () => { await signOut("transport"); router.replace("/"); }} />
      </View>
    </Screen>
  );

  return (
    <Screen tabs>
      <H1 style={{ marginTop: S.xl }}>{me.name}</H1>
      <Small style={{ marginTop: 4, marginBottom: S.lg }}>{STATUS[me.status] || me.status}{me.is_active ? "" : " · switched off by Frontier"}</Small>
      <Row icon={<Truck size={18} color={C.green} />} title="Vehicles and drivers" chevron onPress={() => router.push("/transport/fleet")} />
      <Row icon={<FileText size={18} color={C.green} />} title="Documents" subtitle="Licence, registration, ID" chevron onPress={() => router.push("/transport/documents")}
        right={!docs ? undefined : me.kind === "company"
          ? <Badge label={`${docs.length} on file`} tone="info" />
          : <Badge label={`${have} of ${REQUIRED.length}`} tone={have === REQUIRED.length ? "good" : "warn"} />} />
      <Row icon={<MapPin size={18} color={C.green} />} title="Operating location" subtitle={`${me.district || ""}${me.coverage_km ? ` · ${me.coverage_km} km` : ""}`} chevron onPress={() => router.push("/transport/location")} />
      <Row icon={<Radius size={18} color={C.green} />} title="Coverage" subtitle={me.coverage_km ? `${me.coverage_km} km by road${me.coverage_active ? "" : " (switched off by Frontier)"}` : "Not set yet"} chevron onPress={() => router.push("/transport/coverage")} />
      <Row icon={<Phone size={18} color={C.green} />} title="Contact details" chevron onPress={() => router.push("/transport/contact")} />
      <Row icon={<Lock size={18} color={C.green} />} title="Change password" chevron onPress={() => router.push("/transport/password")} />
      <Row icon={<Bell size={18} color={C.green} />} title="Notifications" chevron onPress={() => router.push("/transport/notifications")} />
      <Row icon={<FileText size={18} color={C.green} />} title="Help and policies" chevron last onPress={() => router.push("/transport/help")} />
      <SwitchAccounts current="transport" />
      <View style={{ marginTop: S.xl, alignItems: "flex-start" }}>
        <LinkText title="Sign out" tone="orange" onPress={async () => { await signOut("transport"); router.replace("/"); }} />
      </View>
    </Screen>
  );
}
