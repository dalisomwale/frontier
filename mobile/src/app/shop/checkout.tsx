// 06 Checkout: the items, Deliver or Collect, how to pay (Airtel, MTN,
// Zamtel, card: whatever is switched on), the total, Pay. Deliver asks where
// to and who receives it, then prices the transport by vehicle size.
import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { api, ApiError, fileUrl } from "@/lib/api";
import { Line, Quote, useCart } from "@/lib/cart";
import { kwacha } from "@/lib/format";
import { useSession } from "@/lib/session";
import { PROVINCES, zambia } from "@/shared";
import { Button, ErrorNote, Field, Grad, Label, Loading, Note, Options, Screen, Small, Thumb } from "@/ui/kit";
import PayTiles, { PAY_NAMES } from "@/ui/PayTiles";
import VehicleIcon from "@/ui/VehicleIcon";
import PointPicker from "@/ui/PointPicker";
import { Point } from "@/ui/place";
import Select from "@/ui/Select";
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
  const [delivery, setDelivery] = useState<"transport" | "collect">("collect");
  const [pay, setPay] = useState<string | null>(null); // airtel | mtn | zamtel | card
  const [payPhone, setPayPhone] = useState(me?.phone || "");
  const [dest, setDest] = useState({ province: "", district: "", address: "", notes: "", contact_name: me?.full_name || "", contact_phone: me?.phone || "" });
  const [point, setPoint] = useState<Point | null>(null);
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
      if (!x.transport.offered) setDelivery("collect");
    }).catch((e) => setLoadError(e.message));
  }, [lines.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // Deliver: price the transport once the destination is complete.
  const destReady = delivery === "transport" && dest.province && dest.district && dest.address.trim().length >= 3 && point;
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
  }, [destReady, dest.province, dest.district, dest.address, point?.lat, point?.lng, size]); // eslint-disable-line react-hooks/exhaustive-deps

  function destBody() {
    return {
      dest_province: dest.province, dest_district: dest.district, dest_address: dest.address.trim(), dest_notes: dest.notes.trim(),
      dest_lat: point?.lat ?? "", dest_lng: point?.lng ?? "", contact_name: dest.contact_name.trim(), contact_phone: dest.contact_phone.trim(),
    };
  }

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
      <Options<"transport" | "collect"> options={q.transport.offered ? [["transport", "Deliver"], ["collect", "Collect"]] : [["collect", "Collect"]]} value={delivery} onChange={setDelivery} />
      {!q.transport.offered ? <Small style={{ marginTop: 6 }}>{q.transport.reason || "Delivery isn't available right now."}</Small> : null}
      {errors.delivery_option ? <Small style={st.err}>{errors.delivery_option}</Small> : null}

      {delivery === "transport" ? (
        <View style={{ marginTop: S.md }}>
          <Select placeholder="Province" title="Deliver to province" value={dest.province} error={errors.dest_province}
            options={PROVINCES.map((p) => ({ value: p, label: p }))}
            onChange={(v) => setDest((d) => ({ ...d, province: v, district: zambia.match(v, d.district) ? d.district : "" }))} />
          <Select placeholder="District" title="District" value={dest.district} disabled={!dest.province} error={errors.dest_district}
            options={(dest.province ? zambia.list(dest.province) : []).map((d) => ({ value: d, label: d }))} onChange={(v) => setDest((d) => ({ ...d, district: v }))} />
          <Field placeholder="Delivery address or directions" value={dest.address} onChangeText={(v) => setDest((d) => ({ ...d, address: v }))} error={errors.dest_address} />
          <PointPicker value={point} onChange={(p) => setPoint(p)} near={[dest.district, dest.province].filter(Boolean).join(", ")} error={errors.dest_point} />
          <Field placeholder="Who receives it" value={dest.contact_name} onChangeText={(v) => setDest((d) => ({ ...d, contact_name: v }))} error={errors.contact_name} box={{ marginTop: S.md }} />
          <Field placeholder="Their phone" value={dest.contact_phone} onChangeText={(v) => setDest((d) => ({ ...d, contact_phone: v }))} keyboardType="phone-pad" error={errors.contact_phone} />
          <Field placeholder="Notes for the driver (optional)" value={dest.notes} onChangeText={(v) => setDest((d) => ({ ...d, notes: v }))} error={errors.dest_notes} />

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
            ) : <Note tone="warn">{plan.reason || "Transport isn't available for this delivery. Choose Collect instead."}</Note>
          ) : <Small style={{ marginTop: 8 }}>Fill in the delivery point to see the transport price.</Small>}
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
  sizeOff: { backgroundColor: C.page, opacity: 0.55 },
  sizeArt: { width: 58, height: 52, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  sizeName: { fontFamily: F.bold, fontSize: 14.5, color: C.ink },
  sizeRange: { fontFamily: F.regular, fontSize: 12.5, color: C.text },
  sizeFee: { fontFamily: F.bold, fontSize: 14, color: C.ink },
});
