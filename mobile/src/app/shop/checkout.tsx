// 06 Checkout: the items, Book Delivery or Self collection, how to pay
// (Airtel, MTN, Zamtel, card: whatever is switched on), the total, Pay.
// Book Delivery opens the delivery page (map, details, Confirm delivery);
// back here, the delivery is summed up and priced by vehicle size.
import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { MapPin } from "lucide-react-native";
import { api, ApiError, fileUrl } from "@/lib/api";
import { setMode, useBooking } from "@/lib/booking";
import { Line, Quote, useCart } from "@/lib/cart";
import { kwacha } from "@/lib/format";
import { useSession } from "@/lib/session";
import { Button, ErrorNote, Field, Grad, Label, Loading, Note, Options, Screen, Small, Thumb } from "@/ui/kit";
import PayTiles, { PAY_NAMES } from "@/ui/PayTiles";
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
    else router.push("/shop/book-delivery");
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
        <>
          <View style={st.total}><Small>Total</Small><Text style={st.totalValue}>{kwacha(total)}</Text></View>
          <Button title={payOptions.length ? "Pay" : "Place order"} onPress={placeOrder} loading={busy} disabled={!available.length || needsPlan || planBusy} />
        </>
      }
    >
      {message ? <ErrorNote message={message} /> : null}
      {available.map((it) => (
        <View key={it.id} style={st.item}>
          <Thumb uri={fileUrl(it.thumb_path)} size={52} />
          <View style={{ flex: 1 }}>
            <Text style={st.itemTitle} numberOfLines={1}>{it.title}</Text>
            <Small>× {it.quantity}</Small>
          </View>
          <Text style={st.itemTitle}>{kwacha(it.line_total)}</Text>
        </View>
      ))}

      <Label style={st.label}>Delivery</Label>
      <Options<"transport" | "collect"> options={q.transport.offered ? [["transport", "Book Delivery"], ["collect", "Self collection"]] : [["collect", "Self collection"]]} value={delivery} onChange={chooseDelivery} />
      {!q.transport.offered ? <Small style={{ marginTop: 6 }}>{q.transport.reason || "Delivery isn't available right now."}</Small> : null}
      {errors.delivery_option ? <Small style={st.err}>{errors.delivery_option}</Small> : null}

      {delivery === "transport" && booking ? (
        <View style={{ marginTop: S.md }}>
          <Pressable onPress={() => router.push("/shop/book-delivery")} accessibilityRole="button" accessibilityLabel="Change the delivery" style={[st.dest, destError ? { borderColor: C.redText } : null]}>
            <View style={st.destIcon}><MapPin size={18} color={C.green} /></View>
            <View style={{ flex: 1 }}>
              <Text style={st.itemTitle} numberOfLines={1}>{booking.address}</Text>
              <Small numberOfLines={1}>{booking.district}, {booking.province}</Small>
              <Small numberOfLines={1}>{booking.contact_name} · {booking.contact_phone}</Small>
            </View>
            <Text style={st.change}>Change</Text>
          </Pressable>
          {destError ? <Small style={st.err}>{destError}</Small> : null}

          {planBusy ? <Loading style={{ paddingVertical: 16 }} /> : plan ? (
            plan.available ? (
              <View style={{ marginTop: S.sm }}>
                <Label style={{ marginBottom: 8 }}>Vehicle</Label>
                {(plan.size_options || []).map((o: any) => {
                  const on = (size || plan.vehicle_size) === o.key;
                  return (
                    <Pressable key={o.key} disabled={!o.available} onPress={() => setSize(o.key)} accessibilityRole="radio" accessibilityState={{ selected: on, disabled: !o.available }}
                      style={[st.size, on && st.sizeOn, !o.available && st.sizeOff]}>
                      {on ? <Grad name="gold" style={StyleSheet.absoluteFill} /> : null}
                      <View style={[st.sizeArt, on && { backgroundColor: "#fff" }]}><VehicleIcon art={o.art || o.key} width={40} color={on ? C.ink : C.green} /></View>
                      <View style={{ flex: 1 }}>
                        <Text style={st.sizeName}>{o.label}{o.range ? <Text style={st.sizeRange}> · {o.range}</Text> : null}</Text>
                        <Small style={{ color: on ? C.text : C.muted }} numberOfLines={1}>{o.available ? (on ? "Fits your order" : "More room") : o.why_not}</Small>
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

      <Label style={st.label}>Payment</Label>
      {payOptions.length ? (
        <>
          <PayTiles options={payOptions.map(([k]) => k)} value={pay} onChange={setPay} />
          {errors.payment_method || errors.mobile_operator ? <Small style={st.err}>{errors.payment_method || errors.mobile_operator}</Small> : null}
          {pay && pay !== "card" ? (
            <Field placeholder={`${PAY_NAMES[pay] || "Mobile money"} number`} value={payPhone} onChangeText={setPayPhone} keyboardType="phone-pad" error={errors.payment_phone} box={{ marginTop: S.sm }} />
          ) : pay === "card" ? <Small style={{ marginTop: 8 }}>You’ll enter your card on Lipila’s secure page next.</Small> : null}
        </>
      ) : <Note>Frontier will contact you to arrange payment.</Note>}
      {errors.phone ? <Small style={st.err}>{errors.phone}</Small> : null}
      {transportFee ? <Small style={{ marginTop: S.md }}>Includes {kwacha(transportFee)} transport.</Small> : null}
    </Screen>
  );
}

const st = StyleSheet.create({
  item: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 8 },
  itemTitle: { fontFamily: F.semibold, fontSize: 15, color: C.ink },
  label: { marginTop: S.xl, marginBottom: 8 },
  err: { color: C.redText, marginTop: 4 },
  total: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  totalValue: { fontFamily: F.heavy, fontSize: 24, color: C.ink },
  size: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderColor: C.border, backgroundColor: "#fff", borderRadius: 16, paddingHorizontal: 12, height: 74, marginBottom: 8, overflow: "hidden" },
  sizeOn: { borderWidth: 0 },
  dest: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderColor: C.border, backgroundColor: "#fff", borderRadius: 16, padding: 12, marginBottom: S.sm },
  destIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.fill, alignItems: "center", justifyContent: "center" },
  change: { fontFamily: F.semibold, fontSize: 13.5, color: C.green },
  sizeOff: { backgroundColor: C.page, opacity: 0.55 },
  sizeArt: { width: 58, height: 52, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  sizeName: { fontFamily: F.bold, fontSize: 14.5, color: C.ink },
  sizeRange: { fontFamily: F.regular, fontSize: 12.5, color: C.text },
  sizeFee: { fontFamily: F.bold, fontSize: 14, color: C.ink },
});
