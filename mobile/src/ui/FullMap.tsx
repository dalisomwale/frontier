// A map that fills its box, with a pin the user taps or drags (the seller's
// pickup point, the provider's operating area with its coverage circle, the
// delivery point). Satellite view and zoom are driven from outside (the map
// buttons in MapSheet). The web build has no native map (FullMap.web.tsx).
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { StyleSheet } from "react-native";
import MapView, { Circle, Marker, PROVIDER_DEFAULT, Region } from "react-native-maps";
import { LUSAKA, Point } from "./place";
import { C } from "./theme";

export const HAS_MAP = true;

export type MapHandle = { zoom: (by: 1 | -1) => void };
type Props = { value: Point | null; onChange: (p: Point) => void; bottom?: number; radiusKm?: number; satellite?: boolean };

const FullMap = forwardRef<MapHandle, Props>(function FullMap({ value, onChange, bottom = 0, radiusKm, satellite }, ref) {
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
      {value ? (
        <Marker coordinate={{ latitude: value.lat, longitude: value.lng }} draggable pinColor={C.green}
          onDragEnd={(e) => onChange({ lat: e.nativeEvent.coordinate.latitude, lng: e.nativeEvent.coordinate.longitude })} />
      ) : null}
    </MapView>
  );
});

export default FullMap;
