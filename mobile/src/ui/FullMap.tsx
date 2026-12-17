// A map that fills its box, with a pin the user taps or drags (the seller's
// pickup point, the provider's operating area with its coverage circle). The web build has no native map (FullMap.web.tsx).
import { useEffect, useRef } from "react";
import { StyleSheet } from "react-native";
import MapView, { Circle, Marker, PROVIDER_DEFAULT } from "react-native-maps";
import { LUSAKA, Point } from "./place";
import { C } from "./theme";

export const HAS_MAP = true;

export default function FullMap({ value, onChange, bottom = 0, radiusKm }: { value: Point | null; onChange: (p: Point) => void; bottom?: number; radiusKm?: number }) {
  const map = useRef<MapView>(null);
  const start = value || LUSAKA;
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
      mapPadding={{ top: 0, left: 0, right: 0, bottom }}
      initialRegion={{ latitude: start.lat, longitude: start.lng, latitudeDelta: value ? 0.01 : 0.15, longitudeDelta: value ? 0.01 : 0.15 }}
      onPress={(e) => onChange({ lat: e.nativeEvent.coordinate.latitude, lng: e.nativeEvent.coordinate.longitude })}
    >
      {value && radiusKm ? (
        <Circle center={{ latitude: value.lat, longitude: value.lng }} radius={radiusKm * 1000} strokeColor={C.green} strokeWidth={1.5} fillColor="rgba(22,101,52,0.12)" lineDashPattern={[6, 6]} />
      ) : null}
      {value ? (
        <Marker coordinate={{ latitude: value.lat, longitude: value.lng }} draggable pinColor={C.green}
          onDragEnd={(e) => onChange({ lat: e.nativeEvent.coordinate.latitude, lng: e.nativeEvent.coordinate.longitude })} />
      ) : null}
    </MapView>
  );
}
