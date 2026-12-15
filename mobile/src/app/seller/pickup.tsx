// The seller's pickup point: where transport providers collect their goods.
import { useState } from "react";
import { router } from "expo-router";
import { api, ApiError } from "@/lib/api";
import { useSession } from "@/lib/session";
import { zambia } from "@/shared";
import { Button, ErrorNote, Field, Screen } from "@/ui/kit";
import PointPicker from "@/ui/PointPicker";
import { Point } from "@/ui/place";
import Select from "@/ui/Select";

export default function Pickup() {
  const { accounts, setAccount } = useSession();
  const me = accounts.seller || {};
  const [district, setDistrict] = useState(me.pickup_district || "");
  const [address, setAddress] = useState(me.pickup_address || "");
  const [point, setPoint] = useState<Point | null>(me.pickup_lat ? { lat: Number(me.pickup_lat), lng: Number(me.pickup_lng) } : null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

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

  return (
    <Screen back="back" title="Pickup point" subtitle={`Where transporters collect from you (${me.province} Province)`} footer={<Button title="Save pickup point" onPress={save} loading={busy} />}>
      {message ? <ErrorNote message={message} /> : null}
      <Select placeholder="District" title="District" value={district} error={errors.pickup_district}
        options={zambia.list(me.province || "").map((d) => ({ value: d, label: d }))} onChange={setDistrict} />
      <Field placeholder="Address or directions" value={address} onChangeText={setAddress} error={errors.pickup_address} />
      <PointPicker value={point} onChange={(p) => setPoint(p)} near={[district, me.province].filter(Boolean).join(", ")} error={errors.pickup_point} />
    </Screen>
  );
}
