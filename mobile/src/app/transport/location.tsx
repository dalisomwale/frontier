// The operating location: where requests are matched from and coverage is
// measured. Frontier is told when it changes.
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { api, ApiError } from "@/lib/api";
import { useSession } from "@/lib/session";
import { PROVINCES, zambia } from "@/shared";
import { Button, ErrorNote, Field, Note, Screen, Small } from "@/ui/kit";
import MapSheet, { HAS_MAP } from "@/ui/MapSheet";
import PointPicker from "@/ui/PointPicker";
import { MyLocationButton, Point } from "@/ui/place";
import Select from "@/ui/Select";
import { C, F, S } from "@/ui/theme";

export default function OperatingLocation() {
  const { accounts, setAccount } = useSession();
  const me = accounts.transport || {};
  const [note, setNote] = useState("");
  const [f, setF] = useState({ province: me.province || "", district: me.district || "", address: me.address || "" });
  const [point, setPoint] = useState<Point | null>(me.base_lat != null ? { lat: Number(me.base_lat), lng: Number(me.base_lng) } : null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setErrors({});
    setMessage("");
    try {
      const { data } = await api("transport", "/api/transport/me/location", { method: "PUT", body: { ...f, address: f.address.trim(), base_lat: point?.lat ?? "", base_lng: point?.lng ?? "" } });
      setAccount("transport", { ...me, ...data });
      router.back();
    } catch (e) {
      const err = e as ApiError;
      setErrors(err.errors || {});
      if (!Object.keys(err.errors || {}).length) setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  const near = [f.district, f.province].filter(Boolean).join(", ");
  const fields = (
    <>
      <Select placeholder="Province" title="Province" value={f.province} error={errors.province} options={PROVINCES.map((p) => ({ value: p, label: p }))}
        onChange={(v) => setF((x) => ({ ...x, province: v, district: zambia.match(v, x.district) ? x.district : "" }))} />
      <Select placeholder="District" title="District" value={f.district} disabled={!f.province} error={errors.district}
        options={(f.province ? zambia.list(f.province) : []).map((d) => ({ value: d, label: d }))} onChange={(v) => setF((x) => ({ ...x, district: v }))} />
      <Field placeholder="Physical address" value={f.address} onChangeText={(t) => setF((x) => ({ ...x, address: t }))} error={errors.address} />
    </>
  );

  if (!HAS_MAP) {
    return (
      <Screen back="back" title="Operating location" subtitle="Where you work from. New requests are matched from here, and your coverage is measured from it."
        footer={<Button title="Save location" onPress={save} loading={busy} />}>
        {message ? <ErrorNote message={message} /> : null}
        {me.base_lat == null ? <Note tone="warn">Your location isn’t on the map yet, so you can’t get requests.</Note> : null}
        {fields}
        <PointPicker value={point} onChange={(p) => setPoint(p)} near={near} error={errors.base_point} />
      </Screen>
    );
  }

  // Transport 20 Operating location: the map with the coverage circle, the
  // details in a sheet at the bottom.
  const km = Number(me.coverage_km) || 0;
  const problem = errors.base_point || note;
  return (
    <MapSheet point={point} onPoint={(p) => { setNote(""); setPoint(p); }} near={near} radiusKm={km || undefined} sheetHeight={360}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Text style={st.kicker}>Base</Text>
          <Text style={st.place} numberOfLines={1}>{f.district || f.province || "Choose where you work from"}</Text>
        </View>
        <Pressable onPress={() => router.push("/transport/coverage")} accessibilityRole="button" accessibilityLabel={`Coverage ${km} km. Change`}>
          <Text style={st.km}>{km ? `${km} km` : "Coverage"}</Text>
        </Pressable>
      </View>
      <Small style={[{ marginBottom: S.md }, problem ? { color: C.redText } : null]}>{problem || "Drag the pin to where you work from"}</Small>
      {message ? <ErrorNote message={message} /> : null}
      {fields}
      <View style={{ marginBottom: S.md }}><MyLocationButton onPoint={(p) => { setNote(""); setPoint(p); }} onError={setNote} /></View>
      <Button title="Save" onPress={save} loading={busy} />
    </MapSheet>
  );
}

const st = StyleSheet.create({
  kicker: { fontFamily: F.semibold, fontSize: 12.5, color: C.muted },
  place: { fontFamily: F.bold, fontSize: 20, color: C.ink, marginTop: 2, marginBottom: 2 },
  km: { fontFamily: F.bold, fontSize: 22, color: C.ink },
});
