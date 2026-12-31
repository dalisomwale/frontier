// One pickup point, added or changed: the main one (id "main"), a new store
// branch ("new") or a branch (its id). Where customers and transport
// providers collect the goods. On phones the map fills the screen and the
// details sit in a sheet at the bottom (Seller 17); the web build keeps a
// plain form.
import { useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, Text } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { api, ApiError } from "@/lib/api";
import { loadSellerPoints, noteAdded } from "@/lib/pickups";
import { useSession } from "@/lib/session";
import { zambia } from "@/shared";
import { Button, ErrorNote, Field, Screen, Small } from "@/ui/kit";
import MapSheet, { HAS_MAP } from "@/ui/MapSheet";
import PointPicker from "@/ui/PointPicker";
import { Point } from "@/ui/place";
import Select from "@/ui/Select";
import { C, F, S } from "@/ui/theme";

export default function Pickup() {
  const { id: rawId } = useLocalSearchParams<{ id?: string }>();
  const which = rawId || "main";
  const isMain = which === "main";
  const isNew = which === "new";
  const { accounts, setAccount } = useSession();
  const me = accounts.seller || {};
  const [district, setDistrict] = useState(isMain ? me.pickup_district || "" : "");
  const [address, setAddress] = useState(isMain ? me.pickup_address || "" : "");
  const [point, setPoint] = useState<Point | null>(isMain && me.pickup_lat ? { lat: Number(me.pickup_lat), lng: Number(me.pickup_lng) } : null);
  const [province, setProvince] = useState<string>(isMain ? me.province || "" : "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const near = [district, province || me.province].filter(Boolean).join(", ");

  // The pin moved (tapped, dragged, My location): the street under it fills
  // an empty address, so only the plot number is left to add.
  const typed = useRef(Boolean(isMain && me.pickup_address));
  // A branch being changed: its place.
  useEffect(() => {
    if (isMain || isNew) return;
    loadSellerPoints().then((list) => {
      const b = list.find((x) => String(x.id) === which);
      if (!b) return;
      typed.current = Boolean(b.address);
      setDistrict(b.district || "");
      setAddress(b.address || "");
      setProvince(b.province || "");
      if (b.lat != null && b.lng != null) setPoint({ lat: b.lat, lng: b.lng });
    }).catch((e) => setMessage(e.message));
  }, [isMain, isNew, which]);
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
      const body = { pickup_district: district, pickup_address: address.trim(), pickup_lat: point?.lat ?? "", pickup_lng: point?.lng ?? "" };
      if (isMain) {
        const { data } = await api("seller", "/api/seller/me/pickup", { method: "PUT", body });
        setAccount("seller", data);
      } else if (isNew) {
        const res = await api("seller", "/api/seller/me/pickups", { method: "POST", body });
        if (res.id) noteAdded(Number(res.id));
      } else {
        await api("seller", `/api/seller/me/pickups/${which}`, { method: "PUT", body });
      }
      router.back();
    } catch (e) {
      const err = e as ApiError;
      setErrors(err.errors || {});
      if (!Object.keys(err.errors || {}).length) setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  // The main point is in the seller's province; a branch can be anywhere.
  const districts = useMemo(() => (isMain
    ? zambia.list(me.province || "").map((d: string) => ({ value: d, label: d }))
    : Object.entries(zambia.DISTRICTS as Record<string, string[]>).flatMap(([prov, list]) => list.map((d) => ({ value: d, label: d, hint: `${prov} Province` })))), [isMain, me.province]);
  const pickDistrict = (d: string) => { setDistrict(d); if (!isMain) setProvince(zambia.provinceOf(d) || ""); };
  const districtSelect = (
    <Select label="District" placeholder="Choose" title="District" value={district} error={errors.pickup_district} options={districts} onChange={pickDistrict} />
  );
  const heading = isNew ? "Add Pickup Point" : "Edit Pickup Point";

  if (!HAS_MAP) {
    return (
      <Screen back="back" title={heading} subtitle="Where customers and transport providers collect from you" footer={<Button title="Save Pickup Point" onPress={save} loading={busy} />}>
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
      <Text style={st.kicker}>{heading}</Text>
      <Text style={st.place} numberOfLines={1}>{[district || "Choose a district", province || (isMain ? me.province : "")].filter(Boolean).join(", ")}</Text>
      <Small style={[{ marginBottom: S.md }, (errors.pickup_point || note) ? { color: C.redText } : null]}>{hint}</Small>
      {message ? <ErrorNote message={message} /> : null}
      {districtSelect}
      <Field label="Plot no., street or directions" placeholder="e.g. Plot 1234, Great East Rd" value={address} onChangeText={type} error={errors.pickup_address} />
      <Button title="Save Pickup Point" onPress={save} loading={busy} />
    </MapSheet>
  );
}

const st = StyleSheet.create({
  kicker: { fontFamily: F.semibold, fontSize: 12.5, color: C.muted },
  place: { fontFamily: F.bold, fontSize: 20, color: C.ink, marginTop: 2, marginBottom: 2 },
});
