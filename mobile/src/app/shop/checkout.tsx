// 06 Checkout, in numbered steps: 1 your order and its total, 2 Delivery
// and collection (Book Delivery or Self collection), 3 payment methods
// (Airtel, MTN, Zamtel, card: whatever is switched on), then Pay.
// Book Delivery opens the delivery page (map, details, Confirm delivery);
// back here, the delivery is summed up (pickup, destination, distance and
// time, driver, vehicle) and priced by vehicle type.
import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Clock, Flag, MapPin, Pencil, Truck, UserRound } from "lucide-react-native";
import { api, ApiError, fileUrl } from "@/lib/api";
import { setBookingItems, setMode, useBooking } from "@/lib/booking";
import { Line, Quote, useCart } from "@/lib/cart";
import { kwacha } from "@/lib/format";
import { useSession } from "@/lib/session";
import { Button, ErrorNote, Field, Grad, Loading, Note, Screen, Small, Thumb, UnderlineTabs } from "@/ui/kit";
import { PAY_NAMES, PayLogo } from "@/ui/PayTiles";
import VehicleIcon from "@/ui/VehicleIcon";
import { C, F, S } from "@/ui/theme";

const OPERATOR: Record<string, string> = { airtel: "Airtel", mtn: "MTN", zamtel: "Zamtel" };

