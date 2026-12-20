// Transport 01 Requests: new delivery requests (what you earn, from, to,
// what, how far) with big Accept / Decline buttons; a big Go online button;
// recent requests. Few words: icons and numbers carry it.
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Image } from "expo-image";
import { Check, Clock, MapPin, Package, Power, Route, Truck, X } from "lucide-react-native";
import { api, ApiError } from "@/lib/api";
import { kwacha, timeAgo } from "@/lib/format";
import { useSession } from "@/lib/session";
import { useProvider } from "@/lib/transport";
import { Button, Card, Chip, Empty, ErrorNote, Grad, H1, H2, Label, Loading, Note, Row, Screen, Small } from "@/ui/kit";
import Select from "@/ui/Select";
import VehicleIcon from "@/ui/VehicleIcon";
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
      </View>
      <H1 style={{ marginTop: S.lg, marginBottom: S.lg }}>Requests</H1>
      {error ? <ErrorNote message={error} /> : null}
      {me.status === "pending" ? <Note tone="warn">Frontier is checking your registration. Requests start once you’re approved.</Note> : null}
      {me.status === "rejected" || me.status === "suspended" ? <Note tone="bad">{me.admin_note || "Your account can't take requests right now. Contact Frontier."}</Note> : null}

      {/* Online: one big button, not a small switch */}
      {!driver && approved ? (
        me.is_available ? (
          <View style={st.onCard}>
            <View style={st.pulse}><View style={st.pulseDot} /></View>
            <View style={{ flex: 1 }}>
              <Text style={st.onTitle}>You’re online</Text>
              <Small>New requests come here</Small>
            </View>
            <Pressable onPress={() => setOnline(false)} style={st.offBtn} accessibilityRole="button" accessibilityLabel="Go offline">
              <Power size={16} color={C.muted} /><Text style={st.offText}>Stop</Text>
            </Pressable>
          </View>
        ) : (
          <Pressable onPress={() => setOnline(true)} accessibilityRole="button" accessibilityLabel="Go online to get requests" style={({ pressed }) => [pressed && { opacity: 0.88 }]}>
            <Grad name="button" diagonal style={st.goCard}>
              <View style={st.goIcon}><Power size={26} color={C.green} /></View>
              <View style={{ flex: 1 }}>
                <Text style={st.goTitle}>Go online</Text>
                <Text style={st.goSub}>Tap to get delivery requests</Text>
              </View>
            </Grad>
          </Pressable>
        )
      ) : null}

      {!items ? <Loading /> : !items.length ? (
        approved ? <Empty art="truck" title="No new requests" text="New delivery requests near you appear here." /> : null
      ) : items.map((r) => (
        <Card key={r.id} style={{ marginBottom: S.md }}>
          {/* What you earn, big, first */}
          <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", marginBottom: S.md }}>
            <View>
              <Small>You earn</Small>
              <Text style={st.earnBig}>{kwacha(r.provider_earning)}</Text>
            </View>
            {r.offered_at ? <Chip icon={<Clock size={14} color={C.muted} />} text={timeAgo(r.offered_at)} /> : null}
          </View>
          <View style={st.leg}><View style={st.fromDot} /><Text style={st.place} numberOfLines={1}>{r.from_area || r.from}</Text></View>
          <View style={st.stem} />
          <View style={st.leg}><View style={st.toDot} /><Text style={st.place} numberOfLines={1}>{r.to_area || r.to}</Text></View>
          <View style={st.chips}>
            {r.cargo_summary ? <Chip icon={<Package size={14} color={C.green} />} text={r.cargo_summary} /> : null}
            {r.distance_km ? <Chip icon={<Route size={14} color={C.green} />} text={`${Math.round(r.distance_km)} km trip`} /> : null}
            {r.pickup_km != null ? <Chip icon={<MapPin size={14} color={C.green} />} text={`${Math.round(r.pickup_km)} km away`} /> : null}
            {r.vehicle_size_label ? <Chip icon={<Truck size={14} color={C.green} />} text={r.vehicle_size_label} /> : null}
          </View>
          {choosing === r.id ? (
            <View style={{ marginTop: S.lg }}>
              <Label style={{ marginBottom: 8 }}>Which vehicle?</Label>
              <View style={{ gap: 8 }}>
                {vehicles.map((v) => {
                  const on = String(v.id) === vehicleId;
                  return (
                    <Pressable key={v.id} onPress={() => setVehicleId(String(v.id))} accessibilityRole="radio" accessibilityState={{ selected: on }}
                      accessibilityLabel={`${v.vehicle_type || v.size_label} ${v.registration}${v.busy_booking ? ", on another delivery" : ""}`}
                      style={[st.vehicle, on && st.vehicleOn]}>
                      <VehicleIcon art={v.size_art || v.size_class} width={42} color={on ? C.greenDark : C.green} />
                      <View style={{ flex: 1 }}>
                        <Text style={st.vehicleName} numberOfLines={1}>{v.registration}</Text>
                        <Small numberOfLines={1}>{v.busy_booking ? "On another delivery" : [v.size_label, v.vehicle_type].filter(Boolean).join(" · ")}</Small>
                      </View>
                      {on ? <View style={st.tick}><Check size={16} color="#fff" strokeWidth={3} /></View> : null}
                    </Pressable>
                  );
                })}
              </View>
              {drivers.length ? (
                <Select placeholder="Driver (optional)" title="Who drives" value={driverId} onChange={setDriverId}
                  options={[{ value: "", label: "Decide later" }, ...drivers.map((d) => ({ value: String(d.id), label: d.name, hint: d.vehicle ? d.vehicle.registration : "No vehicle yet" }))]} />
              ) : null}
            </View>
          ) : null}
          {vehicles.length ? (
            <View style={{ flexDirection: "row", gap: 10, marginTop: S.lg }}>
              <Button title="Decline" variant="outline" icon={<X size={18} color={C.ink} />} style={{ flex: 1 }} onPress={() => decline(r.id)} disabled={busy} />
              <Button title={choosing === r.id ? "Confirm" : "Accept"} icon={<Check size={18} color="#fff" />} style={{ flex: 1.4 }} onPress={() => accept(r.id)} loading={busy && choosing === r.id} disabled={busy} />
            </View>
          ) : (
            <Button title="Add a vehicle first" variant="outline" icon={<Truck size={18} color={C.ink} />} style={{ marginTop: S.lg }} onPress={() => router.push("/transport/fleet")} />
          )}
        </Card>
      ))}

      {history.length ? (
        <View style={{ marginTop: S.lg }}>
          <H2 style={{ marginBottom: 2 }}>Recent</H2>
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
  goCard: { flexDirection: "row", alignItems: "center", gap: 14, borderRadius: R.lg, padding: 18, marginBottom: S.lg },
  goIcon: { width: 52, height: 52, borderRadius: 26, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  goTitle: { fontFamily: F.heavy, fontSize: 22, color: "#fff" },
  goSub: { fontFamily: F.medium, fontSize: 13.5, color: "rgba(255,255,255,0.9)", marginTop: 2 },
  onCard: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: R.lg, padding: 16, marginBottom: S.lg, backgroundColor: C.greenSoft },
  pulse: { width: 34, height: 34, borderRadius: 17, backgroundColor: "rgba(34,197,94,0.22)", alignItems: "center", justifyContent: "center" },
  pulseDot: { width: 14, height: 14, borderRadius: 7, backgroundColor: C.online },
  onTitle: { fontFamily: F.bold, fontSize: 16, color: C.greenDark },
  offBtn: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#fff", borderRadius: R.pill, paddingHorizontal: 14, height: 40 },
  offText: { fontFamily: F.semibold, fontSize: 14, color: C.muted },
  earnBig: { fontFamily: F.heavy, fontSize: 30, color: C.green, letterSpacing: -0.3 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: S.md },
  vehicle: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: R.md, padding: 12, backgroundColor: C.fill, borderWidth: 2, borderColor: "transparent" },
  vehicleOn: { borderColor: C.green, backgroundColor: "#fff" },
  vehicleName: { fontFamily: F.bold, fontSize: 15, color: C.ink },
  tick: { width: 26, height: 26, borderRadius: 13, backgroundColor: C.green, alignItems: "center", justifyContent: "center" },
  leg: { flexDirection: "row", alignItems: "center", gap: 10 },
  fromDot: { width: 13, height: 13, borderRadius: 7, borderWidth: 2.5, borderColor: C.green, backgroundColor: "#fff" },
  toDot: { width: 13, height: 13, borderRadius: 7, backgroundColor: C.green },
  stem: { width: 1.5, height: 16, backgroundColor: C.border, marginLeft: 6, marginVertical: 3 },
  place: { fontFamily: F.bold, fontSize: 15.5, color: C.ink, flex: 1 },
});
