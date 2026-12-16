// How far the provider would travel. Frontier confirms a change.
import { useState } from "react";
import { api, ApiError } from "@/lib/api";
import { useSession } from "@/lib/session";
import { Button, ErrorNote, Field, Note, Screen, Small } from "@/ui/kit";

export default function Coverage() {
  const { accounts, setAccount } = useSession();
  const me = accounts.transport || {};
  const [km, setKm] = useState(String(me.preferred_coverage_km ?? me.coverage_km ?? ""));
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);

  async function send() {
    setBusy(true);
    setError("");
    setDone("");
    try {
      const res = await api("transport", "/api/transport/me/coverage", { method: "PATCH", body: { preferred_coverage_km: km } });
      setAccount("transport", { ...me, ...res.data });
      setDone(res.message || "Sent to Frontier.");
    } catch (e) {
      const err = e as ApiError;
      setError(err.errors?.preferred_coverage_km || err.message);
    } finally {
      setBusy(false);
    }
  }

  const waiting = me.preferred_coverage_km != null && me.preferred_coverage_km !== me.coverage_km;
  return (
    <Screen back="back" title="Coverage" subtitle="How far you're willing to travel, by road from your operating location."
      footer={<Button title="Send to Frontier" onPress={send} loading={busy} />}>
      {error ? <ErrorNote message={error} /> : null}
      {done ? <Note tone="good">{done}</Note> : null}
      <Small>Now: {me.coverage_km ? `${me.coverage_km} km${me.coverage_active ? "" : " (switched off by Frontier)"}` : "not set yet"}</Small>
      {waiting ? <Note>You asked for {me.preferred_coverage_km} km. Waiting for Frontier to confirm.</Note> : null}
      <Field label="Preferred coverage (km)" value={km} onChangeText={(t) => setKm(t.replace(/\D/g, ""))} keyboardType="number-pad" box={{ marginTop: 12 }} />
    </Screen>
  );
}
