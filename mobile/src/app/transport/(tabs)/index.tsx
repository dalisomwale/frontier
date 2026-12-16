// Transport 01 Requests: new delivery requests (from, to, what, how far,
// what you earn) with Decline / Accept; the Online switch; recent requests.
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Image } from "expo-image";
import { Truck } from "lucide-react-native";
import { api, ApiError } from "@/lib/api";
import { kwacha, timeAgo } from "@/lib/format";
import { useSession } from "@/lib/session";
import { useProvider } from "@/lib/transport";
import { Button, Card, Empty, ErrorNote, H1, Label, Loading, Note, Row, Screen, Small } from "@/ui/kit";
import Select from "@/ui/Select";
import { C, F, R, S } from "@/ui/theme";

const OUTCOME: Record<string, string> = { accepted: "Accepted", declined: "Declined", reassigned: "Given to another provider", taken: "Taken by another provider", closed: "No longer needed" };

export default function Requests() {
  const { me, driver, company, approved } = useProvider();
  const { setAccount } = useSession();
  const [items, setItems] = useState<any[] | null>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [drivers, setDrivers] = useState<any[]>([]);
  const [choosing, setChoosing] = useState<number | null>(null);
  const [vehicleId, setVehicleId] = useState("");
  const [driverId, setDriverId] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      const [r, h, v, d] = await Promise.all([
        approved ? api<any[]>("transport", "/api/transport/requests") : Promise.resolve({ data: [] }),
        api<any[]>("transport", "/api/transport/requests/history?period=week").catch(() => ({ data: [] })),
        api<any[]>("transport", "/api/transport/vehicles").catch(() => ({ data: [] })),
        company && !driver ? api<any[]>("transport", "/api/transport/drivers").catch(() => ({ data: [] })) : Promise.resolve({ data: [] }),
      ]);
      setItems(r.data || []);
      setHistory((h.data || []).filter((x: any) => x.outcome !== "open").slice(0, 8));
      setVehicles((v.data || []).filter((x: any) => x.status === "active"));
      setDrivers((d.data || []).filter((x: any) => x.is_active));
    } catch (e: any) {
      setError(e.message);
    }
  }, [approved, company, driver]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function setOnline(on: boolean) {
    try {
      const { data } = await api("transport", "/api/transport/me/availability", { method: "PATCH", body: { available: on } });
      setAccount("transport", { ...me, ...data });
    } catch (e: any) {
      setError(e.message);
    }
  }

  async function accept(id: number) {
    const free = vehicles.filter((v) => !v.busy_booking);
    const own = driver ? vehicles.find((v) => v.id === me.driver?.vehicle_id) || free[0] : null;
    // One vehicle (or a driver's own): accept straight away; otherwise choose.
    const only = driver ? own : free.length === 1 && !drivers.length ? free[0] : null;
    if (!only && choosing !== id) {
      setChoosing(id);
      setVehicleId(free[0] ? String(free[0].id) : "");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api("transport", `/api/transport/bookings/${id}/accept`, { body: { vehicle_id: only ? only.id : Number(vehicleId), driver_id: driverId ? Number(driverId) : undefined } });
      setChoosing(null);
      router.push(`/transport/delivery/${id}`);
    } catch (e) {
      const err = e as ApiError;
      setError(Object.values(err.errors || {})[0] || err.message);
    } finally {
      setBusy(false);
    }
  }

  async function decline(id: number) {
    setBusy(true);
    try {
      await api("transport", `/api/transport/bookings/${id}/decline`, { body: {} });
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen tabs onRefresh={load}>
      <View style={st.top}>
        <Image source={require("../../../../assets/logo-mark.png")} style={{ width: 38, height: 38, borderRadius: 19 }} accessibilityLabel="Frontier" />
        {!driver && approved ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <View style={[st.dot, { backgroundColor: me.is_available ? C.online : C.faint }]} />
            <Text style={[st.online, !me.is_available && { color: C.muted }]}>{me.is_available ? "Online" : "Offline"}</Text>
            <Switch value={Boolean(me.is_available)} onValueChange={setOnline} trackColor={{ true: C.green, false: "#D5DBD0" }} thumbColor="#fff" accessibilityLabel="Take new requests" />
          </View>
        ) : null}
      </View>
      <H1 style={{ marginTop: S.lg, marginBottom: S.lg }}>Requests</H1>
      {error ? <ErrorNote message={error} /> : null}
      {me.status === "pending" ? <Note tone="warn">Frontier is checking your registration. Requests start once you're approved.</Note> : null}
      {me.status === "rejected" || me.status === "suspended" ? <Note tone="bad">{me.admin_note || "Your account can't take requests right now. Contact Frontier."}</Note> : null}
      {approved && !driver && !me.is_available ? <Note>You're offline. Switch on to get new requests.</Note> : null}

      {!items ? <Loading /> : !items.length ? (
        approved ? <Empty title="No new requests" text="New delivery requests near you appear here." /> : null
      ) : items.map((r) => (
        <Card key={r.id} style={{ marginBottom: S.md }}>
          <View style={st.leg}><View style={st.fromDot} /><Text style={st.place} numberOfLines={1}>{r.from_area || r.from}</Text></View>
          <View style={st.stem} />
          <View style={st.leg}><View style={st.toDot} /><Text style={st.place} numberOfLines={1}>{r.to_area || r.to}</Text></View>
          <View style={st.meta}>
            <Small style={{ flex: 1 }}>{[r.cargo_summary, r.distance_km ? `${Math.round(r.distance_km)} km` : null].filter(Boolean).join(" · ")}</Small>
            <Text style={st.earn}>You earn {kwacha(r.provider_earning)}</Text>
          </View>
          {r.pickup_km != null ? <Small>{Math.round(r.pickup_km)} km to the pickup · {r.vehicle_size_label} vehicle · {timeAgo(r.offered_at)}</Small> : null}
          {choosing === r.id ? (
            <View style={{ marginTop: S.md }}>
              <Label style={{ marginBottom: 6 }}>Vehicle</Label>
              <Select placeholder="Choose the vehicle" value={vehicleId} onChange={setVehicleId}
                options={vehicles.map((v) => ({ value: String(v.id), label: `${v.registration} · ${v.size_label}`, hint: v.busy_booking ? "On another delivery" : v.vehicle_type }))} />
              {drivers.length ? (
                <Select placeholder="Driver (optional)" title="Who drives" value={driverId} onChange={setDriverId}
                  options={[{ value: "", label: "Decide later" }, ...drivers.map((d) => ({ value: String(d.id), label: d.name, hint: d.vehicle ? d.vehicle.registration : "No vehicle yet" }))]} />
              ) : null}
            </View>
          ) : null}
          <View style={{ flexDirection: "row", gap: 10, marginTop: S.md }}>
            <Button title="Decline" variant="outline" style={{ flex: 1 }} onPress={() => decline(r.id)} disabled={busy} />
            <Button title="Accept" style={{ flex: 1 }} onPress={() => accept(r.id)} loading={busy && choosing === r.id} disabled={busy || !vehicles.length} />
          </View>
          {!vehicles.length ? <Small style={{ marginTop: 6, color: C.orange }}>Add an active vehicle first (Account › Vehicles and drivers).</Small> : null}
        </Card>
      ))}

      {history.length ? (
        <View style={{ marginTop: S.lg }}>
          {history.map((h, i) => (
            <Row key={`${h.id}-${i}`} icon={<Truck size={18} color={C.green} />} title={`${h.from_area || ""} → ${h.to_area || ""}`}
              subtitle={`${h.cargo_summary || ""} · ${OUTCOME[h.outcome] || h.status_label}`}
              right={<Small>{timeAgo(h.offered_at)}</Small>} last={i === history.length - 1}
              onPress={h.outcome === "accepted" ? () => router.push(`/transport/delivery/${h.id}`) : undefined} />
          ))}
        </View>
      ) : null}
    </Screen>
  );
}

const st = StyleSheet.create({
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: S.md },
  dot: { width: 8, height: 8, borderRadius: 4 },
  online: { fontFamily: F.bold, fontSize: 13.5, color: C.green },
  leg: { flexDirection: "row", alignItems: "center", gap: 10 },
  fromDot: { width: 13, height: 13, borderRadius: 7, borderWidth: 2.5, borderColor: C.green, backgroundColor: "#fff" },
  toDot: { width: 13, height: 13, borderRadius: 7, backgroundColor: C.green },
  stem: { width: 1.5, height: 16, backgroundColor: "#C9D3C4", marginLeft: 6, marginVertical: 3 },
  place: { fontFamily: F.bold, fontSize: 15.5, color: C.ink, flex: 1 },
  meta: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: S.md },
  earn: { fontFamily: F.bold, fontSize: 14, color: C.green },
});
