// A full-screen map with a round back button, a place search on top and
// your live location to its right; map buttons on the side (satellite view,
// zoom in, zoom out), an optional extra button (side), and a sheet at the
// bottom for the details (seller pickup point, transport operating location,
// delivery point). Phones only: on the web HAS_MAP is false and screens show
// a plain form instead.
import { useRef, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import { ChevronLeft, Layers, LocateFixed, Minus, Plus } from "lucide-react-native";
import FullMap, { MapHandle } from "./FullMap";
import { inZambia, myPosition, PlaceSearch, Point } from "./place";
import { C, S } from "./theme";

export { HAS_MAP } from "./FullMap";

type Props = {
  point: Point | null;
  onPoint: (p: Point) => void;
  // A place picked in the search: its point and name.
  onPlace?: (p: Point, label: string) => void;
  // Why the live location couldn't be used (no permission, outside Zambia).
  onNote?: (message: string) => void;
  near?: string;
  radiusKm?: number;
  sheetHeight?: number;
  side?: React.ReactNode;
  children: React.ReactNode;
};

export default function MapSheet({ point, onPoint, onPlace, onNote, near, radiusKm, sheetHeight = 340, side, children }: Props) {
  const insets = useSafeAreaInsets();
  const map = useRef<MapHandle>(null);
  const [satellite, setSatellite] = useState(false);
  const [locating, setLocating] = useState(false);

  async function locate() {
    setLocating(true);
    try {
      const p = await myPosition();
      if (!inZambia(p)) onNote?.("Your position seems to be outside Zambia. Search the place instead.");
      else onPoint(p);
    } catch (e: any) {
      onNote?.(e.message || "Couldn't get your position.");
    } finally {
      setLocating(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: "#E1EBDD" }}>
      <FullMap ref={map} value={point} onChange={onPoint} bottom={sheetHeight} radiusKm={radiusKm} satellite={satellite} />

      <View style={[st.tools, { top: insets.top + 68 }]} pointerEvents="box-none">
        <Pressable onPress={() => setSatellite((v) => !v)} style={[st.round, st.shadow, satellite && { backgroundColor: C.green }]}
          accessibilityRole="switch" accessibilityState={{ checked: satellite }} accessibilityLabel="Satellite view">
          <Layers size={19} color={satellite ? "#fff" : C.ink} />
        </Pressable>
        <View style={[st.zoom, st.shadow]}>
          <Pressable onPress={() => map.current?.zoom(1)} style={st.zoomBtn} accessibilityRole="button" accessibilityLabel="Zoom in"><Plus size={19} color={C.ink} /></Pressable>
          <View style={st.zoomLine} />
          <Pressable onPress={() => map.current?.zoom(-1)} style={st.zoomBtn} accessibilityRole="button" accessibilityLabel="Zoom out"><Minus size={19} color={C.ink} /></Pressable>
        </View>
        {side}
      </View>

      <View style={[st.top, { top: insets.top + 10 }]}>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} accessibilityRole="button" accessibilityLabel="Back" style={[st.round, st.shadow]}>
          <ChevronLeft size={22} color={C.ink} />
        </Pressable>
        <View style={[st.search, st.shadow]}><PlaceSearch near={near} focus={point} onPick={(p, label) => (onPlace ? onPlace(p, label) : onPoint(p))} /></View>
        <Pressable onPress={locate} disabled={locating} accessibilityRole="button" accessibilityLabel="Use my live location" style={[st.round, st.shadow]}>
          {locating ? <ActivityIndicator size="small" color={C.green} /> : <LocateFixed size={20} color={C.green} />}
        </Pressable>
      </View>

      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={st.sheetWrap} pointerEvents="box-none">
        <View style={[st.sheet, { paddingBottom: insets.bottom + S.md }]}>
          <View style={st.grip} />
          <ScrollView keyboardShouldPersistTaps="handled" bounces={false}>{children}</ScrollView>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const st = StyleSheet.create({
  shadow: { shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
  top: { position: "absolute", left: S.md, right: S.md, flexDirection: "row", gap: 8, alignItems: "flex-start" },
  round: { width: 46, height: 46, borderRadius: 23, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  search: { flex: 1, backgroundColor: "#fff", borderRadius: 23, paddingHorizontal: 4, paddingTop: 4 },
  tools: { position: "absolute", right: S.md, alignItems: "flex-end", gap: 10 },
  zoom: { width: 46, borderRadius: 23, backgroundColor: "#fff", alignItems: "center" },
  zoomBtn: { width: 46, height: 46, alignItems: "center", justifyContent: "center" },
  zoomLine: { width: 24, height: StyleSheet.hairlineWidth, backgroundColor: C.border },
  sheetWrap: { position: "absolute", left: 0, right: 0, bottom: 0 },
  sheet: { backgroundColor: C.page, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: S.gutter, paddingTop: S.sm, maxHeight: 520, shadowColor: "#000", shadowOpacity: 0.1, shadowRadius: 16, shadowOffset: { width: 0, height: -4 }, elevation: 8 },
  grip: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: C.border, marginBottom: S.md },
});
