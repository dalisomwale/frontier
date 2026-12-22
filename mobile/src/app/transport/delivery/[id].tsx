// Transport 02 Delivery: a big map with the driver (their vehicle), the
// pickup (a shop) and the destination (a flag), and the fastest way to where
// they're going next with live traffic (worked out again on the server as
// they drive). Under it a slim 4-step bar (pickup, collect, drive, hand over)
// and one big button for the next step: record the collection, start, mark
// arrival, then confirm the delivery with the customer's code. Shares the
// phone's position from accepting until delivered while this screen is open.
import { useCallback, useEffect, useRef, useState } from "react";
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Location from "expo-location";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { Check, ChevronLeft, Clock, Flag, MapPin, Navigation, MessageCircle, Package, PackageMinus, Phone, Store, TriangleAlert, Truck } from "lucide-react-native";
import { api, ApiError, appendFile } from "@/lib/api";
import { kwacha } from "@/lib/format";
import { duration, headline, useProvider } from "@/lib/transport";
import { Button, CodeBoxes, ErrorNote, Field, H1, H2, HeroIcon, Label, Loading, Note, Options, Small, Stat, StepBar, Txt, Wash } from "@/ui/kit";
import PhotoSlots, { Photo } from "@/ui/PhotoSlots";
import RouteMap from "@/ui/RouteMap";
import { C, F, R, S } from "@/ui/theme";

const COMMENTS: [string, string, React.ReactNode][] = [
  ["ok", "All good", <Check key="ok" size={24} color={C.green} />],
  ["unwell", "Unwell or damaged", <TriangleAlert key="unwell" size={24} color={C.orange} />],
  ["short", "Not all delivered", <PackageMinus key="short" size={24} color={C.orange} />],
  ["other", "Other", <MessageCircle key="other" size={24} color={C.muted} />],
];
const STEPS = [
  { label: "Pickup", icon: (c: string) => <Store size={14} color={c} /> },
  { label: "Collect", icon: (c: string) => <Package size={14} color={c} /> },
  { label: "Drive", icon: (c: string) => <Truck size={14} color={c} /> },
  { label: "Hand over", icon: (c: string) => <Flag size={14} color={c} /> },
];
// Which of the 4 steps a delivery is on.
const stepOf = (status: string, canCollect: boolean) =>
  ["provider_accepted", "vehicle_selected"].includes(status) ? 0
    : status === "awaiting_collection" ? (canCollect ? 1 : 0)
      : status === "collection_submitted" ? 1
        : ["collection_confirmed", "in_transit"].includes(status) ? 2 : 3;

