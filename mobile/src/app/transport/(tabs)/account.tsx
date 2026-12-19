// Transport 06 Account: the business, fleet, documents, operating location,
// coverage, contact details, password. A driver sees their own part.
import { useCallback, useState } from "react";
import { router, useFocusEffect } from "expo-router";
import { FileText, Lock, MapPin, Radius, Truck } from "lucide-react-native";
import { api } from "@/lib/api";
import { useProvider } from "@/lib/transport";
import { ProfileCard, SignOutButton, SwitchAccounts } from "@/features/common";
import { Badge, Row, Screen } from "@/ui/kit";
import { C } from "@/ui/theme";

const STATUS: Record<string, string> = { approved: "Approved transporter", pending: "Waiting for Frontier's approval", rejected: "Not approved", suspended: "Suspended" };
const REQUIRED = ["nrc", "drivers_licence"];

export default function TransportAccount() {
  const { me, driver } = useProvider();
  const [docs, setDocs] = useState<any[] | null>(null);

  useFocusEffect(useCallback(() => {
    if (!driver) api<any[]>("transport", "/api/transport/me/documents").then(({ data }) => setDocs(data)).catch(() => null);
  }, [driver]));

  const own = (docs || []).filter((d) => !d.driver_name);
  const have = REQUIRED.filter((t) => own.some((d) => d.doc_type === t)).length;

  if (driver) return (
    <Screen tabs title="Profile">
      <ProfileCard name={me.driver?.name || "Driver"} caption={`Driver for ${me.name}`} phone={me.driver?.phone} />
      <Row icon={<Lock size={18} color={C.green} />} title="Change password" chevron onPress={() => router.push("/transport/password")} />
      <Row icon={<FileText size={18} color={C.green} />} title="Help and policies" chevron last onPress={() => router.push("/transport/help")} />
      <SignOutButton role="transport" then="/" />
    </Screen>
  );

  return (
    <Screen tabs title="Profile">
      <ProfileCard name={me.name || "Your business"} caption={`${STATUS[me.status] || me.status || ""}${me.is_active ? "" : " · switched off by Frontier"}`}
        phone={me.phone} email={me.email} location={[me.district, me.province].filter(Boolean).join(", ")} onEdit={() => router.push("/transport/contact")} />
      <Row icon={<Truck size={18} color={C.green} />} title="Vehicles and drivers" chevron onPress={() => router.push("/transport/fleet")} />
      <Row icon={<FileText size={18} color={C.green} />} title="Documents" subtitle="Licence, registration, ID" chevron onPress={() => router.push("/transport/documents")}
        right={!docs ? undefined : me.kind === "company"
          ? <Badge label={`${docs.length} on file`} tone="info" />
          : <Badge label={`${have} of ${REQUIRED.length}`} tone={have === REQUIRED.length ? "good" : "warn"} />} />
      <Row icon={<MapPin size={18} color={C.green} />} title="Operating location" subtitle={`${me.district || ""}${me.coverage_km ? ` · ${me.coverage_km} km` : ""}`} chevron onPress={() => router.push("/transport/location")} />
      <Row icon={<Radius size={18} color={C.green} />} title="Coverage" subtitle={me.coverage_km ? `${me.coverage_km} km by road${me.coverage_active ? "" : " (switched off by Frontier)"}` : "Not set yet"} chevron onPress={() => router.push("/transport/coverage")} />
      <Row icon={<Lock size={18} color={C.green} />} title="Change password" chevron onPress={() => router.push("/transport/password")} />
      <Row icon={<FileText size={18} color={C.green} />} title="Help and policies" chevron last onPress={() => router.push("/transport/help")} />
      <SwitchAccounts current="transport" />
      <SignOutButton role="transport" then="/" />
    </Screen>
  );
}
