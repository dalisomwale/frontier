// How far the provider drives from their base: tap a distance (or type
// another). Saved straight away; Frontier can still switch coverage off.
import { useState } from "react";
import { View } from "react-native";
import { api, ApiError } from "@/lib/api";
import { useSession } from "@/lib/session";
import DistanceTiles from "@/ui/DistanceTiles";
import { Button, ErrorNote, Label, Note, Screen, Stat } from "@/ui/kit";
import { S } from "@/ui/theme";

export default function Coverage() {
  const { accounts, setAccount } = useSession();
  const me = accounts.transport || {};
  const [km, setKm] = useState(String(me.coverage_km ?? me.preferred_coverage_km ?? ""));
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setError("");
    setDone("");
    try {
      const res = await api("transport", "/api/transport/me/coverage", { method: "PATCH", body: { preferred_coverage_km: km } });
      setAccount("transport", { ...me, ...res.data });
      setDone(res.message || "Saved.");
    } catch (e) {
      const err = e as ApiError;
      setError(err.errors?.preferred_coverage_km || err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen back="back" title="Coverage" subtitle="How far you’ll drive from your base"
      footer={<Button title="Save" onPress={save} loading={busy} disabled={!km} />}>
      {error ? <ErrorNote message={error} /> : null}
      {done ? <Note tone="good">{done}</Note> : null}
      <View style={{ flexDirection: "row" }}>
        <Stat label={me.coverage_active === false ? "Now (switched off by Frontier)" : "Now"} value={me.coverage_km ? `${me.coverage_km} km` : "Not set"} />
      </View>
      <Label style={{ marginTop: S.xl, marginBottom: 10, fontSize: 15 }}>Choose a distance</Label>
      <DistanceTiles value={km} onChange={setKm} />
    </Screen>
  );
}
