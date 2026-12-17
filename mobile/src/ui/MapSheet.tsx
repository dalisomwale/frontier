// A full-screen map with a round back button, a place search on top, an
// optional button on the side (side) and a sheet at the bottom for the
// details (seller pickup point, transport operating location, delivery point). Phones only: on the web HAS_MAP is false and screens
// show a plain form instead.
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import { ChevronLeft } from "lucide-react-native";
import FullMap from "./FullMap";
import { PlaceSearch, Point } from "./place";
import { C, S } from "./theme";

export { HAS_MAP } from "./FullMap";

type Props = {
  point: Point | null;
  onPoint: (p: Point) => void;
  // A place picked in the search: its point and name.
  onPlace?: (p: Point, label: string) => void;
  near?: string;
  radiusKm?: number;
  sheetHeight?: number;
  side?: React.ReactNode;
  children: React.ReactNode;
};

export default function MapSheet({ point, onPoint, onPlace, near, radiusKm, sheetHeight = 340, side, children }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: "#E1EBDD" }}>
      <FullMap value={point} onChange={onPoint} bottom={sheetHeight} radiusKm={radiusKm} />
      <View style={[st.top, { top: insets.top + 10 }]}>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} accessibilityRole="button" accessibilityLabel="Back" style={[st.round, st.shadow]}>
          <ChevronLeft size={22} color={C.ink} />
        </Pressable>
        <View style={[st.search, st.shadow]}><PlaceSearch near={near} focus={point} onPick={(p, label) => (onPlace ? onPlace(p, label) : onPoint(p))} /></View>
      </View>
      {side ? <View style={[st.side, { top: insets.top + 66 }]} pointerEvents="box-none">{side}</View> : null}
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={st.sheetWrap} pointerEvents="box-none">
        <View style={[st.sheet, { paddingBottom: insets.bottom + S.md }]}>
          <ScrollView keyboardShouldPersistTaps="handled" bounces={false}>{children}</ScrollView>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const st = StyleSheet.create({
  shadow: { shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
  top: { position: "absolute", left: S.md, right: S.md, flexDirection: "row", gap: 10, alignItems: "flex-start" },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  search: { flex: 1, backgroundColor: "#fff", borderRadius: 22, paddingHorizontal: 4, paddingTop: 4 },
  side: { position: "absolute", right: S.md, alignItems: "flex-end" },
  sheetWrap: { position: "absolute", left: 0, right: 0, bottom: 0 },
  sheet: { backgroundColor: C.page, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: S.gutter, paddingTop: S.lg, maxHeight: 520, shadowColor: "#000", shadowOpacity: 0.1, shadowRadius: 16, shadowOffset: { width: 0, height: -4 }, elevation: 8 },
});
