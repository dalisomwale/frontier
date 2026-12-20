// Vehicle sizes as cards with their drawing; the chosen one is gold
// (Transport 17 Vehicle size).
import { Pressable, StyleSheet, Text, View } from "react-native";
import { ChevronRight } from "lucide-react-native";
import { Grad } from "./Gradient";
import VehicleIcon from "./VehicleIcon";
import { C, F, R } from "./theme";

export type SizeOption = { key: string; label: string; art?: string; range?: string };

// grid: two to a row, the drawing above the name.
export default function SizeCards({ options, value, onChange, grid = false }: { options: SizeOption[]; value: string; onChange: (k: string) => void; grid?: boolean }) {
  if (grid) {
    return (
      <View style={st.grid}>
        {options.map((o) => {
          const on = value === o.key;
          return (
            <Pressable key={o.key} onPress={() => onChange(o.key)} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={`${o.label}${o.range ? `, ${o.range}` : ""}`}
              style={[st.tile, on && { borderWidth: 0 }]}>
              {on ? <Grad name="gold" style={StyleSheet.absoluteFill} /> : null}
              <View style={[st.tileArt, on && { backgroundColor: "#fff" }]}><VehicleIcon art={o.art || o.key} width={58} color={on ? C.ink : C.green} /></View>
              <Text style={st.name}>{o.label}</Text>
              {o.range ? <Text style={[st.range, { textAlign: "center" }]} numberOfLines={1}>{o.range}</Text> : null}
            </Pressable>
          );
        })}
      </View>
    );
  }
  return (
    <View>
      {options.map((o) => {
        const on = value === o.key;
        return (
          <Pressable key={o.key} onPress={() => onChange(o.key)} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={`${o.label}${o.range ? `, ${o.range}` : ""}`}
            style={[st.card, on && { borderWidth: 0 }]}>
            {on ? <Grad name="gold" style={StyleSheet.absoluteFill} /> : null}
            <View style={[st.art, on && { backgroundColor: "#fff" }]}><VehicleIcon art={o.art || o.key} width={42} color={on ? C.ink : C.green} /></View>
            <View style={{ flex: 1 }}>
              <Text style={st.name}>{o.label}</Text>
              {o.range ? <Text style={st.range} numberOfLines={2}>{o.range}</Text> : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

// The form row that opens the size list: "Vehicle size: Medium · up to 4 t".
export function SizeRow({ option, onPress, error }: { option?: SizeOption; onPress: () => void; error?: string }) {
  return (
    <View style={{ marginBottom: 8 }}>
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={option ? `Vehicle size: ${option.label}. Change` : "Choose the vehicle size"}
        style={[st.row, error ? { borderWidth: 1, borderColor: "#F2B8B5" } : null]}>
        <Text style={[st.rowText, !option && { color: C.faint }]} numberOfLines={1}>
          {option ? `Vehicle size: ${option.label}${option.range ? ` · ${option.range}` : ""}` : "Vehicle size"}
        </Text>
        <ChevronRight size={18} color={C.muted} />
      </Pressable>
      {error ? <Text style={st.error}>{error}</Text> : null}
    </View>
  );
}

const st = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 10 },
  tile: { width: "48.5%", alignItems: "center", borderWidth: 1, borderColor: C.border, backgroundColor: "#fff", borderRadius: 16, paddingVertical: 14, paddingHorizontal: 8, overflow: "hidden" },
  tileArt: { width: 84, height: 56, borderRadius: 12, alignItems: "center", justifyContent: "center", marginBottom: 6 },
  card: { flexDirection: "row", alignItems: "center", gap: 14, borderWidth: 1, borderColor: C.border, backgroundColor: "#fff", borderRadius: 16, paddingHorizontal: 12, minHeight: 74, paddingVertical: 10, marginBottom: 8, overflow: "hidden" },
  art: { width: 58, height: 52, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  name: { fontFamily: F.bold, fontSize: 15, color: C.ink },
  range: { fontFamily: F.regular, fontSize: 12.5, color: C.text, marginTop: 1 },
  row: { minHeight: 54, borderRadius: R.md, backgroundColor: C.fill, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", gap: 10 },
  rowText: { flex: 1, fontFamily: F.regular, fontSize: 15, color: C.ink },
  error: { fontFamily: F.regular, fontSize: 12.5, color: C.redText, marginTop: 4 },
});
