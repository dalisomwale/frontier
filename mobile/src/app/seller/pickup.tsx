// The seller's pickup point: where transport providers collect their goods.
// On phones the map fills the screen and the details sit in a sheet at the
// bottom (Seller 17); the web build keeps a plain form.
import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text } from "react-native";
import { router } from "expo-router";
import { api, ApiError } from "@/lib/api";
import { useSession } from "@/lib/session";
import { zambia } from "@/shared";
import { Button, ErrorNote, Field, Screen, Small } from "@/ui/kit";
import MapSheet, { HAS_MAP } from "@/ui/MapSheet";
import PointPicker from "@/ui/PointPicker";
import { Point } from "@/ui/place";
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

  // The pin moved (tapped, dragged, My location): the street under it fills
  // an empty address, so only the plot number is left to add.
  const typed = useRef(Boolean(me.pickup_address));
  useEffect(() => {
    if (!point || typed.current) return;
    const t = setTimeout(() => {
      api(null, `/api/geocode/reverse?${new URLSearchParams({ lat: String(point.lat), lng: String(point.lng) })}`)
        .then(({ data }) => { if (data?.label && !typed.current) setAddress(data.label); })
        .catch(() => null);
    }, 400);
    return () => clearTimeout(t);
  }, [point]);
  const type = (v: string) => { typed.current = Boolean(v.trim()); setAddress(v); };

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
    <Select label="District" placeholder="Choose" title="District" value={district} error={errors.pickup_district}
      options={zambia.list(me.province || "").map((d) => ({ value: d, label: d }))} onChange={setDistrict} />
  );

  if (!HAS_MAP) {
    return (
      <Screen back="back" title="Pickup point" subtitle={`Where transporters collect from you (${me.province} Province)`} footer={<Button title="Save pickup point" onPress={save} loading={busy} />}>
        {message ? <ErrorNote message={message} /> : null}
        {districtSelect}
        <Field label="Plot no., street or directions" placeholder="e.g. Plot 1234, Great East Rd" value={address} onChangeText={type} error={errors.pickup_address} />
        <PointPicker value={point} onChange={(p) => setPoint(p)} near={near} error={errors.pickup_point} />
      </Screen>
    );
  }

  const hint = errors.pickup_point || note || (point ? "Drag the pin to your exact gate" : "Tap My location, search, or tap the map");
  return (
    <MapSheet point={point} onPoint={(p) => { setNote(""); setPoint(p); }} onPlace={(p, label) => { setNote(""); if (!typed.current) setAddress(label); setPoint(p); }}
      onNote={setNote} near={near} sheetHeight={320}>
      <Text style={st.kicker}>Pickup point for transport</Text>
      <Text style={st.place} numberOfLines={1}>{[district || "Choose a district", me.province].filter(Boolean).join(", ")}</Text>
      <Small style={[{ marginBottom: S.md }, (errors.pickup_point || note) ? { color: C.redText } : null]}>{hint}</Small>
      {message ? <ErrorNote message={message} /> : null}
      {districtSelect}
      <Field label="Plot no., street or directions" placeholder="e.g. Plot 1234, Great East Rd" value={address} onChangeText={type} error={errors.pickup_address} />
      <Button title="Save pickup point" onPress={save} loading={busy} />
    </MapSheet>
  );
}

const st = StyleSheet.create({
  kicker: { fontFamily: F.semibold, fontSize: 12.5, color: C.muted },
  place: { fontFamily: F.bold, fontSize: 20, color: C.ink, marginTop: 2, marginBottom: 2 },
});
