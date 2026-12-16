// A delivery on the map: pickup (open circle), destination (filled), the
// route between them, and the vehicle's last position. The web build has its
// own file (RouteMap.web.tsx).
import { useEffect, useRef } from "react";
import { View } from "react-native";
import MapView, { Marker, Polyline } from "react-native-maps";
import { C } from "./theme";

export type LatLng = { lat: number; lng: number };
type Props = { from?: LatLng | null; to?: LatLng | null; route?: [number, number][] | null; me?: LatLng | null; height?: number };

export default function RouteMap({ from, to, route, me, height = 300 }: Props) {
  const map = useRef<MapView>(null);
  const points = [from, to, me].filter(Boolean) as LatLng[];
  const line = (route && route.length > 1 ? route : [from, to].filter(Boolean).map((p) => [p!.lat, p!.lng])) as [number, number][];

  useEffect(() => {
    if (points.length) {
      map.current?.fitToCoordinates(points.map((p) => ({ latitude: p.lat, longitude: p.lng })), { edgePadding: { top: 80, right: 50, bottom: 50, left: 50 }, animated: false });
    }
  }, [from?.lat, to?.lat, me?.lat]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = points[0] || { lat: -15.4167, lng: 28.2833 };
  return (
    <View style={{ height, backgroundColor: "#E1EBDD" }}>
      <MapView ref={map} style={{ flex: 1 }} initialRegion={{ latitude: start.lat, longitude: start.lng, latitudeDelta: 0.6, longitudeDelta: 0.6 }}>
        {line.length > 1 ? <Polyline coordinates={line.map(([lat, lng]) => ({ latitude: lat, longitude: lng }))} strokeColor={C.green} strokeWidth={4} lineDashPattern={[2, 8]} /> : null}
        {from ? <Marker coordinate={{ latitude: from.lat, longitude: from.lng }} title="Pickup" pinColor="#FFFFFF" /> : null}
        {to ? <Marker coordinate={{ latitude: to.lat, longitude: to.lng }} title="Destination" pinColor={C.green} /> : null}
        {me ? <Marker coordinate={{ latitude: me.lat, longitude: me.lng }} title="Vehicle" pinColor="#EA580C" /> : null}
      </MapView>
    </View>
  );
}
