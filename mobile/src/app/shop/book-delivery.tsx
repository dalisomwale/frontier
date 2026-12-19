// Book Delivery (Buyer 08 + 09): a full-page map to find the delivery point
// (search on top with your live location beside it, satellite view and
// zoom on the side, drag the pin), then who receives it and Confirm
// delivery. The province, district and address come from the pin; only if
// the map can't tell the district is the buyer asked to choose it. The web
// build has no map: a plain form.
import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { api } from "@/lib/api";
import { confirmBooking, useBooking } from "@/lib/booking";
import { useSession } from "@/lib/session";
import { PROVINCES, zambia } from "@/shared";
import { Button, Field, Screen, Small } from "@/ui/kit";
import MapSheet, { HAS_MAP } from "@/ui/MapSheet";
import PointPicker from "@/ui/PointPicker";
import { Point } from "@/ui/place";
import Select from "@/ui/Select";
import { C, F, S } from "@/ui/theme";

type Look = "idle" | "busy" | "done";

export default function BookDelivery() {
  const { accounts } = useSession();
  const me = accounts.buyer || {};
  const { booking } = useBooking();
  const [point, setPoint] = useState<Point | null>(booking?.point || null);
  const [place, setPlace] = useState(booking?.place || "");
  const [area, setArea] = useState({ province: booking?.province || "", district: booking?.district || "" });
  const [look, setLook] = useState<Look>(booking ? "done" : "idle");
  const [who, setWho] = useState({ name: booking?.contact_name || me.full_name || "", phone: booking?.contact_phone || me.phone || "" });
  // After a Confirm with something missing, what is still missing shows (and
  // clears as it is filled in).
  const [checked, setChecked] = useState(false);
  const [note, setNote] = useState("");
  const [chosen, setChosen] = useState(false); // the buyer picked the area themselves
  const seq = useRef(0);

  // What is under the pin: its name, province and district.
  useEffect(() => {
    if (!point) return;
    const mine = ++seq.current;
    const t = setTimeout(async () => {
      setLook("busy");
      try {
        const { data } = await api(null, `/api/geocode/reverse?${new URLSearchParams({ lat: String(point.lat), lng: String(point.lng) })}`);
        if (mine !== seq.current) return;
        if (data) {
          setPlace((p) => p || data.label || "");
          const province = PROVINCES.includes(data.province) ? data.province : "";
          setArea({ province, district: province && data.district && zambia.match(province, data.district) ? data.district : "" });
        }
      } catch {
        // No name for this spot: the pin is still used, the area is asked for.
      }
      if (mine === seq.current) setLook("done");
    }, 350);
    return () => clearTimeout(t);
  }, [point]);

  const moveTo = (p: Point, label = "") => {
    setNote("");
    setPlace(label);
    setChosen(false);
    setPoint(p);
  };

  const areaKnown = Boolean(area.province && area.district);
  const askArea = Boolean(point) && look === "done" && (!areaKnown || chosen);
  const errors = checked ? problems() : {};
  function problems() {
    const e: Record<string, string> = {};
    if (!point) e.point = "Search for the place or tap the map where it should be delivered.";
    else if (look === "done" && !area.province) e.province = "Choose the province.";
    else if (look === "done" && !area.district) e.district = "Choose the district.";
    if (!who.name.trim()) e.name = "Who receives the delivery?";
    if (who.phone.replace(/\D/g, "").length < 9) e.phone = "Add a phone number the driver can call.";
    return e;
  }
  function confirm() {
    setChecked(true);
    if (Object.keys(problems()).length || !point || look !== "done") return;
    const address = place.trim().length >= 3 ? place.trim() : `Map pin ${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}`;
    confirmBooking({
      point, place: address, province: area.province, district: area.district, address,
      contact_name: who.name.trim(), contact_phone: who.phone.trim(), notes: "",
    });
    router.back();
  }

  const areaFields = askArea ? (
    <View>
      <Small style={{ marginBottom: 6 }}>{areaKnown ? "Area" : "We couldn't tell the district from the map. Please choose it."}</Small>
      <View style={st.pair}>
        <View style={{ flex: 1 }}>
          <Select placeholder="Province" title="Province" value={area.province} error={errors.province}
            options={PROVINCES.map((p) => ({ value: p, label: p }))}
            onChange={(v) => { setChosen(true); setArea((x) => ({ province: v, district: zambia.match(v, x.district) ? x.district : "" })); }} />
        </View>
        <View style={{ flex: 1 }}>
          <Select placeholder="District" title="District" value={area.district} disabled={!area.province} error={errors.district}
            options={(area.province ? zambia.list(area.province) : []).map((d) => ({ value: d, label: d }))}
            onChange={(v) => { setChosen(true); setArea((x) => ({ ...x, district: v })); }} />
        </View>
      </View>
    </View>
  ) : null;
  const recipient = (
    <>
      <Text style={st.label}>Recipient</Text>
      <View style={st.pair}>
        <Field placeholder="Full name" accessibilityLabel="Who receives it" value={who.name} onChangeText={(v) => setWho((x) => ({ ...x, name: v }))} error={errors.name} box={{ flex: 1 }} autoComplete="name" />
        <Field placeholder="Phone" accessibilityLabel="Their phone number" value={who.phone} onChangeText={(v) => setWho((x) => ({ ...x, phone: v }))} keyboardType="phone-pad" error={errors.phone} box={{ flex: 1 }} autoComplete="tel" />
      </View>
    </>
  );
  const near = [area.district, area.province].filter(Boolean).join(", ");

  if (!HAS_MAP) {
    return (
      <Screen back="back" title="Book delivery" footer={<Button title="Confirm delivery" onPress={confirm} disabled={look === "busy"} />}>
        <PointPicker value={point} onChange={(p, label) => moveTo(p, label)} near={near} error={errors.point} />
        <View style={{ height: S.md }} />
        {areaFields}
        {recipient}
      </Screen>
    );
  }

  const hint = errors.point || note || (look === "busy" ? "Finding the area…" : point ? `${near ? `${near} · ` : ""}Drag the pin to the exact spot` : "Search for a place or tap the map");
  return (
    <MapSheet point={point} onPoint={(p) => moveTo(p)} onPlace={(p, label) => moveTo(p, label)} onNote={setNote} near={near} sheetHeight={askArea ? 330 : 270}>
      <Text style={st.kicker}>Delivery point</Text>
      <Text style={st.place} numberOfLines={1}>{place || near || "Where should it go?"}</Text>
      <Small style={[{ marginBottom: S.md }, errors.point || note ? { color: C.redText } : null]} numberOfLines={2}>{hint}</Small>
      {areaFields}
      {recipient}
      <Button title="Confirm delivery" onPress={confirm} disabled={look === "busy"} />
    </MapSheet>
  );
}

const st = StyleSheet.create({
  kicker: { fontFamily: F.semibold, fontSize: 12, color: C.muted, letterSpacing: 0.3 },
  place: { fontFamily: F.bold, fontSize: 19, color: C.ink, marginTop: 2, marginBottom: 2 },
  label: { fontFamily: F.semibold, fontSize: 13, color: C.ink, marginBottom: 6, marginTop: 2 },
  pair: { flexDirection: "row", gap: S.sm },
});
