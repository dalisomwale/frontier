// Admin 15–16 Transport pricing: the vehicle types (switch one on or off)
// and a price check for a distance. Rates and bands are edited in the web
// admin.
import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { api } from "@/lib/api";
import { kwacha } from "@/lib/format";
import Shell, { openWebAdmin } from "@/features/admin/Shell";
import Table from "@/features/admin/Table";
import { Button, Card, Chips, ErrorNote, Field, H2, Note, Small, Toggle } from "@/ui/kit";
import VehicleIcon from "@/ui/VehicleIcon";
import { C, F, S } from "@/ui/theme";

type Tab = "types" | "check";

export default function AdminPricing() {
  const [tab, setTab] = useState<Tab>("types");
  const [types, setTypes] = useState<any[] | null>(null);
  const [mode, setMode] = useState("");
  const [km, setKm] = useState("");
  const [kg, setKg] = useState("");
  const [check, setCheck] = useState<any>(null);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      const [t, r] = await Promise.all([api<any[]>("admin", "/api/admin/transport/vehicle-types"), api("admin", "/api/admin/transport/rates")]);
      setTypes(t.data || []);
      setMode(r.data?.pricing_mode || "");
    } catch (e: any) {
      setError(e.message);
    }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function setActive(t: any, on: boolean) {
    setError("");
    try {
      const res = await api<any[]>("admin", `/api/admin/transport/vehicle-types/${t.key}`, { method: "PUT", body: { active: on } });
      setTypes(res.data);
      setDone(res.message || "Saved.");
    } catch (e: any) {
      setError(e.errors?.active || e.message);
    }
  }

  async function price() {
    setBusy(true);
    setError("");
    try { setCheck((await api("admin", `/api/admin/transport/price-check?km=${encodeURIComponent(km)}&kg=${encodeURIComponent(kg)}`)).data); } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  }

  return (
    <Shell active="pricing" title="Transport pricing" action={<Button title="Edit rates" small onPress={() => openWebAdmin("/admin/transport-pricing")} />}>
      <Chips<Tab> options={[["types", "Vehicle types"], ["check", "Check a price"]]} value={tab} onChange={setTab} />
      {error ? <ErrorNote message={error} /> : null}
      {done ? <Note tone="good">{done}</Note> : null}
      {mode ? <Small>Priced by {mode === "rates" ? "rates per vehicle type (per km, minute and kg)" : "distance bands"}.</Small> : null}

      {tab === "types" ? (
        <Table rows={types} keyOf={(r) => r.key} empty="No vehicle types."
          columns={[
            { key: "type", label: "Type", flex: 1.6, render: (r) => (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <VehicleIcon art={r.art} width={36} />
                <Text style={{ fontFamily: F.semibold, fontSize: 13.5, color: C.ink }}>{r.label}</Text>
              </View>
            ) },
            { key: "load", label: "Max load", render: (r) => (r.max_kg >= 1000 ? `${Number(r.max_kg) / 1000} t` : `${r.max_kg} kg`) },
            { key: "pct", label: "Price", flex: 0.7, render: (r) => `${Number(r.price_pct)}%` },
            { key: "veh", label: "Vehicles", flex: 0.7, render: (r) => String(r.vehicles) },
            { key: "del", label: "Deliveries", flex: 0.8, render: (r) => String(r.deliveries) },
            { key: "on", label: "Active", flex: 0.7, render: (r) => <Toggle value={r.active} onChange={(v) => setActive(r, v)} label={`${r.label} offered`} /> },
          ]} />
      ) : (
        <Card style={{ maxWidth: 560 }}>
          <H2 style={{ marginBottom: S.md }}>Check a price</H2>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Field placeholder="Distance (km by road)" value={km} onChangeText={(t) => setKm(t.replace(/[^\d.]/g, ""))} keyboardType="decimal-pad" box={{ flex: 1 }} />
            <Field placeholder="Weight in kg (optional)" value={kg} onChangeText={(t) => setKg(t.replace(/[^\d.]/g, ""))} keyboardType="decimal-pad" box={{ flex: 1 }} />
          </View>
          <Button title="Check" onPress={price} loading={busy} disabled={!km} />
          {check ? (
            <View style={{ marginTop: S.md }}>
              <Small style={{ marginBottom: 6 }}>{km} km · about {Math.round(check.minutes)} min{check.minutes_estimated ? " (estimated)" : ""}</Small>
              {(check.types || []).map((t: any) => (
                <View key={t.key} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 10, borderTopWidth: 1, borderTopColor: C.line }}>
                  <Text style={{ flex: 1, fontFamily: F.medium, fontSize: 14, color: C.ink }}>{t.label}</Text>
                  <Text style={{ fontFamily: F.bold, fontSize: 15, color: t.price && !t.too_heavy ? C.ink : C.faint }}>
                    {t.too_heavy ? "Too heavy" : t.price ? kwacha(t.price.fee) : "No price"}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
        </Card>
      )}
    </Shell>
  );
}
