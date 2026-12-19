// 09 Order tracking: where the order is (Ordered, Paid, Handed over,
// Receive), the delivery code while it's on the way, and confirming receipt
// with photos ("All good") or reporting a problem; then rating the seller
// (shown on their listings). With delivery: the driver, vehicle type and
// delivery amount appear as soon as a driver accepts (the page checks again
// every few seconds while the delivery is under way).
import { useCallback, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { Star } from "lucide-react-native";
import { api, API_URL, ApiError, appendFile } from "@/lib/api";
import { kwacha, fullDate } from "@/lib/format";
import { headline, Order, stepOf } from "@/lib/orders";
import { Button, ErrorNote, Field, H2, LinkText, Loading, Note, Screen, Small, Txt } from "@/ui/kit";
import PhotoSlots, { Photo } from "@/ui/PhotoSlots";
import { C, F, R, S } from "@/ui/theme";

const STEPS = ["Ordered", "Paid", "Handed over", "Receive"];
const LIVE_MS = 12000;

export default function OrderTracking() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [o, setO] = useState<Order | null>(null);
  const [d, setD] = useState<any>(null); // the delivery, for transport orders
  const [error, setError] = useState("");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState("");
  const [rating, setRating] = useState<any>(null); // can the customer rate this purchase?

  const loaded = useRef(false);
  const load = useCallback(async () => {
    try {
      const { data } = await api<Order>("buyer", `/api/buyer/orders/${id}`);
      setO(data);
      if (!loaded.current) setError("");
      loaded.current = true;
      if (data.transport) setD((await api("buyer", `/api/buyer/deliveries/${data.transport.id}`)).data);
      if (data.checkout_id) api("buyer", `/api/buyer/checkouts/${data.checkout_id}/rating`).then((r) => setRating(r.data)).catch(() => null);
    } catch (e: any) {
    // A refresh that fails keeps what's shown; only a first load shows the error.
      if (!loaded.current) setError(e.message);
    }
  }, [id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));
  // While the delivery is under way, keep it up to date.
  const moving = Boolean(d && ["unpaid", "pending", "accepted", "active"].includes(d.group));
  useFocusEffect(useCallback(() => {
    if (!moving) return;
    const t = setInterval(load, LIVE_MS);
    return () => clearInterval(t);
  }, [moving, load]));

  if (error && !o) return <Screen back="back"><ErrorNote message={error} onRetry={load} /></Screen>;
  if (!o) return <Screen back="back"><Loading /></Screen>;

  const step = stepOf(o);
  // Transport: the buyer confirms the delivery. Collection or the seller's
  // own delivery: the buyer confirms receipt of the order (photo needed).
  const canConfirm = d ? Boolean(d.can?.confirm) : o.stage === "sent" && !o.received_at;
  const canReport = d ? Boolean(d.can?.dispute) : false;
  const code: string | null = d?.handover_code || null;

  async function confirm() {
    setBusy(true);
    setErrors({});
    setError("");
    try {
      const form = new FormData();
      for (const p of photos) await appendFile(form, "images", p);
      if (note.trim()) form.append("note", note.trim());
      if (d) {
        await api("buyer", `/api/buyer/deliveries/${d.id}/confirm`, { body: form, form: true });
      } else {
        form.append("method", o!.sent_method || "collected");
        form.append("agree", "1");
        await api("buyer", `/api/buyer/orders/${o!.id}/confirm`, { body: form, form: true });
      }
      setDone("Thank you. Your order is complete.");
      setPhotos([]);
      load();
    } catch (e) {
      const err = e as ApiError;
      setErrors(err.errors || {});
      if (!Object.keys(err.errors || {}).length) setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  // pay_url is a website path (/pay?id=..&token=..): the token lets the app open the payment screen.
  const payToken = (() => { try { return o.pay_url ? new URL(o.pay_url, API_URL).searchParams.get("token") : null; } catch { return null; } })();

  return (
    <Screen
      back="back"
      title={headline(o)}
      subtitle={`${o.title} × ${o.quantity} · ${o.reference}`}
      footer={canConfirm ? (
        <>
          <Button title="All good" onPress={confirm} loading={busy} />
          {canReport ? <View style={{ alignItems: "center", paddingVertical: 6 }}><LinkText title="Report a problem" tone="orange" onPress={() => router.push({ pathname: "/shop/report/[id]", params: { id: String(d.id), title: o.title } })} /></View> : null}
        </>
      ) : o.stage === "unpaid" && payToken ? (
        <Button title="Pay now" onPress={() => router.push({ pathname: "/shop/pay/[id]", params: { id: String(o.checkout_id), token: payToken } })} />
      ) : rating?.eligible && !rating.rated ? (
        <Button title="Rate your order" onPress={() => router.push({ pathname: "/shop/rate/[id]", params: { id: String(o.checkout_id), title: `${o.title} × ${o.quantity}`, ...(d?.can?.rate_provider ? { delivery: String(d.id) } : {}) } })} />
      ) : d && !["completed", "cancelled", "refunded", "refund_pending", "pending_payment"].includes(d.status) ? (
        <Button title="Follow your delivery" onPress={() => router.push({ pathname: "/shop/delivery/[id]", params: { id: String(d.id), title: `${o.title} × ${o.quantity}` } })} />
      ) : null}
    >
      <View style={st.bar}>
        {STEPS.map((label, i) => {
          const reached = i < step;
          const now = i === step - 1 || (i === 3 && canConfirm);
          return (
            <View key={label} style={{ flex: 1 }}>
              <View style={[st.seg, reached && { backgroundColor: C.green }]} />
              <Text style={[st.segLabel, now && i === 3 && canConfirm && { color: C.orange, fontFamily: F.bold }]}>{label}</Text>
            </View>
          );
        })}
      </View>

      {error ? <ErrorNote message={error} /> : null}
      {done ? <Note tone="good">{done}</Note> : null}
      {o.stage === "cancelled" ? <Note tone="warn">This order was cancelled.</Note> : null}

      {d && ["pending", "accepted", "active"].includes(d.group) ? <LiveDelivery d={d} /> : null}

      {code ? (
        <View style={st.code}>
          <View style={{ flex: 1 }}>
            <Small style={{ color: C.text }}>Your delivery code</Small>
            <Small style={{ color: C.text }}>Give it to the driver once you’ve checked the goods</Small>
          </View>
          <Text style={st.codeText} accessibilityLabel={`Delivery code ${code.split("").join(" ")}`}>{code}</Text>
        </View>
      ) : null}

      {canConfirm ? (
        <View style={{ marginTop: S.xl }}>
          <H2 style={{ fontSize: 20, fontFamily: F.heavy, marginBottom: S.md }}>Confirm receipt</H2>
          <PhotoSlots photos={photos} onChange={setPhotos} size={130} error={errors.images} />
          <Field placeholder="Anything to add? (optional)" value={note} onChangeText={setNote} multiline box={{ marginTop: S.md }} error={errors.note} />
          {!d ? <Small>Add at least one photo of what you received.</Small> : null}
        </View>
      ) : null}

      {o.seller_review?.can || o.seller_review?.stars ? <RateSeller order={o} onDone={load} /> : null}

      {d?.status === "disputed" ? <Note tone="warn">You reported a problem. Frontier is looking into it and will contact you.</Note> : null}

      <View style={{ marginTop: S.xl }}>
        <Line label="Total" value={kwacha(o.total)} />
        <Line label="Ordered" value={fullDate(o.ordered_at)} />
        {o.paid_at ? <Line label="Paid" value={`${fullDate(o.paid_at)}${o.paid_with ? ` · ${o.paid_with}` : ""}`} /> : null}
        <Line label="Delivery" value={o.transport ? `Frontier transport · ${o.transport.reference}` : "You collect it"} />
        {d?.provider?.name ? <Line label="Transporter" value={d.provider.name} /> : null}
        {d?.destination?.address ? <Line label="Deliver to" value={d.destination.address} /> : null}
      </View>
    </Screen>
  );
}

// The delivery as it happens: looking for a driver, then who is driving,
// in what, and for how much.
function LiveDelivery({ d }: { d: any }) {
  const driver = d.driver?.name || d.provider?.name;
  return (
    <View style={st.live} accessibilityLiveRegion="polite">
      <View style={st.liveHead}>
        {d.group === "pending" ? <ActivityIndicator size="small" color={C.green} /> : <View style={st.liveDot} />}
        <Text style={st.liveTitle}>{d.group === "pending" ? "Finding a driver near the pickup…" : d.status_label}</Text>
      </View>
      <View style={st.trip}>
        <View style={st.tripCell}>
          <Text style={st.tripKey}>Driver</Text>
          <Text style={st.tripVal} numberOfLines={1}>{driver || "Searching…"}</Text>
        </View>
        <View style={st.tripSep} />
        <View style={st.tripCell}>
          <Text style={st.tripKey}>Vehicle type</Text>
          <Text style={st.tripVal} numberOfLines={1}>{d.vehicle?.type || d.vehicle_size_label || "—"}</Text>
        </View>
        <View style={st.tripSep} />
        <View style={st.tripCell}>
          <Text style={st.tripKey}>Delivery</Text>
          <Text style={[st.tripVal, { color: C.green }]} numberOfLines={1}>{d.fee != null ? kwacha(d.fee) : "—"}</Text>
        </View>
      </View>
      {d.vehicle?.registration ? <Small style={{ marginTop: 8, textAlign: "center" }}>{[d.vehicle.size, d.vehicle.registration].filter(Boolean).join(" · ")}</Small> : null}
    </View>
  );
}

// Stars and a comment for the seller, once the buyer has the order.
function RateSeller({ order, onDone }: { order: Order; onDone: () => void }) {
  const given = order.seller_review?.stars || 0;
  const [stars, setStars] = useState(given);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [thanks, setThanks] = useState(false);
  const locked = Boolean(given) || thanks;

  async function send() {
    if (!stars) return setError("Tap the stars to rate the seller.");
    setBusy(true);
    setError("");
    try {
      await api("buyer", `/api/buyer/orders/${order.id}/review`, { body: { stars, comment: comment.trim() } });
      setThanks(true);
      onDone();
    } catch (e) {
      setError((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={st.rate}>
      <Text style={st.rateTitle}>{locked ? "Your review of the seller" : "Rate the seller"}</Text>
      <Small style={{ marginTop: 2 }}>{locked ? "Thank you. Other customers see it on the seller's listings." : "How were the animals and the seller? Other customers will see your review."}</Small>
      <View style={st.stars} accessibilityLabel={`${stars} of 5 stars`}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable key={n} disabled={locked} onPress={() => { setStars(n); setError(""); }} accessibilityRole="button" accessibilityLabel={`${n} star${n === 1 ? "" : "s"}`} hitSlop={6}>
            <Star size={34} color={n <= stars ? C.star : "#C9D1C5"} fill={n <= stars ? C.star : "transparent"} strokeWidth={1.6} />
          </Pressable>
        ))}
      </View>
      {!locked ? (
        <>
          <Field placeholder="Tell other customers about it (optional)" value={comment} onChangeText={setComment} multiline maxLength={600} />
          {error ? <Small style={{ color: C.redText, marginBottom: 6 }}>{error}</Small> : null}
          <Button title="Send review" onPress={send} loading={busy} small />
        </>
      ) : null}
    </View>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <View style={st.line}>
      <Small>{label}</Small>
      <Txt style={{ fontFamily: F.semibold, flexShrink: 1, textAlign: "right", fontSize: 14 }}>{value}</Txt>
    </View>
  );
}

const st = StyleSheet.create({
  bar: { flexDirection: "row", gap: 4, marginTop: S.sm },
  seg: { height: 4, borderRadius: 2, backgroundColor: C.fill },
  segLabel: { fontFamily: F.medium, fontSize: 11.5, color: C.muted, marginTop: 6 },
  code: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: S.xl, backgroundColor: "#fff", borderWidth: 1, borderColor: C.border, borderRadius: R.lg, paddingHorizontal: 18, paddingVertical: 16 },
  codeText: { fontFamily: F.heavy, fontSize: 30, letterSpacing: 6, color: C.ink },
  live: { marginTop: S.xl, backgroundColor: "#fff", borderWidth: 1, borderColor: C.border, borderRadius: R.lg, padding: S.md },
  liveHead: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: S.md },
  liveDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: C.green },
  liveTitle: { flex: 1, fontFamily: F.bold, fontSize: 15, color: C.ink },
  trip: { flexDirection: "row", alignItems: "center", backgroundColor: C.fill, borderRadius: 14, paddingVertical: 10 },
  tripCell: { flex: 1, paddingHorizontal: 8, alignItems: "center" },
  tripSep: { width: StyleSheet.hairlineWidth, alignSelf: "stretch", backgroundColor: C.faint, marginVertical: 4 },
  tripKey: { fontFamily: F.regular, fontSize: 11.5, color: C.muted },
  tripVal: { fontFamily: F.bold, fontSize: 14, color: C.ink, marginTop: 2 },
  rate: { marginTop: S.xl, backgroundColor: "#fff", borderWidth: 1, borderColor: C.line, borderRadius: R.lg, padding: S.lg },
  rateTitle: { fontFamily: F.heavy, fontSize: 18, color: C.ink },
  stars: { flexDirection: "row", gap: 12, marginVertical: S.md },
  line: { flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
});
