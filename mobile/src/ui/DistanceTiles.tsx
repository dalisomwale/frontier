// Tap a distance (50 to 500 km) or "Other" to type one: how far a
// transporter (or one of a company's drivers) drives from the base.
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Field, Grad } from "./kit";
import { C, F, R, S } from "./theme";

const PRESETS = ["50", "100", "200", "300", "500"];

// value: km as text ("" = none chosen). none: an extra first tile meaning
// "no distance of its own" (a driver using the company's coverage), with a
// small line under it (noneHint).
export default function DistanceTiles({ value, onChange, none, noneHint, error }: { value: string; onChange: (km: string) => void; none?: string; noneHint?: string; error?: string }) {
  const [other, setOther] = useState(Boolean(value) && !PRESETS.includes(value));
  const tiles = [...(none ? ["none"] : []), ...PRESETS, "other"];
  return (
    <View>
      <View style={st.grid}>
        {tiles.map((t) => {
          const on = t === "other" ? other : t === "none" ? !other && !value : !other && value === t;
          const pick = () => {
            if (t === "other") { setOther(true); return; }
            setOther(false);
            onChange(t === "none" ? "" : t);
          };
          return (
            <Pressable key={t} onPress={pick} accessibilityRole="radio" accessibilityState={{ selected: on }}
              accessibilityLabel={t === "other" ? "Another distance" : t === "none" ? none : `${t} kilometres`} style={st.tile}>
              {on ? <Grad name="gold" diagonal style={StyleSheet.absoluteFill} /> : null}
              {t === "none" ? (
                <>
                  <Text style={[st.word, on && { color: C.greenDark }]} numberOfLines={2}>{none}</Text>
                  {noneHint ? <Text style={[st.unit, on && { color: C.greenDark }]}>{noneHint}</Text> : null}
                </>
              ) : (
                <>
                  <Text style={[st.num, on && { color: C.greenDark }]}>{t === "other" ? "Other" : t}</Text>
                  {t === "other" ? null : <Text style={[st.unit, on && { color: C.greenDark }]}>km</Text>}
                </>
              )}
            </Pressable>
          );
        })}
      </View>
      {other ? <Field label="Distance in km" value={value} onChangeText={(t) => onChange(t.replace(/\D/g, ""))} keyboardType="number-pad" autoFocus error={error} box={{ marginTop: S.md }} /> : null}
      {!other && error ? <Text style={st.error}>{error}</Text> : null}
    </View>
  );
}

const st = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  tile: { width: "31%", flexGrow: 1, height: 84, borderRadius: R.lg, backgroundColor: C.fill, alignItems: "center", justifyContent: "center", overflow: "hidden", paddingHorizontal: 6 },
  num: { fontFamily: F.heavy, fontSize: 26, color: C.ink },
  unit: { fontFamily: F.semibold, fontSize: 13, color: C.muted },
  word: { fontFamily: F.bold, fontSize: 14, color: C.ink, textAlign: "center" },
  error: { fontFamily: F.medium, fontSize: 13, color: C.redText, marginTop: 6 },
});
