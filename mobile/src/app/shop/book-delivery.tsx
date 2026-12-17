// Book Delivery (Buyer 08 + 09): a full-page map to find the delivery point
// (search on top, drag the pin), the delivery details in a card at the
// bottom, Confirm delivery, and Self collection on the side to go back to the
// checkout without delivery. The web build has no map: a plain form.
import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Store } from "lucide-react-native";
import { api } from "@/lib/api";
import { confirmBooking, setMode, useBooking } from "@/lib/booking";
import { useSession } from "@/lib/session";
import { PROVINCES, zambia } from "@/shared";
import { Button, Field, Screen, Small } from "@/ui/kit";
import MapSheet, { HAS_MAP } from "@/ui/MapSheet";
import PointPicker from "@/ui/PointPicker";
import { MyLocationButton, Point } from "@/ui/place";
import Select from "@/ui/Select";
import { C, F, S } from "@/ui/theme";

export default function BookDelivery() {
  const { accounts } = useSession();
  const me = accounts.buyer || {};
  const { booking } = useBooking();
  const [point, setPoint] = useState<Point | null>(booking?.point || null);
  const [place, setPlace] = useState(booking?.place || "");
  const [f, setF] = useState({
    province: booking?.province || "",
    district: booking?.district || "",
    address: booking?.address || "",
    contact_name: booking?.contact_name || me.full_name || "",
    contact_phone: booking?.contact_phone || me.phone || "",
    notes: booking?.notes || "",
  });
  // After a Confirm with something missing, what is still missing shows (and
  // clears as it is filled in).
  const [checked, setChecked] = useState(false);
  const [note, setNote] = useState("");
  // The province / district / address the person chose themselves are kept;
  // the ones filled from the map follow the pin.
  const typed = useRef({ area: Boolean(booking), address: Boolean(booking) });
  const seq = useRef(0);
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));

  // What is under the pin: the name on the card, and the area for the form.
  useEffect(() => {
    if (!point) return;
    const mine = ++seq.current;
    const t = setTimeout(async () => {
      try {
        const { data } = await api(null, `/api/geocode/reverse?${new URLSearchParams({ lat: String(point.lat), lng: String(point.lng) })}`);
        if (mine !== seq.current || !data) return;
        setPlace((p) => p || data.label || "");
        setF((x) => {
          const next = { ...x };
          if (!typed.current.area && data.province) {
            next.province = data.province;
            next.district = data.district && zambia.match(data.province, data.district) ? data.district : "";
          }
          if (!typed.current.address && !x.address && data.label) next.address = data.label;
          return next;
        });
      } catch {
        // No name for this spot: the pin is still used.
      }
    }, 350);
    return () => clearTimeout(t);
  }, [point]);

  const moveTo = (p: Point, label = "") => {
    setNote("");
    setPlace(label);
    if (label && !typed.current.address) set("address", label);
    setPoint(p);
  };

  const errors = checked ? problems() : {};
  function problems() {
    const e: Record<string, string> = {};
    if (!point) e.point = "Search for the place or tap the map where it should be delivered.";
    if (!f.province) e.province = "Choose the province.";
    if (!f.district) e.district = "Choose the district.";
    if (f.address.trim().length < 3) e.address = "Add the address or directions for the driver.";
    if (!f.contact_name.trim()) e.contact_name = "Who receives the delivery?";
    if (f.contact_phone.replace(/\D/g, "").length < 9) e.contact_phone = "Add a phone number the driver can call.";
    return e;
  }
  function confirm() {
    setChecked(true);
    if (Object.keys(problems()).length || !point) return;
    confirmBooking({ point, place: place || f.address.trim(), ...f, address: f.address.trim(), contact_name: f.contact_name.trim(), contact_phone: f.contact_phone.trim(), notes: f.notes.trim() });
    router.back();
  }

  function selfCollect() {
    setMode("collect");
    router.back();
  }

  const near = [f.district, f.province].filter(Boolean).join(", ");
  const details = (
    <>
      <View style={st.pair}>
        <View style={{ flex: 1 }}>
          <Select placeholder="Province" title="Province" value={f.province} error={errors.province}
            options={PROVINCES.map((p) => ({ value: p, label: p }))}
            onChange={(v) => { typed.current.area = true; setF((x) => ({ ...x, province: v, district: zambia.match(v, x.district) ? x.district : "" })); }} />
        </View>
        <View style={{ flex: 1 }}>
          <Select placeholder="District" title="District" value={f.district} disabled={!f.province} error={errors.district}
            options={(f.province ? zambia.list(f.province) : []).map((d) => ({ value: d, label: d }))}
            onChange={(v) => { typed.current.area = true; set("district", v); }} />
        </View>
      </View>
      <Field placeholder="Address or directions" value={f.address} onChangeText={(v) => { typed.current.address = true; set("address", v); }} error={errors.address} />
      <View style={st.pair}>
        <Field placeholder="Who receives it" value={f.contact_name} onChangeText={(v) => set("contact_name", v)} error={errors.contact_name} box={{ flex: 1 }} />
        <Field placeholder="Their phone" value={f.contact_phone} onChangeText={(v) => set("contact_phone", v)} keyboardType="phone-pad" error={errors.contact_phone} box={{ flex: 1 }} />
      </View>
      <Field placeholder="Notes for the driver (optional)" value={f.notes} onChangeText={(v) => set("notes", v)} />
    </>
  );
  const selfButton = (
    <Pressable onPress={selfCollect} accessibilityRole="button" accessibilityLabel="Self collection: go back to checkout without delivery" style={[st.side, st.shadow]}>
      <Store size={16} color={C.green} />
      <Text style={st.sideText}>Self collection</Text>
    </Pressable>
  );

  if (!HAS_MAP) {
    return (
      <Screen back="back" title="Book delivery" right={selfButton} footer={<Button title="Confirm delivery" onPress={confirm} />}>
        <PointPicker value={point} onChange={(p, label) => moveTo(p, label)} near={near} error={errors.point} />
        <View style={{ height: S.md }} />
        {details}
      </Screen>
    );
  }

  const hint = errors.point || note || (point ? "Drag the pin to the exact spot" : "Search for a place or tap the map");
  return (
    <MapSheet point={point} onPoint={(p) => moveTo(p)} onPlace={(p, label) => moveTo(p, label)} near={near} side={selfButton} sheetHeight={420}>
      <Text style={st.kicker}>Delivery point</Text>
      <Text style={st.place} numberOfLines={1}>{place || near || "Where should it go?"}</Text>
      <Small style={[{ marginBottom: S.md }, errors.point || note ? { color: C.redText } : null]}>{hint}</Small>
      <View style={{ marginBottom: S.md }}><MyLocationButton onPoint={(p) => moveTo(p)} onError={setNote} /></View>
      {details}
      <Button title="Confirm delivery" onPress={confirm} />
    </MapSheet>
  );
}

const st = StyleSheet.create({
  kicker: { fontFamily: F.semibold, fontSize: 12.5, color: C.muted },
  place: { fontFamily: F.bold, fontSize: 20, color: C.ink, marginTop: 2, marginBottom: 2 },
  pair: { flexDirection: "row", gap: S.sm },
  side: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#fff", borderRadius: 999, paddingHorizontal: 14, height: 40, borderWidth: 1, borderColor: C.line },
  sideText: { fontFamily: F.semibold, fontSize: 13.5, color: C.green },
  shadow: { shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
});
