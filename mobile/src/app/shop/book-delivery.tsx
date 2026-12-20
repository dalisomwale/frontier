// Book Delivery (Buyer 08 + 09): a full-page map to find the delivery point
// (search on top with your live location beside it, satellite view and
// zoom on the side, drag the finish flag). As soon as the point is set, the
// map eases out to the road route from the pickup area (green line); a
// pulse spreads from the pickup while deliveries are looked for, and free
// vehicles nearby appear on the map (refreshed while the page is open). A
// pop-up says what is happening; Confirm delivery stays greyed out until a
// delivery is available. The sheet shows the driver, vehicle type and
// delivery amount side by side, then who receives it. The province,
// district and address come from the pin; only if the map can't tell the
// district is the buyer asked to choose it. The web build has no map: a
// plain form.
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { CircleCheck, Radar, TriangleAlert } from "lucide-react-native";
import { router } from "expo-router";
import { api } from "@/lib/api";
import { confirmBooking, getBookingItems, useBooking } from "@/lib/booking";
import { kwacha } from "@/lib/format";
import { useSession } from "@/lib/session";
import { PROVINCES, zambia } from "@/shared";
import { Button, Field, Screen, Small } from "@/ui/kit";
import type { MapVehicle } from "@/ui/FullMap";
import MapSheet, { HAS_MAP } from "@/ui/MapSheet";
import PointPicker from "@/ui/PointPicker";
import { Point } from "@/ui/place";
import Select from "@/ui/Select";
import { C, F, S } from "@/ui/theme";

type Look = "idle" | "busy" | "done";
// The search for deliveries near the pickup, shown for at least this long.
const SEARCH_MS = 2600;
const REFRESH_MS = 15000;
type Plan = { available: boolean; reason?: string | null; transport_total?: number; size_options?: any[]; journeys?: { route: [number, number][] | null; providers: number | null }[] };

