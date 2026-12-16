// The operating location: where requests are matched from and coverage is
// measured. Frontier is told when it changes.
import { useState } from "react";
import { router } from "expo-router";
import { api, ApiError } from "@/lib/api";
import { useSession } from "@/lib/session";
import { PROVINCES, zambia } from "@/shared";
import { Button, ErrorNote, Field, Note, Screen } from "@/ui/kit";
import PointPicker from "@/ui/PointPicker";
import { Point } from "@/ui/place";
import Select from "@/ui/Select";

export default function OperatingLocation() {
  const { accounts, setAccount } = useSession();
  const me = accounts.transport || {};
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

  return (
    <Screen back="back" title="Operating location" subtitle="Where you work from. New requests are matched from here, and your coverage is measured from it."
      footer={<Button title="Save location" onPress={save} loading={busy} />}>
      {message ? <ErrorNote message={message} /> : null}
      {me.base_lat == null ? <Note tone="warn">Your location isn't on the map yet, so you can't get requests.</Note> : null}
      <Select placeholder="Province" title="Province" value={f.province} error={errors.province} options={PROVINCES.map((p) => ({ value: p, label: p }))}
        onChange={(v) => setF((x) => ({ ...x, province: v, district: zambia.match(v, x.district) ? x.district : "" }))} />
      <Select placeholder="District" title="District" value={f.district} disabled={!f.province} error={errors.district}
        options={(f.province ? zambia.list(f.province) : []).map((d) => ({ value: d, label: d }))} onChange={(v) => setF((x) => ({ ...x, district: v }))} />
      <Field placeholder="Physical address" value={f.address} onChangeText={(t) => setF((x) => ({ ...x, address: t }))} error={errors.address} />
      <PointPicker value={point} onChange={(p) => setPoint(p)} near={[f.district, f.province].filter(Boolean).join(", ")} error={errors.base_point} />
    </Screen>
  );
}
