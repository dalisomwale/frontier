// Transport 04 Vehicles and drivers (Fleet).
import { useCallback, useState } from "react";
import { router, useFocusEffect } from "expo-router";
import { Truck, User } from "lucide-react-native";
import { api } from "@/lib/api";
import { useProvider } from "@/lib/transport";
import { Badge, Button, Empty, ErrorNote, H2, Loading, Row, Screen } from "@/ui/kit";
import { C, S } from "@/ui/theme";

export default function Fleet() {
  const { company } = useProvider();
  const [vehicles, setVehicles] = useState<any[] | null>(null);
  const [drivers, setDrivers] = useState<any[]>([]);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setError("");
    try {
      setVehicles((await api<any[]>("transport", "/api/transport/vehicles")).data);
      if (company) setDrivers((await api<any[]>("transport", "/api/transport/drivers")).data);
    } catch (e: any) {
      setError(e.message);
    }
  }, [company]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const canAddVehicle = company || !(vehicles || []).length;
  return (
    <Screen back="back" title="Fleet" onRefresh={load}
      footer={<>
        {canAddVehicle ? <Button title="Add vehicle" variant="outline" onPress={() => router.push("/transport/vehicle/new")} /> : null}
        {company ? <Button title="Add driver" variant="outline" onPress={() => router.push("/transport/driver/new")} /> : null}
      </>}>
      {error ? <ErrorNote message={error} onRetry={load} /> : null}
      <H2 style={{ marginBottom: 2 }}>Vehicles</H2>
      {!vehicles ? <Loading /> : !vehicles.length ? <Empty art="truck" title="No vehicles yet" text="Add your vehicle to get requests." /> : vehicles.map((v, i) => (
        <Row key={v.id} icon={<Truck size={18} color={C.green} />} title={v.vehicle_type} subtitle={`${v.registration} · ${v.size_label}${v.driver_name ? ` · ${v.driver_name}` : ""}`}
          right={<Badge label={v.busy_booking ? "On a delivery" : v.status === "active" ? "Active" : "Off"} tone={v.status === "active" ? "good" : "off"} />}
          last={i === vehicles.length - 1} onPress={() => router.push(`/transport/vehicle/${v.id}`)} />
      ))}
      {company ? (
        <>
          <H2 style={{ marginTop: S.xl, marginBottom: 2 }}>Drivers</H2>
          {!drivers.length ? <Empty art="list" small title="No drivers yet" /> : drivers.map((d, i) => (
            <Row key={d.id} icon={<User size={18} color={C.green} />} title={d.name}
              subtitle={`${d.vehicle ? d.vehicle.registration : "No vehicle yet"}${d.coverage_km ? ` · ${d.coverage_km} km` : ""}`}
              right={!d.is_active ? <Badge label="Off" tone="off" /> : !d.has_code ? <Badge label="No code" tone="warn" /> : d.busy_booking ? <Badge label="On a delivery" tone="good" /> : d.is_available ? <Badge label="Online" tone="good" /> : <Badge label="Offline" tone="off" />}
              chevron last={i === drivers.length - 1} onPress={() => router.push(`/transport/driver/${d.id}`)} />
          ))}
        </>
      ) : null}
    </Screen>
  );
}
