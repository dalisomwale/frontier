// Seller 04 Orders: To hand over / Done, as photo cards with the next step.
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Image } from "expo-image";
import { api, fileUrl } from "@/lib/api";
import { kwacha } from "@/lib/format";
import { nextStep, SellerOrder, toHandOver } from "@/lib/sellerOrders";
import { Button, Chips, Empty, ErrorNote, Loading, Screen, Small } from "@/ui/kit";
import { C, F, R, S } from "@/ui/theme";

export default function SellerOrders() {
  const [tab, setTab] = useState<"open" | "done">("open");
  const [orders, setOrders] = useState<SellerOrder[] | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setError("");
    try { setOrders((await api<SellerOrder[]>("seller", "/api/seller/orders")).data); } catch (e: any) { setError(e.message); }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const list = (orders || []).filter((o) => (tab === "open" ? toHandOver(o) : !toHandOver(o)));
  return (
    <Screen tabs title="Orders" onRefresh={load}>
      <Chips options={[["open", "To hand over"], ["done", "Done"]]} value={tab} onChange={setTab} style={{ marginBottom: S.lg }} />
      {error ? <ErrorNote message={error} onRetry={load} /> : null}
      {!orders ? <Loading /> : !list.length ? <Empty art="list" title={tab === "open" ? "Nothing to hand over" : "No finished orders yet"} /> : list.map((o) => (
        <Pressable key={o.id} onPress={() => router.push(`/seller/order/${o.id}`)} accessibilityRole="button" style={{ marginBottom: S.xl }}>
          <View style={st.photo}>{o.thumb_path ? <Image source={{ uri: fileUrl(o.thumb_path) }} style={{ flex: 1 }} contentFit="cover" /> : null}</View>
          <View style={st.head}>
            <Text style={st.title} numberOfLines={1}>{o.title} × {o.quantity}</Text>
            <Text style={st.amount}>{kwacha(o.total)}</Text>
          </View>
          <Small>{o.reference} · {nextStep(o)}</Small>
          {tab === "open" && (o.can_send || o.can_hand_over) ? (
            <Button title="Mark as handed over" onPress={() => router.push(`/seller/order/${o.id}`)} style={{ marginTop: S.md }} />
          ) : null}
        </Pressable>
      ))}
    </Screen>
  );
}

const st = StyleSheet.create({
  photo: { height: 150, borderRadius: R.lg, overflow: "hidden", backgroundColor: C.fill },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", marginTop: 10, gap: 10 },
  title: { fontFamily: F.bold, fontSize: 16, color: C.ink, flex: 1 },
  amount: { fontFamily: F.bold, fontSize: 15, color: C.green },
});
