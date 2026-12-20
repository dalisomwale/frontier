// A full-screen map with a round back button, a place search on top and
// a "My location" button just above the sheet; map buttons on the side (satellite view,
// zoom in, zoom out), an optional extra button (side), and a sheet at the
// bottom for the details (seller pickup point, transport operating location,
// delivery point). While the person types a search, the sheet steps aside
// so the results show; a pop-up (popup) can sit just above the sheet. Phones only: on the web HAS_MAP is false and screens show
// a plain form instead.
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import { ChevronLeft, Layers, LocateFixed, Minus, Plus } from "lucide-react-native";
import FullMap, { MapHandle, MapVehicle } from "./FullMap";
import { inZambia, myPosition, PlaceSearch, Point } from "./place";
import { C, F, S } from "./theme";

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
  routes?: [number, number][][];
  // Book Delivery: the point as a finish flag, the search pulse at the
  // pickup, and free vehicles nearby.
  flag?: boolean;
  searching?: boolean;
  vehicles?: MapVehicle[];
  popup?: React.ReactNode;
  children: React.ReactNode;
};

export default function MapSheet({ point, onPoint, onPlace, onNote, near, radiusKm, sheetHeight = 340, side, routes, flag, searching, vehicles, popup, children }: Props) {
  const insets = useSafeAreaInsets();
  const map = useRef<MapHandle>(null);
  const [satellite, setSatellite] = useState(false);
  const [locating, setLocating] = useState(false);
  const [typing, setTyping] = useState(false);
  // The keyboard closed (back button, or a place picked): the sheet comes back.
  useEffect(() => {
    const sub = Keyboard.addListener("keyboardDidHide", () => setTyping(false));
    return () => sub.remove();
  }, []);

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
      <FullMap ref={map} value={point} onChange={onPoint} bottom={sheetHeight} radiusKm={radiusKm} satellite={satellite} routes={routes} flag={flag} searching={searching} vehicles={vehicles} />

      <View style={[st.tools, { top: insets.top + 64 }]} pointerEvents="box-none">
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
        <View style={[st.search, st.shadow]}>
          <PlaceSearch compact near={near} focus={point} onFocusChange={setTyping} onPick={(p, label) => (onPlace ? onPlace(p, label) : onPoint(p))} />
        </View>
      </View>

      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={[st.sheetWrap, typing && { display: "none" }]} pointerEvents="box-none">
        {popup ? <View style={st.popup} pointerEvents="box-none">{popup}</View> : null}
        {/* The pin where the phone is now: the easiest way to the exact spot. */}
        <View style={st.hereRow} pointerEvents="box-none">
          <Pressable onPress={locate} disabled={locating} accessibilityRole="button" accessibilityLabel="Use my location" style={({ pressed }) => [st.here, st.shadow, pressed && { opacity: 0.85 }]}>
            {locating ? <ActivityIndicator size="small" color={C.green} /> : <LocateFixed size={19} color={C.green} />}
            <Text style={st.hereText}>My location</Text>
          </Pressable>
        </View>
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
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  search: { flex: 1, backgroundColor: "#fff", borderRadius: 22, overflow: "hidden", maxHeight: 360 },
  tools: { position: "absolute", right: S.md, alignItems: "flex-end", gap: 10 },
  zoom: { width: 44, borderRadius: 22, backgroundColor: "#fff", alignItems: "center" },
  zoomBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  zoomLine: { width: 24, height: StyleSheet.hairlineWidth, backgroundColor: C.border },
  sheetWrap: { position: "absolute", left: 0, right: 0, bottom: 0 },
  popup: { paddingHorizontal: S.md, paddingBottom: S.sm },
  hereRow: { paddingHorizontal: S.md, paddingBottom: S.sm, alignItems: "flex-start" },
  here: { flexDirection: "row", alignItems: "center", gap: 8, height: 44, paddingHorizontal: 16, borderRadius: 22, backgroundColor: "#fff" },
  hereText: { fontFamily: F.bold, fontSize: 14.5, color: C.green },
  sheet: { backgroundColor: C.page, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: S.gutter, paddingTop: S.sm, maxHeight: 520, shadowColor: "#000", shadowOpacity: 0.1, shadowRadius: 16, shadowOffset: { width: 0, height: -4 }, elevation: 8 },
  grip: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: C.border, marginBottom: S.md },
});
