// A delivery on the map: the pickup (a shop), the destination (a finish
// flag), the vehicle where it is now (its vehicle type) and the road between.
// With journey (the driver's screen), the whole trip is always drawn: the
// road from the pickup to the customer (green), the live way to the next
// stop on top (blue), and the camera frames the pickup, the customer and the
// vehicle together.
// With a live route (live) the line is solid: the fastest way from the
// vehicle to where it's going next, with traffic shown on the roads
// (traffic). The camera keeps the vehicle and where it's going in view until
// the person moves the map; the round button brings it back. The web build
// has its own file (RouteMap.web.tsx).
import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import MapView, { Marker, Polyline } from "react-native-maps";
import { Flag, LocateFixed, Store } from "lucide-react-native";
import VehicleIcon from "./VehicleIcon";
import { C } from "./theme";

export type LatLng = { lat: number; lng: number };
type Props = {
  from?: LatLng | null;
  to?: LatLng | null;
  route?: [number, number][] | null;
  // The road from the pickup to the destination, always shown.
  journey?: [number, number][] | null;
  me?: LatLng | null;
  height?: number;
  // The vehicle's drawing (small, medium, large, extra_large, bike).
  vehicle?: string | null;
  // The line is the live route (solid) rather than the planned one (dotted).
  live?: boolean;
  traffic?: boolean;
  // What the camera keeps in view: the vehicle and this point (where it's going next).
  focus?: LatLng | null;
};

const ll = (p: LatLng) => ({ latitude: p.lat, longitude: p.lng });

export default function RouteMap({ from, to, route, journey, me, height = 300, vehicle, live, traffic, focus }: Props) {
  const map = useRef<MapView>(null);
  const [follow, setFollow] = useState(true);
  const straight = [from, to].filter(Boolean).map((p) => [p!.lat, p!.lng]) as [number, number][];
  const whole = journey !== undefined;
  // The trip from the pickup to the destination: by road, or straight while
  // the road isn't known.
  const trip = whole ? (journey && journey.length > 1 ? journey : straight) : null;
  const line = (route && route.length > 1 ? route : whole ? [] : straight) as [number, number][];
  const view = (whole ? [from, to, me] : focus ? [me, focus] : [from, to, me]).filter(Boolean) as LatLng[];
  const key = view.map((p) => `${p.lat.toFixed(3)},${p.lng.toFixed(3)}`).join("|");

  function fit(animated = true) {
    if (!view.length) return;
    if (view.length === 1) {
      map.current?.animateToRegion({ ...ll(view[0]), latitudeDelta: 0.02, longitudeDelta: 0.02 }, animated ? 600 : 0);
      return;
    }
    // The road can bend outside the three points: every tenth point of it too.
    const road = (trip || []).filter((_, i) => i % 10 === 0).map(([lat, lng]) => ({ latitude: lat, longitude: lng }));
    map.current?.fitToCoordinates([...view.map(ll), ...road], { edgePadding: { top: 110, right: 60, bottom: 60, left: 60 }, animated });
  }
  useEffect(() => {
    if (follow) fit();
  }, [key, follow, trip?.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = view[0] || { lat: -15.4167, lng: 28.2833 };
  return (
    <View style={{ height, backgroundColor: "#E1EBDD" }}>
      <MapView
        ref={map}
        style={{ flex: 1 }}
        showsTraffic={Boolean(traffic)}
        showsCompass={false}
        toolbarEnabled={false}
        initialRegion={{ latitude: start.lat, longitude: start.lng, latitudeDelta: 0.6, longitudeDelta: 0.6 }}
        onPanDrag={() => follow && setFollow(false)}
      >
        {trip && trip.length > 1 ? (
          <Polyline coordinates={trip.map(([lat, lng]) => ({ latitude: lat, longitude: lng }))} strokeColor={C.green}
            strokeWidth={5} lineDashPattern={journey && journey.length > 1 ? undefined : [2, 8]} lineCap="round" lineJoin="round" />
        ) : null}
        {line.length > 1 ? (
          <Polyline coordinates={line.map(([lat, lng]) => ({ latitude: lat, longitude: lng }))} strokeColor={live ? "#1D6FE0" : C.green}
            strokeWidth={live ? 6 : 4} lineDashPattern={live ? undefined : [2, 8]} lineCap="round" lineJoin="round" />
        ) : null}
        {from ? <Pin at={from} title="Pickup"><View style={[st.badge, { backgroundColor: C.green }]}><Store size={18} color="#fff" /></View></Pin> : null}
        {to ? (
          <Pin at={to} title="Destination" anchor={{ x: 0.18, y: 0.92 }}>
            <View style={st.flagWrap}>
              <View style={[st.badge, { backgroundColor: C.ink }]}><Flag size={17} color="#fff" fill="#fff" /></View>
              <View style={st.flagPole} />
            </View>
          </Pin>
        ) : null}
        {me ? (
          <Pin key={`me:${vehicle || ""}`} at={me} title="You">
            <View style={st.vehicle}><VehicleIcon art={vehicle || "medium"} width={34} color={C.greenDark} /></View>
          </Pin>
        ) : null}
      </MapView>
      {!follow && view.length ? (
        <Pressable onPress={() => setFollow(true)} accessibilityRole="button" accessibilityLabel="Show me on the map" style={st.recenter}>
          <LocateFixed size={21} color={C.green} />
        </Pressable>
      ) : null}
    </View>
  );
}

// A marker drawn once its picture is ready, then left still (smoother maps).
// (A new picture: give the Pin a new key.)
function Pin({ at, title, anchor = { x: 0.5, y: 0.5 }, children }: { at: LatLng; title: string; anchor?: { x: number; y: number }; children: React.ReactNode }) {
  const [drawing, setDrawing] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setDrawing(false), 1200);
    return () => clearTimeout(t);
  }, []);
  return <Marker coordinate={ll(at)} anchor={anchor} title={title} tracksViewChanges={drawing}>{children}</Marker>;
}

const shadow = { elevation: 4, shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 4, shadowOffset: { width: 0, height: 2 } };
const st = StyleSheet.create({
  badge: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", borderWidth: 2.5, borderColor: "#fff", ...shadow },
  flagWrap: { alignItems: "flex-start", width: 44, height: 50 },
  flagPole: { width: 3, height: 14, backgroundColor: C.ink, marginLeft: 6.5, marginTop: -2, borderRadius: 2 },
  vehicle: { paddingHorizontal: 6, paddingVertical: 5, borderRadius: 12, backgroundColor: "#fff", borderWidth: 2, borderColor: C.green, ...shadow },
  recenter: { position: "absolute", right: 14, bottom: 14, width: 46, height: 46, borderRadius: 23, backgroundColor: "#fff", alignItems: "center", justifyContent: "center", ...shadow },
});