export default function BookDelivery() {
  const { accounts } = useSession();
  const me = accounts.buyer || {};
  const { booking } = useBooking();
  const [point, setPoint] = useState<Point | null>(booking?.point || null);
  const [place, setPlace] = useState(booking?.place || "");
  // The plot or house number: the map rarely knows it.
  const [plot, setPlot] = useState("");
  const [area, setArea] = useState({ province: booking?.province || "", district: booking?.district || "" });
  const [look, setLook] = useState<Look>(booking ? "done" : "idle");
  const [who, setWho] = useState({ name: booking?.contact_name || me.full_name || "", phone: booking?.contact_phone || me.phone || "" });
  // After a Confirm with something missing, what is still missing shows (and
  // clears as it is filled in).
  const [checked, setChecked] = useState(false);
  const [note, setNote] = useState("");
  const [chosen, setChosen] = useState(false); // the customer picked the area themselves
  const seq = useRef(0);
  const items = getBookingItems();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [planBusy, setPlanBusy] = useState(false);
  const planSeq = useRef(0);
  const [searching, setSearching] = useState(false);
  const [vehicles, setVehicles] = useState<MapVehicle[]>([]);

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
    setPlan(null);
    setVehicles([]);
    planSeq.current++;
    setPoint(p);
  };

  const areaKnown = Boolean(area.province && area.district);

  // Deliveries for this point: the route from each pickup area, and whether
  // transporters covering it are free now.
  useEffect(() => {
    if (!point || look !== "done" || !areaKnown || !items.length) return;
    const mine = ++planSeq.current;
    const t = setTimeout(async () => {
      setPlanBusy(true);
      try {
        const name = who.name.trim().length >= 2 ? who.name.trim() : "Customer";
        const phone = who.phone.replace(/\D/g, "").length >= 9 ? who.phone.trim() : "0970000000";
        const { data } = await api<Plan>("buyer", "/api/checkout/transport-quote", {
          body: { items, dest_province: area.province, dest_district: area.district, dest_address: place.trim().length >= 3 ? place.trim() : "Map pin", dest_lat: point.lat, dest_lng: point.lng, contact_name: name, contact_phone: phone },
        });
        if (mine === planSeq.current) setPlan(data);
      } catch (e: any) {
        if (mine === planSeq.current) setPlan({ available: false, reason: e.message });
      } finally {
        if (mine === planSeq.current) setPlanBusy(false);
      }
    }, 200);
    return () => clearTimeout(t);
  }, [point, look, area.province, area.district]); // eslint-disable-line react-hooks/exhaustive-deps

  const routes = (plan?.journeys || []).map((j) => j.route).filter((r): r is [number, number][] => Boolean(r && r.length > 1));
  const pickupArea = routes.length ? routes[0][0] : point ? [point.lat, point.lng] : null;
  const pickupKey = pickupArea ? pickupArea.join(",") : "";

  // A delivery is possible: look for free vehicles near the pickup (the
  // pulse on the map), then keep them up to date while the page is open.
  useEffect(() => {
    if (!plan?.available || !pickupArea) return;
    let on = true;
    const [lat, lng] = pickupArea;
    const look = () => api<MapVehicle[]>("buyer", `/api/checkout/transporters?${new URLSearchParams({ lat: String(lat), lng: String(lng) })}`)
      .then(({ data }) => { if (on) setVehicles(data || []); }).catch(() => null);
    setSearching(true); // eslint-disable-line react-hooks/set-state-in-effect
    const started = Date.now();
    look().finally(() => setTimeout(() => { if (on) setSearching(false); }, Math.max(0, SEARCH_MS - (Date.now() - started))));
    const again = setInterval(look, REFRESH_MS);
    return () => { on = false; clearInterval(again); };
  }, [plan?.available, pickupKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const drivers = (plan?.journeys || []).reduce((n, j) => n + (Number(j.providers) || 0), 0);
  const fees = (plan?.size_options || []).filter((o) => o.available).map((o) => Number(o.fee_total)).filter((n) => n > 0);
  const from = fees.length ? Math.min(...fees) : Number(plan?.transport_total) || 0;
  const suggested = (plan?.size_options || []).find((o) => o.key === (plan as any)?.vehicle_size) || (plan?.size_options || []).find((o) => o.available);
  const free = vehicles.length;
  // Confirm is greyed out until a delivery is known to be available.
  const blocked = items.length > 0 && (!point || planBusy || !plan || !plan.available);
  const popup = !point || look !== "done" || !areaKnown || !items.length ? null : planBusy || !plan ? (
    <View style={[st.pop, st.popBusy]}>
      <ActivityIndicator size="small" color={C.green} />
      <Text style={st.popText}>Checking deliveries near the pickup…</Text>
    </View>
  ) : plan.available && searching ? (
    <View style={[st.pop, st.popBusy]} accessibilityLiveRegion="polite">
      <Radar size={22} color={C.green} />
      <View style={{ flex: 1 }}>
        <Text style={st.popTitle}>Searching for deliveries…</Text>
        <Text style={st.popText}>Looking for free vehicles near the pickup.</Text>
      </View>
    </View>
  ) : plan.available ? (
    <View style={[st.pop, st.popGood]} accessibilityLiveRegion="polite">
      <CircleCheck size={22} color="#fff" />
      <View style={{ flex: 1 }}>
        <Text style={[st.popTitle, { color: "#fff" }]}>Delivery available{from ? ` · from ${kwacha(from)}` : ""}</Text>
        <Text style={[st.popText, { color: "rgba(255,255,255,0.9)" }]}>
          {free ? `${free} vehicle${free === 1 ? "" : "s"} free near the pickup. ` : drivers ? `${drivers} transporter${drivers === 1 ? "" : "s"} cover this route. ` : ""}A driver accepts once you pay.
        </Text>
      </View>
    </View>
  ) : (
    <View style={[st.pop, st.popBad]} accessibilityLiveRegion="polite">
      <TriangleAlert size={22} color={C.amberText} />
      <View style={{ flex: 1 }}>
        <Text style={st.popTitle}>No delivery available here yet</Text>
        <Text style={st.popText}>{plan.reason || "No transporters are free for this route right now. Try another point, or choose Self collection."}</Text>
      </View>
    </View>
  );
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
    if (Object.keys(problems()).length || !point || look !== "done" || blocked) return;
    const spot = place.trim().length >= 3 ? place.trim() : `Map pin ${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}`;
    const address = plot.trim() ? `${plot.trim()}, ${spot}` : spot;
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
      <Field label="Plot or house no. (optional)" placeholder="e.g. Plot 1234" value={plot} onChangeText={setPlot} />
      <Text style={st.label}>Recipient</Text>
      <View style={st.pair}>
        <Field placeholder="Full name" accessibilityLabel="Who receives it" value={who.name} onChangeText={(v) => setWho((x) => ({ ...x, name: v }))} error={errors.name} box={{ flex: 1 }} autoComplete="name" />
        <Field placeholder="Phone" accessibilityLabel="Their phone number" value={who.phone} onChangeText={(v) => setWho((x) => ({ ...x, phone: v }))} keyboardType="phone-pad" error={errors.phone} box={{ flex: 1 }} autoComplete="tel" />
      </View>
    </>
  );
  const near = [area.district, area.province].filter(Boolean).join(", ");
  // Driver, vehicle type and amount, side by side.
  const trip = plan?.available && !planBusy ? (
    <View style={st.trip} accessibilityLiveRegion="polite">
      <View style={st.tripCell}>
        <Text style={st.tripKey}>Driver</Text>
        <Text style={st.tripVal} numberOfLines={1}>{searching ? "Searching…" : free || drivers ? `${free || drivers} nearby` : "On payment"}</Text>
      </View>
      <View style={st.tripSep} />
      <View style={st.tripCell}>
        <Text style={st.tripKey}>Vehicle type</Text>
        <Text style={st.tripVal} numberOfLines={1}>{suggested?.label || "—"}</Text>
      </View>
      <View style={st.tripSep} />
      <View style={st.tripCell}>
        <Text style={st.tripKey}>Delivery</Text>
        <Text style={[st.tripVal, { color: C.green }]} numberOfLines={1}>{from ? kwacha(from) : "—"}</Text>
      </View>
    </View>
  ) : null;

  if (!HAS_MAP) {
    return (
      <Screen back="back" title="Book delivery" footer={<Button title="Confirm delivery" onPress={confirm} disabled={look === "busy" || blocked} />}>
        <PointPicker value={point} onChange={(p, label) => moveTo(p, label)} near={near} error={errors.point} />
        <View style={{ height: S.md }} />
        {popup ? <View style={{ marginBottom: S.md }}>{popup}</View> : null}
        {trip}
        {areaFields}
        {recipient}
      </Screen>
    );
  }

  const hint = errors.point || note || (look === "busy" ? "Finding the area…" : point ? `${near ? `${near} · ` : ""}Drag the pin to the exact spot` : "Search for a place or tap the map");
  return (
    <MapSheet point={point} onPoint={(p) => moveTo(p)} onPlace={(p, label) => moveTo(p, label)} onNote={setNote} near={near} sheetHeight={(askArea ? 330 : 270) + (trip ? 70 : 0) + 84}
      routes={routes} popup={popup} flag searching={searching} vehicles={vehicles}>
      <Text style={st.kicker}>Delivery point</Text>
      <Text style={st.place} numberOfLines={1}>{place || near || "Where should it go?"}</Text>
      <Small style={[{ marginBottom: S.md }, errors.point || note ? { color: C.redText } : null]} numberOfLines={2}>{hint}</Small>
      {trip}
      {areaFields}
      {recipient}
      <Button title="Confirm delivery" onPress={confirm} disabled={look === "busy" || blocked} />
    </MapSheet>
  );
}

