// How far the provider would travel: tap a distance (or type another).
// Frontier confirms a change.
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { api, ApiError } from "@/lib/api";
import { useSession } from "@/lib/session";
import { Button, ErrorNote, Field, Grad, Label, Note, Screen, Stat } from "@/ui/kit";
import { C, F, R, S } from "@/ui/theme";

const PRESETS = ["50", "100", "200", "300", "500"];

export default function Coverage() {
  const { accounts, setAccount } = useSession();
  const me = accounts.transport || {};
  const start = String(me.preferred_coverage_km ?? me.coverage_km ?? "");
  const [km, setKm] = useState(start);
  const [other, setOther] = useState(Boolean(start) && !PRESETS.includes(start));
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
  const tiles = [...PRESETS, "other"];
  return (
    <Screen back="back" title="Coverage" subtitle="How far you’ll drive from your base"
      footer={<Button title="Send to Frontier" onPress={send} loading={busy} disabled={!km} />}>
      {error ? <ErrorNote message={error} /> : null}
      {done ? <Note tone="good">{done}</Note> : null}
      <View style={{ flexDirection: "row" }}>
        <Stat label={me.coverage_active === false ? "Now (switched off by Frontier)" : "Now"} value={me.coverage_km ? `${me.coverage_km} km` : "Not set"} />
      </View>
      {waiting ? <Note>You asked for {me.preferred_coverage_km} km. Waiting for Frontier.</Note> : null}

      <Label style={{ marginTop: S.xl, marginBottom: 10, fontSize: 15 }}>Choose a distance</Label>
      <View style={st.grid}>
        {tiles.map((t) => {
          const on = t === "other" ? other : !other && km === t;
          return (
            <Pressable key={t} onPress={() => (t === "other" ? setOther(true) : (setOther(false), setKm(t)))} accessibilityRole="radio"
              accessibilityState={{ selected: on }} accessibilityLabel={t === "other" ? "Another distance" : `${t} kilometres`} style={st.tile}>
              {on ? <Grad name="gold" diagonal style={StyleSheet.absoluteFill} /> : null}
              <Text style={[st.num, on && { color: C.greenDark }]}>{t === "other" ? "Other" : t}</Text>
              {t === "other" ? null : <Text style={[st.unit, on && { color: C.greenDark }]}>km</Text>}
            </Pressable>
          );
        })}
      </View>
      {other ? <Field label="Distance in km" value={km} onChangeText={(t) => setKm(t.replace(/\D/g, ""))} keyboardType="number-pad" autoFocus box={{ marginTop: S.md }} /> : null}
    </Screen>
  );
}

const st = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  tile: { width: "31%", flexGrow: 1, height: 84, borderRadius: R.lg, backgroundColor: C.fill, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  num: { fontFamily: F.heavy, fontSize: 26, color: C.ink },
  unit: { fontFamily: F.semibold, fontSize: 13, color: C.muted },
});