export default function Checkout() {
  const params = useLocalSearchParams<{ only?: string }>();
  const cart = useCart();
  const { accounts } = useSession();
  const me = accounts.buyer;
  // "Buy now" checks out one listing on its own; otherwise the whole cart.
  const lines: Line[] = useMemo(() => {
    try { return params.only ? JSON.parse(params.only) : cart.lines; } catch { return cart.lines; }
  }, [params.only, cart.lines]);

  const [q, setQ] = useState<Quote | null>(null);
  const [loadError, setLoadError] = useState("");
  const { booking, mode } = useBooking();
  const [pay, setPay] = useState<string | null>(null); // airtel | mtn | zamtel | card
  const [payPhone, setPayPhone] = useState(me?.phone || "");
  const [plan, setPlan] = useState<any>(null);
  const [planBusy, setPlanBusy] = useState(false);
  const [size, setSize] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const planSeq = useRef(0);
  // After signing in, come back to the same checkout ("Buy now" keeps its one item).
  const here = params.only ? `/shop/checkout?only=${encodeURIComponent(params.only)}` : "/shop/checkout";

  useEffect(() => {
    if (!me) { router.replace({ pathname: "/auth/sign-in", params: { next: here } }); return; }
    if (!lines.length) return;
    cart.quote(lines).then((x) => {
      setQ(x);
      const first = x.payment.operators[0] || (x.payment.methods.includes("card") ? "card" : null);
      setPay((p) => p || first);
      if (!x.transport.offered) setMode("collect");
    }).catch((e) => setLoadError(e.message));
  }, [lines.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // Delivery is on once a delivery point is confirmed; then priced.
  const delivery = mode === "transport" && booking && q?.transport.offered !== false ? "transport" : "collect";
  const destReady = delivery === "transport";
  useEffect(() => {
    if (!destReady) { setPlan(null); return; }
    const my = ++planSeq.current;
    setPlanBusy(true);
    const t = setTimeout(async () => {
      try {
        const { data } = await api(null, "/api/checkout/transport-quote", { body: { items: lines, ...destBody(), vehicle_size: size } });
        if (my !== planSeq.current) return;
        setPlan(data);
        if (data.vehicle_size && !size) setSize(data.vehicle_size);
      } catch (e: any) {
        if (my === planSeq.current) setPlan({ available: false, reason: e.message });
      } finally {
        if (my === planSeq.current) setPlanBusy(false);
      }
    }, 500);
    return () => clearTimeout(t);
  }, [destReady, booking, size]); // eslint-disable-line react-hooks/exhaustive-deps

  function destBody() {
    const b = booking;
    return {
      dest_province: b?.province || "", dest_district: b?.district || "", dest_address: b?.address || "", dest_notes: b?.notes || "",
      dest_lat: b?.point.lat ?? "", dest_lng: b?.point.lng ?? "", contact_name: b?.contact_name || "", contact_phone: b?.contact_phone || "",
    };
  }
  // Book Delivery: the delivery page (again, to change it, when one is booked).
  const chooseDelivery = (v: "transport" | "collect") => {
    if (v === "collect") return setMode("collect");
    if (booking) setMode("transport");
    else openBooking();
  };
  // The delivery page prices the delivery for these items as soon as a point is chosen.
  const openBooking = () => {
    setBookingItems(lines);
    router.push("/shop/book-delivery");
  };
  const destError = ["dest_province", "dest_district", "dest_address", "dest_point", "dest_notes", "contact_name", "contact_phone"].map((k) => errors[k]).find(Boolean);

  const methods = q?.payment.methods || [];
  const payOptions: [string, string][] = [
    ...(methods.includes("mobile_money") ? (q?.payment.operators || []).map((o) => [o, OPERATOR[o] || o] as [string, string]) : []),
    ...(methods.includes("card") ? [["card", "Card"] as [string, string]] : []),
  ];
  const transportFee = delivery === "transport" && plan?.available ? Number(plan.transport_total) || 0 : 0;
  const total = (q?.total || 0) + transportFee;

  async function placeOrder() {
    if (!q) return;
    setBusy(true);
    setErrors({});
    setMessage("");
    try {
      const body: Record<string, unknown> = { items: lines, accept_terms: true, delivery_option: delivery };
      if (payOptions.length) {
        if (pay === "card") body.payment_method = "card";
        else Object.assign(body, { payment_method: "mobile_money", mobile_operator: pay, payment_phone: payPhone.trim() });
      }
      if (delivery === "transport") Object.assign(body, destBody(), { vehicle_size: size });
      const { data } = await api("buyer", "/api/checkout", { body });
      // Bought from the cart: those lines are done.
      if (!params.only) cart.clear();
      else lines.forEach((l) => cart.remove(l.id));
      router.replace({ pathname: "/shop/pay/[id]", params: { id: String(data.id), token: data.token, card: data.card_url || "", operator: pay && pay !== "card" ? pay : "", phone: payPhone.trim() } });
    } catch (e) {
      const err = e as ApiError;
      if (err.code === "LOGIN_REQUIRED") return router.replace({ pathname: "/auth/sign-in", params: { next: here } });
      setErrors(err.errors || {});
      setMessage(err.code === "CART_CHANGED" ? "Your cart has changed. Please review it." : Object.keys(err.errors || {}).length ? "Please check the highlighted fields." : err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!lines.length) return <Screen back="back" title="Checkout"><Note>Your cart is empty.</Note></Screen>;
  if (loadError) return <Screen back="back" title="Checkout"><ErrorNote message={loadError} /></Screen>;
  if (!q) return <Screen back="back" title="Checkout"><Loading /></Screen>;

  const available = q.items.filter((i) => i.available);
  const needsPlan = delivery === "transport" && (!plan || !plan.available);

  return (
    <Screen
      back="back"
      title="Checkout"
      footer={
        <Button title={`${payOptions.length ? "Pay" : "Place order"} · ${kwacha(total)}`} onPress={placeOrder} loading={busy} disabled={!available.length || needsPlan || planBusy} />
      }
    >
      {message ? <ErrorNote message={message} /> : null}

      <Step n={1} title="Your order" hint={`${available.length} item${available.length === 1 ? "" : "s"}`}>
        {available.map((it, i) => (
          <View key={it.id} style={[st.item, i > 0 && st.rule]}>
            <Thumb uri={fileUrl(it.thumb_path)} size={48} />
            <View style={{ flex: 1 }}>
              <Text style={st.itemTitle} numberOfLines={1}>{it.title}</Text>
              <Small style={{ fontSize: 12.5 }}>Quantity {it.quantity}</Small>
            </View>
            <Text style={st.itemPrice}>{kwacha(it.line_total)}</Text>
          </View>
        ))}
        <View style={st.divider} />
        <View style={st.summary}>
          <View style={st.sumRow}><Text style={st.sumKey}>Items</Text><Text style={st.sumVal}>{kwacha(q.total)}</Text></View>
          {delivery === "transport" ? (
            <View style={st.sumRow}><Text style={st.sumKey}>Delivery</Text><Text style={st.sumVal}>{transportFee ? kwacha(transportFee) : "—"}</Text></View>
          ) : null}
          <View style={[st.sumRow, st.sumTotal]}><Text style={st.totalKey}>Total</Text><Text style={st.totalBig}>{kwacha(total)}</Text></View>
        </View>
      </Step>

      <Step n={2} title="Delivery and collection" hint="Have it delivered, or collect it yourself" bare>
        <UnderlineTabs<"transport" | "collect"> label="Delivery and collection" options={q.transport.offered ? [["transport", "Book Delivery"], ["collect", "Self collection"]] : [["collect", "Self collection"]]} value={delivery} onChange={chooseDelivery} />
        {!q.transport.offered ? <Small style={{ marginTop: 6 }}>{q.transport.reason || "Delivery isn't available right now."}</Small> : null}
        {errors.delivery_option ? <Small style={st.err}>{errors.delivery_option}</Small> : null}

        {delivery === "transport" && booking ? (
          <View style={{ marginTop: S.md }}>
            <View style={[st.card, destError ? { borderColor: C.redText } : null]}>
              <View style={st.destHead}>
                <View style={st.destIcon}><Flag size={18} color={C.green} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={st.itemTitle} numberOfLines={1}>{booking.address}</Text>
                  <Small numberOfLines={1} style={{ fontSize: 12.5 }}>{booking.district}, {booking.province}</Small>
                  <Small numberOfLines={1} style={{ fontSize: 12.5 }}>{booking.contact_name} · {booking.contact_phone}</Small>
                </View>
                <Pressable onPress={openBooking} accessibilityRole="button" accessibilityLabel="Change the delivery" hitSlop={10} style={({ pressed }) => [st.edit, pressed && { opacity: 0.6 }]}>
                  <Pencil size={16} color={C.green} />
                </Pressable>
              </View>
              {plan?.available ? <TripFacts plan={plan} booking={booking} size={size || plan.vehicle_size} /> : null}
            </View>
            {destError ? <Small style={st.err}>{destError}</Small> : null}

            {planBusy ? <Loading style={{ paddingVertical: 16 }} /> : plan ? (
              plan.available ? (
                <View style={{ marginTop: S.sm }}>
                  <Text style={st.sub}>Choose vehicle type</Text>
                  {(plan.size_options || []).map((o: any) => {
                    const on = (size || plan.vehicle_size) === o.key;
                    return (
                      <Pressable key={o.key} disabled={!o.available} onPress={() => setSize(o.key)} accessibilityRole="radio" accessibilityState={{ selected: on, disabled: !o.available }}
                        style={[st.size, on && st.sizeOn, !o.available && st.sizeOff]}>
                        {on ? <Grad name="gold" style={StyleSheet.absoluteFill} /> : null}
                        <View style={[st.sizeArt, on && { backgroundColor: "#fff" }]}><VehicleIcon art={o.art || o.key} width={40} color={on ? C.ink : C.green} /></View>
                        <View style={{ flex: 1 }}>
                          <Text style={st.sizeName}>{o.label}{o.range ? <Text style={st.sizeRange}> · {o.range}</Text> : null}</Text>
                          <Small style={{ color: on ? C.text : C.muted, fontSize: 12.5 }} numberOfLines={1}>{o.available ? (on ? "Fits your order" : "More room") : o.why_not}</Small>
                        </View>
                        {o.available ? <Text style={st.sizeFee}>{kwacha(o.fee_total)}</Text> : null}
                      </Pressable>
                    );
                  })}
                  {errors.vehicle_size ? <Small style={st.err}>{errors.vehicle_size}</Small> : null}
                </View>
              ) : <Note tone="warn">{plan.reason || "Transport isn't available for this delivery. Choose Self collection instead."}</Note>
            ) : null}
          </View>
        ) : null}
      </Step>

      <Step n={3} title="Payment methods" hint={payOptions.length ? "Choose how you'll pay" : undefined} bare>
        {payOptions.length ? (
          <>
            <UnderlineTabs label="Payment methods" options={payOptions.map(([k]) => [k, k === "card" ? "Card" : OPERATOR[k] || k, <PayLogo key={k} kind={k} size={16} />] as [string, string, React.ReactNode])} value={pay} onChange={setPay} />
            {errors.payment_method || errors.mobile_operator ? <Small style={st.err}>{errors.payment_method || errors.mobile_operator}</Small> : null}
            {pay && pay !== "card" ? (
              <Field placeholder={`${PAY_NAMES[pay] || "Mobile money"} number`} value={payPhone} onChangeText={setPayPhone} keyboardType="phone-pad" error={errors.payment_phone} box={{ marginTop: S.md, marginBottom: 0 }} />
            ) : pay === "card" ? <Small style={{ marginTop: 10 }}>You’ll enter your card on Lipila’s secure page next.</Small> : null}
          </>
        ) : <Small>Frontier will contact you to arrange payment.</Small>}
        {errors.phone ? <Small style={st.err}>{errors.phone}</Small> : null}
      </Step>

    </Screen>
  );
}

// A numbered part of the checkout: heading, hint, and its card.
function Step({ n, title, hint, children, bare }: { n: number; title: string; hint?: string; children: React.ReactNode; bare?: boolean }) {
  return (
    <View style={st.step}>
      <View style={st.stepHead}>
        <Grad name="button" diagonal style={st.num}><Text style={st.numText}>{n}</Text></Grad>
        <View style={{ flex: 1 }}>
          <Text style={st.stepTitle} accessibilityRole="header">{title}</Text>
          {hint ? <Text style={st.stepHint}>{hint}</Text> : null}
        </View>
      </View>
      {bare ? children : <View style={st.card}>{children}</View>}
    </View>
  );
}

const hours = (min: number) => (min < 60 ? `${Math.round(min)} min` : `${Math.floor(min / 60)} h ${Math.round(min % 60)} min`);

// The confirmed delivery in short: from where, to where, how far and how
// long, who drives, and in what.
function TripFacts({ plan, booking, size }: { plan: any; booking: any; size: string | null }) {
  const trips: any[] = plan.journeys || [];
  const km = trips.reduce((t, j) => t + (Number(j.distance_km) || 0), 0);
  const min = Math.max(0, ...trips.map((j) => Number(j.duration_min) || 0));
  const drivers = trips.reduce((t, j) => t + (Number(j.providers) || 0), 0);
  const vehicle = (plan.size_options || []).find((o: any) => o.key === size);
  const from = [...new Set(trips.map((j) => j.from).filter(Boolean))].join(" · ");
  const facts: [React.ReactNode, string, string][] = [
    [<MapPin key="p" size={15} color={C.muted} />, "Pickup", from || "The seller's farm"],
    [<Flag key="d" size={15} color={C.muted} />, "Destination", [booking.address, booking.district].filter(Boolean).join(", ")],
    [<Clock key="t" size={15} color={C.muted} />, "Distance", km ? `${Math.round(km)} km · about ${hours(min)}` : "Worked out by the driver"],
    [<UserRound key="r" size={15} color={C.muted} />, "Driver", drivers ? `Assigned when you pay · ${drivers} nearby` : "Assigned when you pay"],
    [<Truck key="v" size={15} color={C.muted} />, "Vehicle", vehicle ? `${vehicle.label}${vehicle.range ? ` (${vehicle.range})` : ""}` : "Chosen below"],
  ];
  return (
    <View style={st.facts}>
      {facts.map(([icon, k, v]) => (
        <View key={k} style={st.fact}>
          {icon}
          <Text style={st.factKey}>{k}</Text>
          <Text style={st.factVal} numberOfLines={2}>{v}</Text>
        </View>
      ))}
    </View>
  );
}

const st = StyleSheet.create({
  step: { marginTop: S.lg },
  stepHead: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 10 },
  num: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  numText: { fontFamily: F.bold, fontSize: 13.5, color: "#fff" },
  stepTitle: { fontFamily: F.heavy, fontSize: 18, color: C.ink },
  stepHint: { fontFamily: F.regular, fontSize: 12.5, color: C.muted, marginTop: 1 },
  card: { backgroundColor: "#fff", borderRadius: 20, borderWidth: 1, borderColor: C.line, padding: S.md },
  item: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 6 },
  rule: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border, marginTop: 6, paddingTop: 12 },
  itemTitle: { fontFamily: F.semibold, fontSize: 14, color: C.ink },
  itemPrice: { fontFamily: F.bold, fontSize: 14, color: C.ink },
  sub: { fontFamily: F.semibold, fontSize: 13, color: C.muted, marginBottom: 8 },
  err: { color: C.redText, marginTop: 4 },
  divider: { height: 1, backgroundColor: C.border, marginTop: S.md, marginHorizontal: -S.md },
  summary: { paddingTop: S.md, gap: 6 },
  sumRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  sumKey: { fontFamily: F.regular, fontSize: 14, color: C.muted },
  sumVal: { fontFamily: F.semibold, fontSize: 14, color: C.ink },
  sumTotal: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border, paddingTop: 10, marginTop: 2 },
  totalKey: { fontFamily: F.bold, fontSize: 16, color: C.ink },
  totalBig: { fontFamily: F.heavy, fontSize: 21, color: C.green },
  size: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderColor: C.border, backgroundColor: "#fff", borderRadius: 16, paddingHorizontal: 12, height: 74, marginBottom: 8, overflow: "hidden" },
  sizeOn: { borderWidth: 0 },
  destHead: { flexDirection: "row", alignItems: "center", gap: 12 },
  destIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.greenSoft, alignItems: "center", justifyContent: "center" },
  edit: { width: 36, height: 36, borderRadius: 18, backgroundColor: C.fill, alignItems: "center", justifyContent: "center" },
  facts: { marginTop: S.md, paddingTop: S.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border },
  fact: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6 },
  factKey: { fontFamily: F.regular, fontSize: 13, color: C.muted, width: 82 },
  factVal: { flex: 1, fontFamily: F.semibold, fontSize: 13, color: C.ink, textAlign: "right" },
  sizeOff: { backgroundColor: C.page, opacity: 0.55 },
  sizeArt: { width: 58, height: 52, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  sizeName: { fontFamily: F.bold, fontSize: 14.5, color: C.ink },
  sizeRange: { fontFamily: F.regular, fontSize: 12.5, color: C.text },
  sizeFee: { fontFamily: F.bold, fontSize: 14, color: C.ink },
});
