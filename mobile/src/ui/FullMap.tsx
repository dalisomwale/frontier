// A map that fills its box, with a pin the user taps or drags (the seller's
// pickup point, the provider's operating area with its coverage circle, the
// delivery point), and the road route from the pickup area to it (green
// line). Satellite view and zoom are driven from outside (the map buttons in
// MapSheet). For a delivery: the point is a finish flag (flag), a pulse
// spreads from the pickup while deliveries are looked for (searching), and
// free transporters nearby show as vehicle icons (vehicles). The camera
// moves slowly, like a normal map app, and only zooms out as far as the
// route needs. The web build has no native map (FullMap.web.tsx).
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import MapView, { Circle, Marker, Polyline, PROVIDER_DEFAULT, Region } from "react-native-maps";
import { Flag } from "lucide-react-native";
import VehicleIcon from "./VehicleIcon";
import { LUSAKA, Point } from "./place";
import { C } from "./theme";

export const HAS_MAP = true;

export type MapHandle = { zoom: (by: 1 | -1) => void };
// routes: [lat, lng] lines from each pickup area to the point.
export type MapVehicle = { lat: number; lng: number; sizes: string[] };
type Props = {
  value: Point | null; onChange: (p: Point) => void; bottom?: number; radiusKm?: number; satellite?: boolean; routes?: [number, number][][];
  flag?: boolean; searching?: boolean; vehicles?: MapVehicle[];
};

// How long the camera takes to fly to the point, then to show the route.
const TO_POINT_MS = 900;
const TO_ROUTE_MS = 1600;

const FullMap = forwardRef<MapHandle, Props>(function FullMap({ value, onChange, bottom = 0, radiusKm, satellite, routes, flag, searching, vehicles }, ref) {
  const map = useRef<MapView>(null);
  const start = value || LUSAKA;
  const [initial] = useState<Region>(() => ({ latitude: start.lat, longitude: start.lng, latitudeDelta: value ? 0.01 : 0.15, longitudeDelta: value ? 0.01 : 0.15 }));
  const region = useRef<Region>(initial);

  // Zoom in halves what the map shows, zoom out doubles it.
  useImperativeHandle(ref, () => ({
    zoom(by) {
      const r = region.current;
      const f = by > 0 ? 0.5 : 2;
      const d = (x: number) => Math.min(60, Math.max(0.0008, x * f));
      map.current?.animateToRegion({ ...r, latitudeDelta: d(r.latitudeDelta), longitudeDelta: d(r.longitudeDelta) }, 250);
    },
  }), []);

  useEffect(() => {
    // With a radius, fit the whole circle (1 degree of latitude is ~111 km).
    // Otherwise close enough to see streets and plots, to place the pin exactly.
    const d = radiusKm ? (radiusKm / 111) * 2.6 : 0.004;
    if (value) map.current?.animateToRegion({ latitude: value.lat, longitude: value.lng, latitudeDelta: d, longitudeDelta: d }, TO_POINT_MS);
  }, [value, radiusKm]);

  // A route: once the camera has reached the point, ease out just far
  // enough to show all of it (pickup to delivery point), with a little room
  // above for the search bar.
  const routeKey = (routes || []).map((r) => `${r[0]}:${r[r.length - 1]}`).join("|");
  useEffect(() => {
    if (!routes || !routes.length) return;
    const pts = routes.flat();
    if (value) pts.push([value.lat, value.lng]);
    const lats = pts.map((x) => x[0]);
    const lngs = pts.map((x) => x[1]);
    const [s, n, w, e] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)];
    const latD = Math.max(0.01, (n - s) * 1.35);
    const lngD = Math.max(0.01, (e - w) * 1.3);
    const t = setTimeout(() => map.current?.animateToRegion({ latitude: (n + s) / 2 + latD * 0.06, longitude: (e + w) / 2, latitudeDelta: latD * 1.12, longitudeDelta: lngD }, TO_ROUTE_MS), TO_POINT_MS + 200);
    return () => clearTimeout(t);
  }, [routeKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // The pulse's size follows the route's length (a few km on a short trip).
  const pickup = routes && routes.length ? routes[0][0] : null;
  const span = routes && routes.length ? Math.max(...routes.flat().map(([a, b]) => Math.hypot(a - routes[0][0][0], b - routes[0][0][1]))) * 111 : 0;

  return (
    <MapView
      ref={map}
      provider={PROVIDER_DEFAULT}
      style={StyleSheet.absoluteFill}
      mapType={satellite ? "hybrid" : "standard"}
      mapPadding={{ top: 0, left: 0, right: 0, bottom }}
      initialRegion={initial}
      onRegionChangeComplete={(r) => { region.current = r; }}
      onPress={(e) => onChange({ lat: e.nativeEvent.coordinate.latitude, lng: e.nativeEvent.coordinate.longitude })}
    >
      {value && radiusKm ? (
        <Circle center={{ latitude: value.lat, longitude: value.lng }} radius={radiusKm * 1000} strokeColor={satellite ? "#FDE047" : C.green} strokeWidth={1.5} fillColor="rgba(22,101,52,0.12)" lineDashPattern={[6, 6]} />
      ) : null}
      {(routes || []).map((r, i) => (
        <Polyline key={`line${i}`} coordinates={r.map(([lat, lng]) => ({ latitude: lat, longitude: lng }))} strokeColor={satellite ? "#A3E635" : C.green} strokeWidth={5} lineCap="round" lineJoin="round" />
      ))}
      {(routes || []).map((r, i) => (
        <Marker key={`pick${i}`} coordinate={{ latitude: r[0][0], longitude: r[0][1] }} anchor={{ x: 0.5, y: 0.5 }} title="Pickup area" tracksViewChanges={false}>
          <View style={st.pickup}><View style={st.pickupDot} /></View>
        </Marker>
      ))}
      {searching && pickup ? <Pulse at={pickup} maxKm={Math.min(25, Math.max(1.5, span * 0.3))} /> : null}
      {(vehicles || []).map((v, i) => <VehicleMarker key={`v${i}:${v.lat}:${v.lng}`} v={v} />)}
      {value && flag ? (
        <Marker coordinate={{ latitude: value.lat, longitude: value.lng }} draggable anchor={{ x: 0.18, y: 0.92 }} title="Delivery point"
          onDragEnd={(e) => onChange({ lat: e.nativeEvent.coordinate.latitude, lng: e.nativeEvent.coordinate.longitude })}>
          <FlagPin />
        </Marker>
      ) : value ? (
        <Marker coordinate={{ latitude: value.lat, longitude: value.lng }} draggable pinColor={C.green}
          onDragEnd={(e) => onChange({ lat: e.nativeEvent.coordinate.latitude, lng: e.nativeEvent.coordinate.longitude })} />
      ) : null}
    </MapView>
  );
});

