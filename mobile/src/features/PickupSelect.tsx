// The listing form's Pickup point dropdown. Tapping it opens a sheet: the
// seller's pickup points under "Your pickup points" (the chosen one ticked,
// "Main" on the main one), then, under a line, the two actions in green
// with their own icons: Add pickup point and Manage pickup points.
import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleProp, StyleSheet, Text, View, ViewStyle } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Check, ChevronDown, ChevronRight, MapPin, Plus, SlidersHorizontal } from "lucide-react-native";
import { pointLabel, SellerPoint } from "@/lib/pickups";
import { H2, Small } from "@/ui/kit";
import { C, F, R, S } from "@/ui/theme";

type Props = {
  value: string; // "main" or a branch's id
  points: SellerPoint[];
  onChange: (v: string) => void;
  onAdd: () => void;
  onManage: () => void;
  error?: string;
  boxStyle?: StyleProp<ViewStyle>;
};

const keyOf = (p: SellerPoint) => (p.main ? "main" : String(p.id));
const labelOf = (p: SellerPoint) => (p.main && !p.set ? "Pickup point (not set yet)" : pointLabel(p));

export default function PickupSelect({ value, points, onChange, onAdd, onManage, error, boxStyle }: Props) {
  const [open, setOpen] = useState(false);
  const shown = points.filter((p) => p.set || p.main);
  const current = shown.find((p) => keyOf(p) === value);
  const act = (fn: () => void) => () => { setOpen(false); fn(); };
  return (
    <View style={{ marginBottom: S.sm }}>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button"
        accessibilityLabel={`Pickup point: ${current ? labelOf(current) : "not chosen"}`}
        style={[st.field, error ? st.fieldError : null, boxStyle]}>
        <MapPin size={17} color={C.green} />
        <Text style={[st.value, !current && { color: C.faint }]} numberOfLines={1}>{current ? labelOf(current) : "Choose the pickup point"}</Text>
        {current?.main && current.set ? <View style={st.tag}><Text style={st.tagText}>Main</Text></View> : null}
        <ChevronDown size={18} color={C.ink} />
      </Pressable>
      {error ? <Small style={{ color: C.redText, marginTop: 4 }}>{error}</Small> : null}

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable style={st.scrim} onPress={() => setOpen(false)} accessibilityLabel="Close" />
        <SafeAreaView edges={["bottom"]} style={st.sheet}>
          <View style={st.grip} />
          <H2 style={{ paddingHorizontal: S.gutter, marginBottom: S.sm }}>Pickup point</H2>
          <ScrollView style={{ maxHeight: 460 }}>
            <Text style={st.group}>YOUR PICKUP POINTS</Text>
            {shown.map((p) => {
              const on = keyOf(p) === value;
              return (
                <Pressable key={keyOf(p)} onPress={act(() => onChange(keyOf(p)))} accessibilityRole="radio" accessibilityState={{ selected: on }}
                  style={({ pressed }) => [st.option, on && st.optionOn, pressed && { backgroundColor: C.fill }]}>
                  <MapPin size={17} color={C.green} />
                  <Text style={[st.optionText, on && { fontFamily: F.bold }]} numberOfLines={1}>{labelOf(p)}</Text>
                  {p.main && p.set ? <View style={st.tag}><Text style={st.tagText}>Main</Text></View> : null}
                  <View style={{ width: 20 }}>{on ? <Check size={18} color={C.green} /> : null}</View>
                </Pressable>
              );
            })}
            <View style={st.sep} />
            <Pressable onPress={act(onAdd)} accessibilityRole="button" style={({ pressed }) => [st.option, pressed && { backgroundColor: C.fill }]}>
              <View style={st.actIcon}><Plus size={16} color={C.green} strokeWidth={2.4} /></View>
              <Text style={st.actText}>Add pickup point</Text>
            </Pressable>
            <Pressable onPress={act(onManage)} accessibilityRole="button" style={({ pressed }) => [st.option, pressed && { backgroundColor: C.fill }]}>
              <View style={st.actIcon}><SlidersHorizontal size={16} color={C.green} strokeWidth={2.2} /></View>
              <Text style={st.actText}>Manage pickup points</Text>
              <ChevronRight size={18} color={C.faint} />
            </Pressable>
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const st = StyleSheet.create({
  field: { minHeight: 50, borderRadius: R.md, backgroundColor: C.fill, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderColor: "transparent" },
  fieldError: { borderColor: "#F2B8B5", backgroundColor: "#FBF1F0" },
  value: { flex: 1, fontFamily: F.medium, fontSize: 15, color: C.ink },
  tag: { backgroundColor: C.greenSoft, borderRadius: R.pill, paddingHorizontal: 8, paddingVertical: 2 },
  tagText: { fontFamily: F.bold, fontSize: 11, color: C.green },
  scrim: { flex: 1, backgroundColor: "rgba(16,24,16,0.35)" },
  sheet: { backgroundColor: C.page, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 10, paddingBottom: 8 },
  grip: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: "#CBD3C6", marginBottom: 12 },
  group: { fontFamily: F.bold, fontSize: 11, letterSpacing: 0.7, color: C.muted, paddingHorizontal: S.gutter, marginBottom: 4 },
  option: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: S.gutter, paddingVertical: 13 },
  optionOn: { backgroundColor: "#F0F7F1" },
  optionText: { flex: 1, fontFamily: F.medium, fontSize: 15, color: C.ink },
  sep: { height: 1, backgroundColor: C.border, marginHorizontal: S.gutter, marginVertical: 6 },
  actIcon: { width: 28, height: 28, borderRadius: 9, backgroundColor: C.greenSoft, alignItems: "center", justifyContent: "center" },
  actText: { flex: 1, fontFamily: F.bold, fontSize: 15, color: C.green },
});
