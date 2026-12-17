// A point on the map (farm pickup, delivery destination, operating
// location). Phones: tap or drag the pin, search a place or use your
// position. The web build has its own file (PointPicker.web.tsx).
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import MapView, { Marker, PROVIDER_DEFAULT } from "react-native-maps";
import { Small } from "./kit";
import { LUSAKA, MyLocationButton, PlaceSearch, Point } from "./place";
import { C, R } from "./theme";

type Props = { value: Point | null; onChange: (p: Point, label?: string) => void; near?: string; error?: string };

export default function PointPicker({ value, onChange, near, error }: Props) {
  const map = useRef<MapView>(null);
  const [note, setNote] = useState("");
  const start = value || LUSAKA;

  useEffect(() => {
    if (value) map.current?.animateToRegion({ latitude: value.lat, longitude: value.lng, latitudeDelta: 0.01, longitudeDelta: 0.01 }, 300);
  }, [value]);

  const set = (p: Point, label?: string) => { setNote(""); onChange(p, label); };

  return (
    <View>
      <PlaceSearch near={near} focus={value} onPick={set} />
      <View style={{ height: 230, borderRadius: R.lg, overflow: "hidden", borderWidth: 1, borderColor: error ? "#F2B8B5" : C.line }}>
        <MapView
          ref={map}
          provider={PROVIDER_DEFAULT}
          style={{ flex: 1 }}
          initialRegion={{ latitude: start.lat, longitude: start.lng, latitudeDelta: value ? 0.01 : 0.15, longitudeDelta: value ? 0.01 : 0.15 }}
          onPress={(e) => set({ lat: e.nativeEvent.coordinate.latitude, lng: e.nativeEvent.coordinate.longitude })}
        >
          {value ? (
            <Marker
              coordinate={{ latitude: value.lat, longitude: value.lng }}
              draggable
              pinColor={C.green}
              onDragEnd={(e) => set({ lat: e.nativeEvent.coordinate.latitude, lng: e.nativeEvent.coordinate.longitude })}
            />
          ) : null}
        </MapView>
        <View style={{ position: "absolute", top: 10, left: 10 }}>
          <MyLocationButton onPoint={(p) => set(p)} onError={setNote} />
        </View>
      </View>
      <Small style={{ marginTop: 6, color: error || note ? C.redText : C.muted }}>
        {error || note || (value ? "Drag the pin or tap the map to move it." : "Tap the map to place the pin.")}
      </Small>
    </View>
  );
}