export default FullMap;

// Rings that keep spreading from the pickup while deliveries are looked for.
function Pulse({ at, maxKm }: { at: [number, number]; maxKm: number }) {
  const [t, setT] = useState(0);
  useEffect(() => {
    const i = setInterval(() => setT((x) => (x + 1) % 40), 50);
    return () => clearInterval(i);
  }, []);
  const center = { latitude: at[0], longitude: at[1] };
  return (
    <>
      {[0, 20].map((shift) => {
        const f = ((t + shift) % 40) / 40;
        return (
          <Circle key={shift} center={center} radius={Math.max(50, f * maxKm * 1000)} strokeWidth={2}
            strokeColor={`rgba(22,101,52,${(0.7 * (1 - f)).toFixed(2)})`} fillColor={`rgba(22,101,52,${(0.18 * (1 - f)).toFixed(2)})`} />
        );
      })}
    </>
  );
}

// A free transporter's vehicle near the pickup (an approximate spot).
function VehicleMarker({ v }: { v: MapVehicle }) {
  // Drawn once its picture is ready, then left still (smoother maps).
  const [live, setLive] = useState(true);
  useEffect(() => { const t = setTimeout(() => setLive(false), 1200); return () => clearTimeout(t); }, []);
  return (
    <Marker coordinate={{ latitude: v.lat, longitude: v.lng }} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={live} title="Free vehicle nearby">
      <View style={st.vehicle}><VehicleIcon art={v.sizes[0]} width={28} color={C.greenDark} /></View>
    </Marker>
  );
}

// The delivery point as a finish flag.
function FlagPin() {
  return (
    <View style={st.flagWrap}>
      <View style={st.flag}><Flag size={18} color="#fff" fill="#fff" /></View>
      <View style={st.flagPole} />
    </View>
  );
}

const st = StyleSheet.create({
  pickup: { width: 22, height: 22, borderRadius: 11, backgroundColor: "#fff", alignItems: "center", justifyContent: "center", elevation: 3, shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } },
  pickupDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: C.green },
  vehicle: { paddingHorizontal: 5, paddingVertical: 4, borderRadius: 10, backgroundColor: "#fff", borderWidth: 1.5, borderColor: C.green, elevation: 3, shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } },
  flagWrap: { alignItems: "flex-start", width: 44, height: 50 },
  flag: { width: 36, height: 36, borderRadius: 18, backgroundColor: C.ink, alignItems: "center", justifyContent: "center", borderWidth: 2.5, borderColor: "#fff", elevation: 4, shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 4, shadowOffset: { width: 0, height: 2 } },
  flagPole: { width: 3, height: 14, backgroundColor: C.ink, marginLeft: 6.5, marginTop: -2, borderRadius: 2 },
});
