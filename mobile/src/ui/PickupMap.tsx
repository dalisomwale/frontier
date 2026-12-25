// A supplier's pickup points on a map: a pin for each (the chosen one in the
// brand green, the others white), the buyer's own position when they asked
// for "Near me", and the camera framing them all. Tapping a pin chooses that
// pickup point. The web build has its own file (PickupMap.web.tsx).
import { useEffect, useRef } from "react";
import { StyleSheet, Text, View } from "react-native";
import MapView, { Marker } from "react-native-maps";
import { MapPin } from "lucide-react-native";
import type { Pickup } from "@/lib/suppliers";
import { C, F } from "./theme";

type LatLng = { lat: number; lng: number };

const ll = (p: LatLng) => ({ latitude: p.lat, longitude: p.lng });

export default function PickupMap({ pickups, chosen, me, onChoose, height = 220 }: {
  pickups: Pickup[]; chosen: string; me?: LatLng | null; onChoose: (key: string) => void; height?: number;
}) {
  const map = useRef<MapView>(null);
  const pins = pickups.filter((p) => p.lat !== null && p.lng !== null) as (Pickup & LatLng)[];
  const focus = chosen ? pins.filter((p) => p.key === chosen) : pins;
  const view = [...focus, ...(me ? [me] : [])];
  const key = `${chosen}|${me ? `${me.lat.toFixed(3)},${me.lng.toFixed(3)}` : ""}|${pins.length}`;

  useEffect(() => {
    if (!view.length) return;
    const t = setTimeout(() => {
      if (view.length === 1) map.current?.animateToRegion({ ...ll(view[0]), latitudeDelta: 0.08, longitudeDelta: 0.08 }, 600);
      else map.current?.fitToCoordinates(view.map(ll), { edgePadding: { top: 50, right: 50, bottom: 50, left: 50 }, animated: true });
    }, 250);
    return () => clearTimeout(t);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = view[0] || { lat: -15.4167, lng: 28.2833 };
  return (
    <View style={[st.box, { height }]}>
      <MapView
        ref={map}
        style={{ flex: 1 }}
        showsCompass={false}
        toolbarEnabled={false}
        initialRegion={{ latitude: start.lat, longitude: start.lng, latitudeDelta: 2.5, longitudeDelta: 2.5 }}
      >
        {pins.map((p) => {
          const on = p.key === chosen;
          return (
            <Marker key={p.key} coordinate={ll(p)} onPress={() => onChoose(p.key)} tracksViewChanges={false} anchor={{ x: 0.5, y: 1 }}
              accessibilityLabel={`${p.label} pickup point`}>
              <View style={{ alignItems: "center" }}>
                <View style={[st.tag, on && st.tagOn]}>
                  <MapPin size={13} color={on ? "#fff" : C.green} strokeWidth={2.5} />
                  <Text style={[st.tagText, on && { color: "#fff" }]} numberOfLines={1}>{p.label}</Text>
                </View>
                <View style={[st.tail, on && { borderTopColor: C.green }]} />
              </View>
            </Marker>
          );
        })}
        {me ? (
          <Marker coordinate={ll(me)} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={false} accessibilityLabel="You are here">
            <View style={st.meRing}><View style={st.meDot} /></View>
          </Marker>
        ) : null}
      </MapView>
    </View>
  );
}

const st = StyleSheet.create({
  box: { borderRadius: 20, overflow: "hidden", backgroundColor: "#E1EBDD" },
  tag: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "#fff", paddingHorizontal: 9, height: 28, borderRadius: 14, maxWidth: 160,
    shadowColor: "#0F1A12", shadowOpacity: 0.18, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
  tagOn: { backgroundColor: C.green },
  tagText: { fontFamily: F.bold, fontSize: 12, color: C.ink },
  tail: { width: 0, height: 0, borderLeftWidth: 6, borderRightWidth: 6, borderTopWidth: 7, borderLeftColor: "transparent", borderRightColor: "transparent", borderTopColor: "#fff" },
  meRing: { width: 22, height: 22, borderRadius: 11, backgroundColor: "rgba(37,99,235,0.22)", alignItems: "center", justifyContent: "center" },
  meDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: "#2563EB", borderWidth: 2, borderColor: "#fff" },
});
