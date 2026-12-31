// 05 Cart. Prices and stock come from the server each time; anything that
// sold out or changed is pointed out before checkout.
import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Minus, Plus, Trash2 } from "lucide-react-native";
import { fileUrl } from "@/lib/api";
import { Quote, useCart } from "@/lib/cart";
import { kwacha, unitLabel } from "@/lib/format";
import { useSession } from "@/lib/session";
import { Button, Empty, ErrorNote, Loading, Note, Screen, Small, Thumb } from "@/ui/kit";
import { C, F, R } from "@/ui/theme";

export default function Cart() {
  const cart = useCart();
  const { accounts } = useSession();
  const [q, setQ] = useState<Quote | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    if (!cart.lines.length) { setQ(null); return; }
    setError("");
    cart.quote().then(setQ).catch((e) => setError(e.message));
  }, [cart.lines]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(load, [load]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const checkout = () => {
    if (!accounts.buyer) router.push({ pathname: "/auth/sign-in", params: { next: "/shop/checkout" } });
    else router.push("/shop/checkout");
  };
  const unavailable = q?.items.filter((i) => !i.available) || [];
  const adjusted = q?.items.filter((i) => i.available && i.adjusted) || [];

  return (
    <Screen
      back="back"
      title="Cart"
      footer={cart.lines.length && q ? (
        <>
          <View style={st.total}><Small>Total</Small><Text style={st.totalValue}>{kwacha(q.total)}</Text></View>
          <Button title="Checkout" onPress={checkout} disabled={!q.items.some((i) => i.available)} />
        </>
      ) : null}
    >
      {!cart.lines.length ? (
        <Empty art="cart" title="Your cart is empty" text="Add animals or supplies from a listing." action={<Button title="Browse" variant="outline" onPress={() => router.replace("/shop")} />} />
      ) : error ? <ErrorNote message={error} onRetry={load} /> : !q ? <Loading /> : (
        <>
          {unavailable.length ? <Note tone="warn">{unavailable.length === 1 ? "One item is" : `${unavailable.length} items are`} no longer available and won’t be ordered.</Note> : null}
          {adjusted.length ? <Note tone="warn">Some quantities were lowered to what’s in stock.</Note> : null}
          {q.items.map((it, i) => (
            <View key={it.id} style={[st.row, i < q.items.length - 1 && st.line, !it.available && { opacity: 0.5 }]}>
              <Pressable onPress={() => router.push(`/shop/listing/${it.id}`)} accessibilityRole="button" accessibilityLabel={it.title}>
                <Thumb uri={fileUrl(it.thumb_path)} size={52} />
              </Pressable>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={st.title} numberOfLines={1}>{it.title}</Text>
                {it.pickup_label || it.location ? <Small numberOfLines={1}>{`Collect from ${it.pickup_label || it.location}`}</Small> : null}
                <Small>{it.available ? `${it.quantity} × ${kwacha(it.price)}${it.price_unit && it.price_unit !== "head" ? ` / ${unitLabel(it.price_unit)}` : ""}` : "Sold out"}</Small>
                {it.available ? (
                  <View style={st.controls}>
                    {it.price_unit !== "lot" && it.max > 1 ? (
                      <View style={st.stepper}>
                        <Pressable onPress={() => cart.setQty(it.id, it.quantity - 1)} accessibilityLabel="Fewer" style={st.step}><Minus size={14} color={C.ink} /></Pressable>
                        <Text style={st.qty}>{it.quantity}</Text>
                        <Pressable onPress={() => cart.setQty(it.id, Math.min(it.max, it.quantity + 1))} accessibilityLabel="More" style={st.step}><Plus size={14} color={C.ink} /></Pressable>
                      </View>
                    ) : null}
                    <Pressable onPress={() => cart.remove(it.id)} accessibilityRole="button" accessibilityLabel={`Remove ${it.title}`} hitSlop={8}>
                      <Trash2 size={17} color={C.muted} />
                    </Pressable>
                  </View>
                ) : (
                  <Pressable onPress={() => cart.remove(it.id)} accessibilityRole="button"><Small style={{ color: C.orange, marginTop: 4 }}>Remove</Small></Pressable>
                )}
              </View>
              <Text style={st.amount}>{it.available ? kwacha(it.line_total) : ""}</Text>
            </View>
          ))}
        </>
      )}
    </Screen>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: "row", gap: 14, paddingVertical: 14, alignItems: "flex-start" },
  line: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  title: { fontFamily: F.bold, fontSize: 15, color: C.ink },
  amount: { fontFamily: F.bold, fontSize: 15, color: C.ink },
  controls: { flexDirection: "row", alignItems: "center", gap: 14, marginTop: 8 },
  stepper: { flexDirection: "row", alignItems: "center", backgroundColor: C.fill, borderRadius: R.pill },
  step: { width: 32, height: 30, alignItems: "center", justifyContent: "center" },
  qty: { minWidth: 22, textAlign: "center", fontFamily: F.bold, fontSize: 13.5, color: C.ink },
  total: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  totalValue: { fontFamily: F.heavy, fontSize: 24, color: C.ink },
});
