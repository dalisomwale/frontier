// Shared by the map pickers: search a place by name, and use the phone's
// own position. Both give a point in Zambia.
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Keyboard, Pressable, TextInput, TextInputInstance, View } from "react-native";
import * as Location from "expo-location";
import { MapPin, Search, X } from "lucide-react-native";
import { api } from "@/lib/api";
import { currentPosition } from "@/lib/position";
import { Field, Small, Txt } from "./kit";
import { C, F } from "./theme";

export type Point = { lat: number; lng: number };
export const inZambia = (p: Point) => p.lat >= -18.3 && p.lat <= -8 && p.lng >= 21.8 && p.lng <= 33.9;
export const LUSAKA: Point = { lat: -15.4167, lng: 28.2833 };

export async function myPosition(): Promise<Point> {
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== "granted") throw new Error("Allow location access to use your position.");
  const pos = await currentPosition(20_000);
  if (!pos) throw new Error("Your phone couldn't work out where it is. Turn on location, or place the pin on the map.");
  return { lat: pos.coords.latitude, lng: pos.coords.longitude };
}

type Found = { label: string; name?: string; lat: number | null; lng: number | null; place_id?: string; approx?: boolean; found?: string };
// One search session per place picked: Google bills the typing and the pick together.
const newSession = () => `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;

// Suggestions while typing, near the map's pin (focus). When the quick
// suggestions find nothing, a deeper search runs once the typing pauses,
// in the district and province of the form (near).
// compact: the slim bar over a full-screen map; onFocusChange tells it when
// the person is typing (the map's sheet steps aside for the results).
export function PlaceSearch({ near, focus, onPick, compact, onFocusChange }: {
  near?: string; focus?: Point | null; onPick: (p: Point, label: string) => void; compact?: boolean; onFocusChange?: (typing: boolean) => void;
}) {
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState<Found[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seq = useRef(0);
  const session = useRef(newSession());
  const input = useRef<TextInputInstance>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const ask = async (text: string, deep: boolean) => {
    const mine = ++seq.current;
    const at = focus && inZambia(focus) ? focus : LUSAKA;
    const params = new URLSearchParams({ q: text, mode: "suggest", session: session.current, lat: String(at.lat), lng: String(at.lng) });
    if (deep) {
      params.set("deep", "1");
      if (near) params.set("area", near);
    }
    setBusy(true);
    let rows: Found[] = [];
    try {
      const { data } = await api(null, `/api/geocode?${params}`);
      rows = ((data || []) as Found[]).filter((r) => r && r.label && (r.place_id || (r.lat != null && r.lng != null && inZambia(r as Point)))).slice(0, 6);
    } catch {
      rows = [];
    }
    if (mine !== seq.current) return;
    setFound(rows);
    setBusy(false);
    if (!rows.length && !deep && text.replace(/[^a-z0-9]/gi, "").length >= 4) timer.current = setTimeout(() => ask(text, true), 700);
  };

  const type = (value: string) => {
    setQ(value);
    if (timer.current) clearTimeout(timer.current);
    seq.current++;
    const text = value.trim();
    if (text.length < 3) { setFound([]); setBusy(false); return; }
    timer.current = setTimeout(() => ask(text, false), 300);
  };

  const pick = async (r: Found) => {
    const label = r.name || r.label;
    // Chosen: the keyboard goes, so the map shows.
    input.current?.blur();
    Keyboard.dismiss();
    onFocusChange?.(false);
    seq.current++;
    setQ("");
    setFound([]);
    let point: Point | null = r.lat != null && r.lng != null ? { lat: r.lat, lng: r.lng } : null;
    if (!point && r.place_id) {
      const used = session.current;
      session.current = newSession();
      setBusy(true);
      try {
        const { data } = await api(null, `/api/geocode/place?${new URLSearchParams({ id: r.place_id, session: used })}`);
        if (data && inZambia(data)) point = { lat: data.lat, lng: data.lng };
      } catch {
        point = null;
      }
      setBusy(false);
    }
    if (point) onPick(point, label);
  };

  const done = q.trim().length >= 3 && !busy;
  return (
    <View>
      {compact ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, height: 44, paddingHorizontal: 12 }}>
          <Search size={17} color={C.muted} />
          <TextInput
            ref={input}
            placeholder="Search a place, e.g. Kabulonga"
            placeholderTextColor={C.faint}
            value={q}
            onChangeText={type}
            autoCorrect={false}
            accessibilityLabel="Search a place"
            returnKeyType="search"
            onFocus={() => onFocusChange?.(true)}
            onBlur={() => onFocusChange?.(false)}
            onSubmitEditing={() => { if (found[0]) pick(found[0]); }}
            style={{ flex: 1, height: "100%", fontFamily: F.regular, fontSize: 14.5, color: C.ink }}
          />
          {q ? <Pressable onPress={() => type("")} hitSlop={8} accessibilityLabel="Clear search"><X size={15} color={C.muted} /></Pressable> : null}
        </View>
      ) : (
        <Field ref={input} placeholder="Search a place, e.g. Kabulonga" value={q} onChangeText={type} autoCorrect={false} accessibilityLabel="Search a place"
          returnKeyType="search" onSubmitEditing={() => { Keyboard.dismiss(); if (found[0]) pick(found[0]); }} />
      )}
      {busy ? <ActivityIndicator color={C.green} style={{ marginVertical: 6 }} /> : null}
      {found.map((r, i) => (
        <Pressable key={`${r.place_id || `${r.lat},${r.lng}`},${i}`} onPress={() => pick(r)}
          accessibilityRole="button" style={{ flexDirection: "row", gap: 10, alignItems: "center", paddingVertical: 9, paddingHorizontal: compact ? 12 : 0 }}>
          <MapPin size={16} color={C.green} />
          <View style={{ flex: 1 }}>
            <Txt style={{ fontSize: 14, fontFamily: F.semibold }} numberOfLines={1}>{r.name || r.label}</Txt>
            <Small numberOfLines={1}>{r.approx && r.found ? `Closest match: ${r.found}` : r.label}</Small>
          </View>
        </Pressable>
      ))}
      {done && !found.length ? <Small style={{ marginBottom: 6, paddingHorizontal: compact ? 12 : 0, paddingBottom: compact ? 6 : 0 }}>No places found. Use your position or place the pin by hand.</Small> : null}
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
      {busy ? <ActivityIndicator size="small" color={C.green} /> : <MapPin size={16} color={C.green} />}
      <Txt style={{ fontFamily: F.bold, fontSize: 13.5, color: C.green }}>My location</Txt>
    </Pressable>
  );
}
