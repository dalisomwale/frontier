// The web build has no native map: the pickup points as tappable pins on a
// plain green panel (the phone app shows the real map).
import { Pressable, StyleSheet, Text, View } from "react-native";
import { MapPin } from "lucide-react-native";
import type { Pickup } from "@/lib/suppliers";
import { C, F } from "./theme";

type LatLng = { lat: number; lng: number };

export default function PickupMap({ pickups, chosen, me, onChoose, height = 220 }: {
  pickups: Pickup[]; chosen: string; me?: LatLng | null; onChoose: (key: string) => void; height?: number;
}) {
  const pins = pickups.filter((p) => p.lat !== null && p.lng !== null);
  return (
    <View style={[st.box, { height }]} accessibilityLabel="Map of pickup points">
      <View style={st.pins}>
        {pins.map((p) => {
          const on = p.key === chosen;
          return (
            <Pressable key={p.key} onPress={() => onChoose(p.key)} style={[st.tag, on && st.tagOn]} accessibilityRole="button" accessibilityLabel={`${p.label} pickup point`}>
              <MapPin size={13} color={on ? "#fff" : C.green} strokeWidth={2.5} />
              <Text style={[st.tagText, on && { color: "#fff" }]} numberOfLines={1}>{p.label}</Text>
            </Pressable>
          );
        })}
      </View>
      {me ? <Text style={st.me}>You are here</Text> : null}
    </View>
  );
}

const st = StyleSheet.create({
  box: { borderRadius: 20, overflow: "hidden", backgroundColor: "#E1EBDD", alignItems: "center", justifyContent: "center", padding: 16 },
  pins: { flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "center" },
  tag: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "#fff", paddingHorizontal: 10, height: 30, borderRadius: 15 },
  tagOn: { backgroundColor: C.green },
  tagText: { fontFamily: F.bold, fontSize: 12, color: C.ink },
  me: { fontFamily: F.semibold, fontSize: 12, color: "#2563EB", marginTop: 10 },
});
