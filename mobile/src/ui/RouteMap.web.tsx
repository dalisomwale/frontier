// The web build has no native map: a simple drawing of the trip.
import { View } from "react-native";
import { MapPin } from "lucide-react-native";
import { Small } from "./kit";
import { C } from "./theme";

export type LatLng = { lat: number; lng: number };
type Props = { from?: LatLng | null; to?: LatLng | null; route?: [number, number][] | null; me?: LatLng | null; height?: number };

export default function RouteMap({ height = 300, me }: Props) {
  return (
    <View style={{ height, backgroundColor: "#E1EBDD", alignItems: "center", justifyContent: "center", gap: 6 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={{ width: 16, height: 16, borderRadius: 8, borderWidth: 3, borderColor: C.green, backgroundColor: "#fff" }} />
        <View style={{ width: 120, borderTopWidth: 3, borderStyle: "dotted", borderColor: C.green }} />
        <MapPin size={22} color={C.green} />
      </View>
      <Small>{me ? `Last position ${me.lat.toFixed(4)}, ${me.lng.toFixed(4)}` : "The map shows in the phone app."}</Small>
    </View>
  );
}