export default function Delivery() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const { height: screenH } = useWindowDimensions();
  const { driver } = useProvider();
  const [d, setD] = useState<any>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [comment, setComment] = useState("ok");
  const [details, setDetails] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sharing, setSharing] = useState<"off" | "on" | "denied">("off");
  const [me, setMe] = useState<{ lat: number; lng: number } | null>(null);
  const [live, setLive] = useState<any>(null);
  const lastSent = useRef(0);

  const loaded = useRef(false);
  const load = useCallback(async () => {
    try {
      const data = (await api("transport", `/api/transport/bookings/${id}`)).data;
      setD(data);
      setLive(data?.tracking?.live || null);
      loaded.current = true;
    } catch (e: any) {
      // A refresh that fails keeps what's shown; only a first load shows the error.
      if (!loaded.current) setError(e.message);
    }
  }, [id]);
  useFocusEffect(useCallback(() => {
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, [load]));

  // Share the position while the delivery is under way and this screen is open.
  const canShare = Boolean(d?.can?.share_location);

  // The fastest way from here to where they're going next: asked again every
  // 15 seconds (the server works it out again when they leave the route, or
  // traffic may have changed).
  useEffect(() => {
    if (!canShare) return;
    const t = setInterval(() => {
      api("transport", `/api/transport/bookings/${id}/route`).then((r) => r.data && setLive(r.data)).catch(() => null);
    }, 15000);
    return () => clearInterval(t);
  }, [canShare, id]);
  useEffect(() => {
    if (!canShare || Platform.OS === "web") return;
    let sub: Location.LocationSubscription | null = null;
    let stopped = false;
    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") { setSharing("denied"); return; }
      if (stopped) return;
      setSharing("on");
      activateKeepAwakeAsync("delivery").catch(() => null);
      sub = await Location.watchPositionAsync({ accuracy: Location.Accuracy.High, timeInterval: 15000, distanceInterval: 30 }, (pos) => {
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setMe(p);
        if (Date.now() - lastSent.current < 15000) return;
        const first = !lastSent.current;
        lastSent.current = Date.now();
        api("transport", `/api/transport/bookings/${id}/location`, {
          body: { ...p, accuracy: pos.coords.accuracy, speed: pos.coords.speed, heading: pos.coords.heading, recorded_at: new Date(pos.timestamp).toISOString() },
        }).then(() => {
          // The first position: the route can start from here straight away.
          if (first) api("transport", `/api/transport/bookings/${id}/route`).then((r) => r.data && setLive(r.data)).catch(() => null);
        }).catch(() => null);
      });
    })();
    return () => { stopped = true; sub?.remove(); deactivateKeepAwake("delivery"); setSharing("off"); };
  }, [canShare, id]);

  async function here() {
    try {
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      return { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy, recorded_at: new Date(pos.timestamp).toISOString() };
    } catch {
      return {};
    }
  }

  async function step(path: string, body: any, form = false) {
    setBusy(true);
    setError("");
    setErrors({});
    try {
      await api("transport", `/api/transport/bookings/${id}/${path}`, { body, form });
      setPhotos([]);
      setCode("");
      await load();
    } catch (e) {
      const err = e as ApiError;
      // The connection dropped: it may still have gone through (the page
      // then moves on to the next step by itself).
      if (err.status === 0) await load();
      setErrors(err.errors || {});
      setError(Object.keys(err.errors || {}).length ? "Please check the highlighted fields." : err.message);
    } finally {
      setBusy(false);
    }
  }

  async function deliver() {
    const form = new FormData();
    form.append("code", code.trim());
    form.append("comment", comment);
    if (comment !== "ok") form.append("details", details.trim());
    const p = await here();
    Object.entries(p).forEach(([k, v]) => form.append(k, String(v)));
    for (const ph of photos) await appendFile(form, "images", ph);
    await step("delivery", form, true);
  }

  if (!d) return <View style={{ flex: 1, backgroundColor: C.page, paddingTop: insets.top + 12, paddingHorizontal: S.gutter }}>{error ? <ErrorNote message={error} onRetry={load} /> : <Loading />}</View>;

  const beforeStart = ["provider_accepted", "vehicle_selected", "awaiting_collection", "collection_submitted", "collection_confirmed"].includes(d.status);
  const target = beforeStart ? d.pickup : d.destination;
  // Turn-by-turn in Google Maps (the app if installed) from where they are.
  const directions = (p: { lat: number; lng: number }) =>
    Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}&travelmode=driving&dir_action=navigate`).catch(() => null);
  const call = (phone?: string) => phone && Linking.openURL(`tel:${phone.replace(/[^\d+]/g, "")}`).catch(() => null);
  const route = `${d.pickup?.district || d.from_area || ""} → ${d.destination?.district || d.to_area || ""}`;

  // Transport 08 Delivery complete.
  if (["delivery_submitted", "awaiting_confirmation", "completed"].includes(d.status)) {
    const done = () => (router.canGoBack() ? router.back() : router.replace("/transport/deliveries"));
    return (
      <View style={{ flex: 1, backgroundColor: C.page, paddingTop: insets.top, paddingBottom: insets.bottom + S.md, paddingHorizontal: S.gutter }}>
        <Wash />
        <ScrollView contentContainerStyle={{ flexGrow: 1 }}>
          <View style={{ alignItems: "center", paddingTop: 96 }}>
            <HeroIcon tone="green"><Check size={40} color="#fff" strokeWidth={2.5} /></HeroIcon>
            <View style={{ marginTop: S.xl }}><H1 center style={{ fontSize: 30, lineHeight: 36 }}>Delivered</H1></View>
            <Small style={{ marginTop: 4, fontSize: 14, color: C.text, textAlign: "center" }}>{route}</Small>
          </View>
          <View style={{ flexDirection: "row", gap: 12, marginTop: 64 }}>
            {!driver && d.provider_earning != null ? <Stat dark label="You earn" value={kwacha(d.provider_earning)} /> : null}
            <Stat label="Customer rating" value={d.rating ? Number(d.rating.stars).toFixed(1) : "–"} />
          </View>
          {d.status !== "completed" ? <Small style={{ marginTop: S.md, textAlign: "center" }}>Waiting for the customer to confirm everything is fine.</Small> : null}
          {d.rating?.feedback ? <Small style={{ marginTop: S.md, textAlign: "center" }}>“{d.rating.feedback}”</Small> : null}
          <Small style={{ marginTop: S.md, textAlign: "center" }}>{d.reference} · {d.cargo_summary}</Small>
        </ScrollView>
        <Button title="Done" onPress={done} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: C.page }}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + S.xxl }} keyboardShouldPersistTaps="handled">
        {/* The whole trip, pickup to customer (green), and the live way to
            the next stop (blue). */}
        <RouteMap from={d.pickup?.lat ? d.pickup : null} to={d.destination?.lat ? d.destination : null}
          journey={d.tracking?.route || null} route={live?.geometry || null} live={Boolean(live?.geometry)} traffic me={me || d.tracking?.last}
          vehicle={d.vehicle?.art} height={Math.max(360, Math.round(screenH * 0.58))} />
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/transport/deliveries"))} accessibilityRole="button" accessibilityLabel="Back"
          style={[st.round, { top: insets.top + 8, left: S.gutter }]}>
          <ChevronLeft size={22} color={C.ink} />
        </Pressable>
        {live?.minutes ? (
          <View style={[st.eta, { top: insets.top + 8 }]} accessibilityLabel={`${duration(live.minutes)} to ${live.target === "pickup" ? "the pickup" : "the customer"}`}>
            <Clock size={16} color={C.green} />
            <Text style={st.etaText}>{duration(live.minutes)}</Text>
            <Text style={st.etaKm}>{live.km} km</Text>
          </View>
        ) : null}

        <View style={{ paddingHorizontal: S.gutter, paddingTop: S.xl }}>
          <H1>{beforeStart ? "To pickup" : headline(d.status)}</H1>
          <Small style={{ marginTop: 4 }}>
            {beforeStart ? `Pickup: ${d.pickup?.district || d.pickup?.address || ""}` : `${d.destination?.district || d.destination?.address || ""}${d.duration_min ? ` · ${duration(d.duration_min)}` : ""}`}
          </Small>
          <View style={{ marginTop: S.md, marginBottom: S.xs }}><StepBar steps={STEPS} current={stepOf(d.status, Boolean(d.can?.collect))} /></View>

          {target?.lat ? (
            <Button title={beforeStart ? "Directions to the pickup" : "Directions to the customer"} variant="outline" icon={<Navigation size={18} color={C.green} />}
              style={{ marginTop: S.sm }} onPress={() => directions(target)} />
          ) : null}

          {error ? <ErrorNote message={error} /> : null}
          {d.on_hold ? <Note tone="warn">Frontier has put this delivery on hold. Wait for their call.</Note> : null}
          {sharing === "denied" ? <Note tone="warn">Allow location access so Frontier and the customer can follow the delivery.</Note> : null}

          {/* The next step */}
          {d.can?.collect ? <Button title="I’ve loaded the goods" icon={<Package size={18} color="#fff" />} style={{ marginTop: S.md }} onPress={() => router.push(`/transport/collection/${id}`)} /> : null}
          {d.status === "collection_submitted" ? (
            <View style={st.wait}><Clock size={18} color={C.amberText} /><Txt style={{ flex: 1, color: C.amberText }}>Waiting for the seller to confirm</Txt></View>
          ) : null}
          {d.can?.start ? <Button title="Start driving" icon={<Truck size={18} color="#fff" />} loading={busy} style={{ marginTop: S.md }} onPress={async () => step("start", await here())} /> : null}
          {d.can?.arrive ? <Button title="I’ve arrived" icon={<MapPin size={18} color="#fff" />} loading={busy} style={{ marginTop: S.md }} onPress={async () => step("arrive", await here())} /> : null}
          {d.can?.deliver ? (
            <View style={{ marginTop: S.xl }}>
              <Label style={{ marginBottom: 4, textAlign: "center", fontSize: 15 }}>Customer’s code</Label>
              <Small style={{ marginBottom: S.md, textAlign: "center" }}>Ask the customer after they check the goods</Small>
              <CodeBoxes value={code} onChange={setCode} error={errors.code} label="Customer’s 4-digit delivery code" />
              <Label style={{ marginTop: S.xl, marginBottom: 8 }}>How were the goods?</Label>
              <Options options={COMMENTS.slice(0, 2)} value={comment} onChange={setComment} />
              <View style={{ height: 8 }} />
              <Options options={COMMENTS.slice(2)} value={comment} onChange={setComment} />
              {comment !== "ok" ? <Field placeholder="What isn't right?" value={details} onChangeText={setDetails} multiline error={errors.details} box={{ marginTop: S.md }} /> : null}
              <Label style={{ marginTop: S.lg, marginBottom: 8 }}>Photos (optional)</Label>
              <PhotoSlots photos={photos} onChange={setPhotos} error={errors.images} />
              <Button title="Delivered" icon={<Check size={18} color="#fff" />} loading={busy} disabled={code.length < 4} style={{ marginTop: S.lg }} onPress={deliver} />
            </View>
          ) : null}

          {/* Details */}
          <View style={{ marginTop: S.lg }}>
            <Person icon={<Store size={22} color={C.green} />} name={d.pickup?.label || "Seller"} place={`Seller · ${d.pickup?.place || d.pickup?.address || ""}`} phone={d.pickup?.phone} onCall={call} />
            <Person icon={<Flag size={22} color={C.green} />} name={d.destination?.contact_name || "Customer"} place={`Deliver to · ${d.destination?.place || d.destination?.address || ""}`} phone={d.destination?.contact_phone} onCall={call} note={d.destination?.notes} />
          </View>
          <H2 style={{ marginTop: S.lg, marginBottom: 4 }}>The product</H2>
          <Txt>{d.cargo_summary}</Txt>
          {(d.orders || []).map((o: any) => <Small key={o.id}>{o.reference} · {o.title} · {o.units}</Small>)}
          <View style={st.facts}>
            {d.vehicle ? <Fact label="Vehicle" value={`${d.vehicle.registration} · ${d.vehicle_size_label || ""}`} /> : null}
            {d.driver && !driver ? <Fact label="Driver" value={d.driver.name} /> : null}
            {d.distance_km ? <Fact label="Distance" value={`${Math.round(d.distance_km)} km`} /> : null}
            {!driver && d.provider_earning != null ? <Fact label="You earn" value={kwacha(d.provider_earning)} /> : null}
            <Fact label="Reference" value={d.reference} />
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

function Person({ icon, name, place, phone, note, onCall }: { icon: React.ReactNode; name?: string; place?: string; phone?: string; note?: string; onCall: (p?: string) => void }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 }}>
      <View style={{ width: 28, alignItems: "center" }}>{icon}</View>
      <View style={{ flex: 1 }}>
        {name ? <Txt style={{ fontFamily: F.bold }}>{name}</Txt> : null}
        {place ? <Small>{place}</Small> : null}
        {note ? <Small>Note: {note}</Small> : null}
      </View>
      {phone ? (
        <Pressable onPress={() => onCall(phone)} accessibilityRole="button" accessibilityLabel={`Call ${name || phone}`} style={({ pressed }) => [st.call, pressed && { opacity: 0.85 }]}>
          <Phone size={17} color={C.green} /><Text style={st.callText}>Call</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 9, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line }}>
      <Small>{label}</Small>
      <Text style={{ fontFamily: F.semibold, fontSize: 14, color: C.ink }}>{value}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  round: { position: "absolute", width: 44, height: 44, borderRadius: 22, backgroundColor: "#fff", alignItems: "center", justifyContent: "center", shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
  eta: { position: "absolute", right: S.gutter, height: 44, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, borderRadius: 22, backgroundColor: "#fff", shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
  etaText: { fontFamily: F.heavy, fontSize: 16, color: C.green },
  etaKm: { fontFamily: F.semibold, fontSize: 13, color: C.muted },
  call: { flexDirection: "row", alignItems: "center", gap: 6, height: 42, paddingHorizontal: 16, borderRadius: 21, backgroundColor: C.greenSoft },
  callText: { fontFamily: F.bold, fontSize: 14, color: C.green },
  wait: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#FEF7E0", borderRadius: R.md, padding: 14, marginTop: S.md },
  facts: { marginTop: S.lg, backgroundColor: "transparent", borderRadius: R.md },
});
