// Where to buy from, on a supplier's page: a slim bar shows the pickup point
// chosen; tapping it brings up a half-screen sheet from the bottom (the
// screen behind dims, the sheet springs up) with Near me, the map of the
// pickup points and the list to choose from. Tapping outside, the cross or
// the phone's Back closes it.
import { useEffect, useState } from "react";
import { ActivityIndicator, Animated, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ChevronDown, LocateFixed, MapPin, X } from "lucide-react-native";
import type { Pickup } from "@/lib/suppliers";
import PickupMap from "@/ui/PickupMap";
import { C, F, R, S } from "@/ui/theme";

const NATIVE = Platform.OS !== "web";

export function PickupBar({ value, onPress }: { value: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [st.bar, pressed && { opacity: 0.85 }]} accessibilityRole="button" accessibilityLabel={`Where to buy from: ${value}`}>
      <View style={st.barIcon}><MapPin size={17} color={C.green} strokeWidth={2.4} /></View>
      <View style={{ flex: 1 }}>
        <Text style={st.barLabel}>Where to buy from</Text>
        <Text style={st.barValue} numberOfLines={1}>{value}</Text>
      </View>
      <ChevronDown size={18} color={C.ink} />
    </Pressable>
  );
}

type Props = {
  open: boolean; onClose: () => void;
  pickups: Pickup[]; chosen: string; onChoose: (key: string) => void;
  me: { lat: number; lng: number } | null; locating: boolean; nearNote: string; onNearMe: () => void;
  hintOf: (p: Pickup) => string; allHint: string;
};

export default function PickupSheet({ open, onClose, pickups, chosen, onChoose, me, locating, nearNote, onNearMe, hintOf, allHint }: Props) {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const sheetH = Math.round(height * 0.5);
  const [rise] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!open) return;
    rise.setValue(0);
    Animated.spring(rise, { toValue: 1, damping: 22, stiffness: 210, mass: 0.9, useNativeDriver: NATIVE }).start();
  }, [open, rise]);
  const pick = (key: string) => { onChoose(key); onClose(); };
  const hasMap = pickups.some((p) => p.lat !== null && p.lng !== null);
  const rows: { key: string; label: string; hint: string }[] = [{ key: "", label: "All pickup points", hint: allHint }, ...pickups.map((p) => ({ key: p.key, label: p.label, hint: hintOf(p) }))];

  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1 }}>
        <Pressable style={st.scrim} onPress={onClose} accessibilityLabel="Close" />
        <Animated.View style={[st.sheet, { height: sheetH + insets.bottom, paddingBottom: insets.bottom,
          transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [sheetH, 0] }) }] }]}
          accessibilityViewIsModal>
          <View style={st.grip} />
          <View style={st.head}>
            <Text style={st.title} accessibilityRole="header">Where to buy from</Text>
            <Pressable onPress={onNearMe} disabled={locating} style={({ pressed }) => [st.near, me && st.nearOn, pressed && { opacity: 0.85 }]}
              accessibilityRole="button" accessibilityLabel="Near me: find the pickup point nearest you">
              {locating ? <ActivityIndicator size="small" color={me ? "#fff" : C.green} /> : <LocateFixed size={16} color={me ? "#fff" : C.green} strokeWidth={2.4} />}
              <Text style={[st.nearText, me && { color: "#fff" }]}>Near me</Text>
            </Pressable>
            <Pressable onPress={onClose} hitSlop={10} style={st.close} accessibilityRole="button" accessibilityLabel="Close">
              <X size={18} color={C.ink} />
            </Pressable>
          </View>
          {nearNote ? <Text style={st.note}>{nearNote}</Text> : null}
          {hasMap ? (
            <View style={{ paddingHorizontal: S.gutter, marginBottom: S.sm }}>
              <PickupMap pickups={pickups} chosen={chosen} me={me} onChoose={pick} height={Math.max(120, Math.round(sheetH * 0.34))} />
            </View>
          ) : null}
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: S.md }}>
            {rows.map((r) => {
              const on = r.key === chosen;
              return (
                <Pressable key={r.key || "all"} onPress={() => pick(r.key)} style={({ pressed }) => [st.row, pressed && { backgroundColor: C.fill }]}
                  accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={`${r.label}, ${r.hint}`}>
                  <View style={[st.radio, on && st.radioOn]}>{on ? <View style={st.radioDot} /> : null}</View>
                  <View style={{ flex: 1 }}>
                    <Text style={[st.rowLabel, on && { color: C.green }]} numberOfLines={1}>{r.label}</Text>
                    {r.hint ? <Text style={st.rowHint} numberOfLines={1}>{r.hint}</Text> : null}
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  bar: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: S.md, backgroundColor: C.card, borderRadius: R.lg, paddingHorizontal: 12, paddingVertical: 10,
    borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  barIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: C.greenSoft, alignItems: "center", justifyContent: "center" },
  barLabel: { fontFamily: F.medium, fontSize: 11.5, color: C.muted },
  barValue: { fontFamily: F.bold, fontSize: 14.5, color: C.ink, marginTop: 1 },

  scrim: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(16,24,16,0.4)" },
  sheet: { position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: C.page, borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingTop: 10,
    shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 16, shadowOffset: { width: 0, height: -4 }, elevation: 12 },
  grip: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: "#CBD3C6", marginBottom: 10 },
  head: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: S.gutter, marginBottom: S.sm },
  title: { flex: 1, fontFamily: F.heavy, fontSize: 19, color: C.ink },
  near: { height: 34, paddingHorizontal: 12, borderRadius: R.pill, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: C.greenSoft },
  nearOn: { backgroundColor: C.green },
  nearText: { fontFamily: F.bold, fontSize: 13, color: C.green },
  close: { width: 34, height: 34, borderRadius: 17, backgroundColor: C.fill, alignItems: "center", justifyContent: "center" },
  note: { fontFamily: F.semibold, fontSize: 12.5, color: C.green, paddingHorizontal: S.gutter, marginBottom: S.sm },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: S.gutter, paddingVertical: 11 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: C.border, alignItems: "center", justifyContent: "center" },
  radioOn: { borderColor: C.green },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: C.green },
  rowLabel: { fontFamily: F.bold, fontSize: 14.5, color: C.ink },
  rowHint: { fontFamily: F.regular, fontSize: 12, color: C.muted, marginTop: 1 },
});