const st = StyleSheet.create({
  kicker: { fontFamily: F.semibold, fontSize: 12, color: C.muted, letterSpacing: 0.3 },
  place: { fontFamily: F.bold, fontSize: 19, color: C.ink, marginTop: 2, marginBottom: 2 },
  label: { fontFamily: F.semibold, fontSize: 13, color: C.ink, marginBottom: 6, marginTop: 2 },
  pair: { flexDirection: "row", gap: S.sm },
  pop: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 18, paddingVertical: 12, paddingHorizontal: 14, shadowColor: "#0F1A12", shadowOpacity: 0.15, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 6 },
  popBusy: { backgroundColor: "#fff" },
  popGood: { backgroundColor: C.green },
  popBad: { backgroundColor: "#FEF3C7" },
  popTitle: { fontFamily: F.bold, fontSize: 14.5, color: C.ink },
  popText: { fontFamily: F.regular, fontSize: 12.5, lineHeight: 17, color: C.text, marginTop: 1 },
  trip: { flexDirection: "row", alignItems: "center", backgroundColor: C.fill, borderRadius: 16, paddingVertical: 10, marginBottom: S.md },
  tripCell: { flex: 1, paddingHorizontal: 10, alignItems: "center" },
  tripSep: { width: StyleSheet.hairlineWidth, alignSelf: "stretch", backgroundColor: C.faint, marginVertical: 4 },
  tripKey: { fontFamily: F.regular, fontSize: 11.5, color: C.muted },
  tripVal: { fontFamily: F.bold, fontSize: 14, color: C.ink, marginTop: 2 },
});
