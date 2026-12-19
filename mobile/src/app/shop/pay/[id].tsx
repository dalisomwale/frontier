// 07 Check your phone: the mobile money prompt is waiting for the PIN. The
// screen checks the payment every few seconds; the buyer can send the
// prompt again or change how they pay. Card: Lipila's page opens in the
// in-app browser and this screen waits for it.
import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { Check, CreditCard, Smartphone, X } from "lucide-react-native";
import { api, ApiError } from "@/lib/api";
import { kwacha } from "@/lib/format";
import { Button, ErrorNote, Field, H1, HeroIcon, LinkText, Options, Screen, Small } from "@/ui/kit";
import { PayLogo, PAY_NAMES } from "@/ui/PayTiles";
import { C, F, S } from "@/ui/theme";

const OPERATOR: Record<string, string> = { airtel: "Airtel", mtn: "MTN", zamtel: "Zamtel" };

export default function Pay() {
  const p = useLocalSearchParams<{ id: string; token: string; card?: string; operator?: string; phone?: string }>();
  const [v, setV] = useState<any>(null);
  const [error, setError] = useState("");
  const [changing, setChanging] = useState(false);
  const [operator, setOperator] = useState(p.operator || "");
  const [phone, setPhone] = useState(p.phone || "");
  const [cardAddr, setCardAddr] = useState({ address: "", city: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [dot, setDot] = useState(0);
  const opened = useRef(false);

  const loaded = useRef(false);
  const load = useCallback(async () => {
    try {
      const { data } = await api("buyer", `/api/checkout/${p.id}?token=${encodeURIComponent(p.token)}`);
      setV(data);
      loaded.current = true;
      if (!operator && data.operator_key) setOperator(data.operator_key);
      return data;
    } catch (e: any) {
    // A refresh that fails keeps what's shown; only a first load shows the error.
      if (!loaded.current) setError(e.message);
      return null;
    }
  }, [p.id, p.token]); // eslint-disable-line react-hooks/exhaustive-deps

  // Check every 4 seconds while waiting.
  useEffect(() => {
    load();
    const t = setInterval(() => { load(); setDot((d) => (d + 1) % 3); }, 4000);
    return () => clearInterval(t);
  }, [load]);

  // Card: open the card page once.
  useEffect(() => {
    if (p.card && !opened.current) {
      opened.current = true;
      WebBrowser.openBrowserAsync(p.card).then(() => load()).catch(() => null);
    }
  }, [p.card, load]);

  async function send(method: "mobile_money" | "card") {
    setBusy(true);
    setErrors({});
    setError("");
    try {
      const body = method === "card"
        ? { token: p.token, payment_method: "card", address: cardAddr.address.trim(), city: cardAddr.city.trim() }
        : { token: p.token, payment_method: "mobile_money", mobile_operator: operator, payment_phone: phone.trim() };
      const { data } = await api("buyer", `/api/checkout/${p.id}/payment`, { body });
      setV(data);
      setChanging(false);
      if (method === "card" && data.pay_url) await WebBrowser.openBrowserAsync(data.pay_url).then(() => load());
    } catch (e) {
      const err = e as ApiError;
      setErrors(err.errors || {});
      if (!Object.keys(err.errors || {}).length) setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const close = () => router.replace("/shop/orders");
  const paid = v?.status === "paid";
  const failed = v?.status === "failed";
  const offline = v && !v.online;
  const isCard = v?.method === "card";

  if (changing && v) {
    const opts: [string, string][] = [
      ...(v.methods.includes("mobile_money") ? v.operators.map((o: string) => [o, OPERATOR[o] || o]) : []),
      ...(v.methods.includes("card") ? [["card", "Card"]] : []),
    ] as [string, string][];
    return (
      <Screen back="back" onBack={() => setChanging(false)} title="How to pay" subtitle={`${v.reference} · ${kwacha(v.total)}`}
        footer={<Button title={operator === "card" ? "Open card page" : "Send prompt"} loading={busy} onPress={() => send(operator === "card" ? "card" : "mobile_money")} />}>
        {error ? <ErrorNote message={error} /> : null}
        <Options options={opts} value={operator} onChange={setOperator} />
        {errors.mobile_operator ? <Small style={{ color: C.redText, marginTop: 4 }}>{errors.mobile_operator}</Small> : null}
        {operator === "card" ? (
          <View style={{ marginTop: S.md }}>
            <Field placeholder="Your address" value={cardAddr.address} onChangeText={(t) => setCardAddr((a) => ({ ...a, address: t }))} error={errors.address} />
            <Field placeholder="Town or city" value={cardAddr.city} onChangeText={(t) => setCardAddr((a) => ({ ...a, city: t }))} error={errors.city} />
          </View>
        ) : (
          <Field placeholder="Mobile money number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" error={errors.payment_phone} box={{ marginTop: S.md }} />
        )}
      </Screen>
    );
  }

  return (
    <Screen
      back="close"
      onBack={close}
      footer={v && !paid && !offline && !v.closed ? (
        <>
          {!isCard ? <Button title={failed ? "Try again" : "Resend prompt"} variant={failed ? "primary" : "outline"} loading={busy} onPress={() => (phone && operator ? send("mobile_money") : setChanging(true))} /> : (
            v.pay_url ? <Button title="Open card page" variant="outline" onPress={() => WebBrowser.openBrowserAsync(v.pay_url).then(() => load())} /> : null
          )}
          <View style={{ alignItems: "center", paddingVertical: 6 }}><LinkText title="Change payment method" tone="muted" onPress={() => setChanging(true)} /></View>
        </>
      ) : v ? (
        <>
          {paid && v.delivery_option === "transport"
            ? <Button title="Follow your delivery" onPress={() => (v.transport?.[0]
              ? router.replace({ pathname: "/shop/delivery/[id]", params: { id: String(v.transport[0].id), title: v.items?.[0] ? `${v.items[0].title} × ${v.items[0].quantity}` : "" } })
              : router.replace(`/shop/order/${p.id}`))} />
            : <Button title="View my orders" onPress={close} />}
          <View style={{ alignItems: "center", paddingVertical: 6 }}><LinkText title="Back to listings" tone="muted" onPress={() => router.replace("/shop")} /></View>
        </>
      ) : null}
    >
      <View style={st.center}>
        {error && !v ? <ErrorNote message={error} /> : null}
        {/* 12 Check your phone (gold), 13 Payment received (green). */}
        <HeroIcon tone={paid ? "green" : failed ? "red" : "gold"}>
          {paid ? <Check size={38} color="#fff" strokeWidth={2.6} /> : failed ? <X size={36} color={C.redText} /> : isCard ? <CreditCard size={34} color={C.ink} /> : <Smartphone size={34} color={C.ink} />}
        </HeroIcon>
        <View style={{ marginTop: S.xl }}>
          <H1 center style={{ fontSize: 30, lineHeight: 36 }}>
            {!v ? "One moment" : paid ? "Payment received" : offline ? "Order received" : failed ? "Payment didn't go through" : isCard ? "Pay by card" : "Check your phone"}
          </H1>
        </View>
        <Small style={st.sub}>
          {!v ? "" : paid ? [kwacha(v.total), v.method === "card" ? "Card" : PAY_NAMES[v.operator_key] || v.operator].filter(Boolean).join(" · ")
            : offline ? `${v.reference}: Frontier will contact you to arrange payment.`
            : failed ? (v.failure || "The payment was declined or timed out.")
            : isCard ? `Finish paying ${kwacha(v.total)} on the card page.`
            : `Enter your PIN to pay ${kwacha(v.total)}`}
        </Small>
        {paid ? <Small style={{ marginTop: S.lg }}>Ref {v.reference}</Small> : null}
        {v && !paid && !failed && !offline && !isCard && (v.operator_key || operator) ? (
          <View style={st.payPill}>
            <PayLogo kind={v.operator_key || operator} size={18} />
            <Text style={st.payPillText}>{PAY_NAMES[v.operator_key || operator] || v.operator}{v.phone ? ` · ${v.phone}` : ""}</Text>
          </View>
        ) : null}
        {v && !paid && !failed && !offline ? (
          <View style={st.dots}>{[0, 1, 2].map((i) => <View key={i} style={[st.dot, i === dot && { backgroundColor: C.green }]} />)}</View>
        ) : null}
        {v?.checking ? <Small style={{ textAlign: "center", marginTop: S.lg }}>Still waiting for the network’s answer. Frontier is checking it.</Small> : null}
        {error && v ? <ErrorNote message={error} /> : null}
      </View>
    </Screen>
  );
}

const st = StyleSheet.create({
  center: { alignItems: "center", paddingTop: 72 },
  sub: { textAlign: "center", marginTop: 4, fontSize: 14, color: C.text },
  payPill: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: S.lg, backgroundColor: "#fff", borderWidth: 1, borderColor: C.border, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 },
  payPillText: { fontFamily: F.semibold, fontSize: 13, color: C.ink },
  dots: { flexDirection: "row", gap: 6, marginTop: S.xl },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: "#C9D6C3" },
});
