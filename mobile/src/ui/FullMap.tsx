// A map that fills its box, with a pin the user taps or drags (the seller's
// pickup point, the provider's operating area with its coverage circle, the
// delivery point), and the road route from the pickup area to it (green
// line). Satellite view and zoom are driven from outside (the map buttons in
// MapSheet). The web build has no native map (FullMap.web.tsx).
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { StyleSheet, View } from "react-native";
import MapView, { Circle, Marker, Polyline, PROVIDER_DEFAULT, Region } from "react-native-maps";
import { LUSAKA, Point } from "./place";
import { C } from "./theme";

export const HAS_MAP = true;

export type MapHandle = { zoom: (by: 1 | -1) => void };
// routes: [lat, lng] lines from each pickup area to the point.
type Props = { value: Point | null; onChange: (p: Point) => void; bottom?: number; radiusKm?: number; satellite?: boolean; routes?: [number, number][][] };

const FullMap = forwardRef<MapHandle, Props>(function FullMap({ value, onChange, bottom = 0, radiusKm, satellite, routes }, ref) {
  const map = useRef<MapView>(null);
  const start = value || LUSAKA;
  const region = useRef<Region>({ latitude: start.lat, longitude: start.lng, latitudeDelta: value ? 0.01 : 0.15, longitudeDelta: value ? 0.01 : 0.15 });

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
    const d = radiusKm ? (radiusKm / 111) * 2.6 : 0.01;
    if (value) map.current?.animateToRegion({ latitude: value.lat, longitude: value.lng, latitudeDelta: d, longitudeDelta: d }, 300);
  }, [value, radiusKm]);

  // A route: show all of it (pickup to delivery point) in one move.
  const routeKey = (routes || []).map((r) => `${r[0]}:${r[r.length - 1]}`).join("|");
  useEffect(() => {
    if (!routes || !routes.length) return;
    const pts = routes.flat().map(([lat, lng]) => ({ latitude: lat, longitude: lng }));
    if (value) pts.push({ latitude: value.lat, longitude: value.lng });
    const t = setTimeout(() => map.current?.fitToCoordinates(pts, { edgePadding: { top: 150, right: 70, bottom: bottom + 60, left: 50 }, animated: true }), 350);
    return () => clearTimeout(t);
  }, [routeKey]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <MapView
      ref={map}
      provider={PROVIDER_DEFAULT}
      style={StyleSheet.absoluteFill}
      mapType={satellite ? "hybrid" : "standard"}
      mapPadding={{ top: 0, left: 0, right: 0, bottom }}
      initialRegion={region.current}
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
      {value ? (
        <Marker coordinate={{ latitude: value.lat, longitude: value.lng }} draggable pinColor={C.green}
          onDragEnd={(e) => onChange({ lat: e.nativeEvent.coordinate.latitude, lng: e.nativeEvent.coordinate.longitude })} />
      ) : null}
    </MapView>
  );
});

export default FullMap;

const st = StyleSheet.create({
  pickup: { width: 22, height: 22, borderRadius: 11, backgroundColor: "#fff", alignItems: "center", justifyContent: "center", elevation: 3, shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } },
  pickupDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: C.green },
});
