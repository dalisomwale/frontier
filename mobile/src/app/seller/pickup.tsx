// The seller's pickup point: where transport providers collect their goods.
// On phones the map fills the screen and the details sit in a sheet at the
// bottom (Seller 17); the web build keeps a plain form.
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { api, ApiError } from "@/lib/api";
import { useSession } from "@/lib/session";
import { zambia } from "@/shared";
import { Button, ErrorNote, Field, Screen, Small } from "@/ui/kit";
import MapSheet, { HAS_MAP } from "@/ui/MapSheet";
import PointPicker from "@/ui/PointPicker";
import { MyLocationButton, Point } from "@/ui/place";
import Select from "@/ui/Select";
import { C, F, S } from "@/ui/theme";

export default function Pickup() {
  const { accounts, setAccount } = useSession();
  const me = accounts.seller || {};
  const [district, setDistrict] = useState(me.pickup_district || "");
  const [address, setAddress] = useState(me.pickup_address || "");
  const [point, setPoint] = useState<Point | null>(me.pickup_lat ? { lat: Number(me.pickup_lat), lng: Number(me.pickup_lng) } : null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const near = [district, me.province].filter(Boolean).join(", ");

  async function save() {
    setBusy(true);
    setErrors({});
    setMessage("");
    try {
      const { data } = await api("seller", "/api/seller/me/pickup", { method: "PUT", body: { pickup_district: district, pickup_address: address.trim(), pickup_lat: point?.lat ?? "", pickup_lng: point?.lng ?? "" } });
      setAccount("seller", data);
      router.back();
    } catch (e) {
      const err = e as ApiError;
      setErrors(err.errors || {});
      if (!Object.keys(err.errors || {}).length) setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  const districtSelect = (
    <Select placeholder="District" title="District" value={district} error={errors.pickup_district}
      options={zambia.list(me.province || "").map((d) => ({ value: d, label: d }))} onChange={setDistrict} />
  );

  if (!HAS_MAP) {
    return (
      <Screen back="back" title="Pickup point" subtitle={`Where transporters collect from you (${me.province} Province)`} footer={<Button title="Save pickup point" onPress={save} loading={busy} />}>
        {message ? <ErrorNote message={message} /> : null}
        {districtSelect}
        <Field placeholder="Address or directions" value={address} onChangeText={setAddress} error={errors.pickup_address} />
        <PointPicker value={point} onChange={(p) => setPoint(p)} near={near} error={errors.pickup_point} />
      </Screen>
    );
  }

  const hint = errors.pickup_point || note || (point ? "Drag the pin to your farm gate" : "Tap the map at your farm gate");
  return (
    <MapSheet point={point} onPoint={(p) => { setNote(""); setPoint(p); }} near={near} sheetHeight={320}>
      <Text style={st.kicker}>Pickup point for transport</Text>
      <Text style={st.place} numberOfLines={1}>{[district || "Choose a district", me.province].filter(Boolean).join(", ")}</Text>
      <Small style={[{ marginBottom: S.md }, (errors.pickup_point || note) ? { color: C.redText } : null]}>{hint}</Small>
      {message ? <ErrorNote message={message} /> : null}
      {districtSelect}
      <Field placeholder="Address or directions" value={address} onChangeText={setAddress} error={errors.pickup_address} />
      <View style={{ marginBottom: S.md }}><MyLocationButton onPoint={(p) => { setNote(""); setPoint(p); }} onError={setNote} /></View>
      <Button title="Save pickup point" onPress={save} loading={busy} />
    </MapSheet>
  );
}

const st = StyleSheet.create({
  kicker: { fontFamily: F.semibold, fontSize: 12.5, color: C.muted },
  place: { fontFamily: F.bold, fontSize: 20, color: C.ink, marginTop: 2, marginBottom: 2 },
});
