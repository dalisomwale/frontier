// Shared by the map pickers: search a place by name, and use the phone's
// own position. Both give a point in Zambia.
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import * as Location from "expo-location";
import { LocateFixed, MapPin } from "lucide-react-native";
import { api } from "@/lib/api";
import { Field, Small, Txt } from "./kit";
import { C, F } from "./theme";

export type Point = { lat: number; lng: number };
export const inZambia = (p: Point) => p.lat >= -18.3 && p.lat <= -8 && p.lng >= 21.8 && p.lng <= 33.9;
export const LUSAKA: Point = { lat: -15.4167, lng: 28.2833 };

export async function myPosition(): Promise<Point> {
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== "granted") throw new Error("Allow location access to use your position.");
  const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
  return { lat: pos.coords.latitude, lng: pos.coords.longitude };
}

export function PlaceSearch({ near, onPick }: { near?: string; onPick: (p: Point, label: string) => void }) {
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState<{ label: string; lat: number; lng: number }[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    const text = q.trim();
    if (text.length < 3) { setFound([]); return; }
    timer.current = setTimeout(async () => {
      setBusy(true);
      try {
        const query = near ? `${text}, ${near}` : text;
        const { data } = await api(null, `/api/geocode?q=${encodeURIComponent(query)}`);
        setFound((data || []).filter((r: any) => r && inZambia(r)).slice(0, 5));
      } catch {
        setFound([]);
      } finally {
        setBusy(false);
      }
    }, 450);
  }, [q, near]);

  return (
    <View>
      <Field placeholder="Search a place, e.g. Kabulonga" value={q} onChangeText={setQ} autoCorrect={false} accessibilityLabel="Search a place" />
      {busy ? <ActivityIndicator color={C.green} style={{ marginVertical: 6 }} /> : null}
      {found.map((r, i) => (
        <Pressable key={`${r.lat},${r.lng},${i}`} onPress={() => { onPick({ lat: r.lat, lng: r.lng }, r.label); setQ(""); setFound([]); }}
          accessibilityRole="button" style={{ flexDirection: "row", gap: 10, alignItems: "center", paddingVertical: 10 }}>
          <MapPin size={16} color={C.green} />
          <Txt style={{ flex: 1, fontSize: 14 }} numberOfLines={2}>{r.label}</Txt>
        </Pressable>
      ))}
      {q.trim().length >= 3 && !busy && !found.length ? <Small style={{ marginBottom: 6 }}>No places found. Use your position or {`place the pin by hand`}.</Small> : null}
    </View>
  );
}

export function MyLocationButton({ onPoint, onError }: { onPoint: (p: Point) => void; onError: (m: string) => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={async () => {
        setBusy(true);
        try {
          const p = await myPosition();
          if (!inZambia(p)) onError("Your position seems to be outside Zambia. Search the place instead.");
          else onPoint(p);
        } catch (e: any) {
          onError(e.message || "Couldn't get your position.");
        } finally {
          setBusy(false);
        }
      }}
      style={{ flexDirection: "row", alignItems: "center", gap: 8, alignSelf: "flex-start", backgroundColor: "#fff", borderRadius: 999, borderWidth: 1, borderColor: C.line, paddingHorizontal: 14, height: 38 }}
    >
      {busy ? <ActivityIndicator size="small" color={C.green} /> : <LocateFixed size={16} color={C.green} />}
      <Txt style={{ fontFamily: F.bold, fontSize: 13.5, color: C.green }}>My location</Txt>
    </Pressable>
  );
}
