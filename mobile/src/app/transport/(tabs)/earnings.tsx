// Transport 05 Earnings: earned so far, still to be paid, the customers'
// rating, paid so far and deliveries done, and recent deliveries.
import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Star, Truck } from "lucide-react-native";
import { api } from "@/lib/api";
import { compactKwacha, kwacha, shortDate } from "@/lib/format";
import { Empty, ErrorNote, H2, Loading, Row, Screen, Small, Stat } from "@/ui/kit";
import { C, F, R, S } from "@/ui/theme";

export default function Earnings() {
  const [sum, setSum] = useState<any>(null);
  const [recent, setRecent] = useState<any[]>([]);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setError("");
    try {
      const [s, b] = await Promise.all([api("transport", "/api/transport/summary"), api<any[]>("transport", "/api/transport/bookings")]);
      setSum(s.data);
      setRecent((b.data || []).filter((x: any) => ["completed", "awaiting_confirmation", "delivery_submitted"].includes(x.status)).slice(0, 20));
    } catch (e: any) {
      setError(e.message);
    }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const stars = Math.round(Number(sum?.rating) || 0);
  return (
    <Screen tabs title="Earnings" onRefresh={load}>
      {error ? <ErrorNote message={error} onRetry={load} /> : null}
      {!sum ? <Loading /> : (
        <>
          <View style={{ flexDirection: "row", gap: 12 }}>
            <Stat dark label="Earned" value={compactKwacha(Number(sum.paid) + Number(sum.owed))} />
            <Stat label="To be paid" value={compactKwacha(sum.owed)} />
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: C.fill, borderRadius: R.lg, padding: 14, marginTop: 12 }}
            accessible accessibilityLabel={sum.ratings ? `Rated ${Number(sum.rating).toFixed(1)} out of 5 by ${sum.ratings} customers` : "No ratings yet"}>
            <View style={{ flexDirection: "row", gap: 3 }}>
              {[1, 2, 3, 4, 5].map((i) => <Star key={i} size={17} color={C.dot} fill={i <= stars ? C.dot : "transparent"} />)}
            </View>
            <Text style={{ fontFamily: F.bold, fontSize: 15, color: C.ink }}>{sum.ratings ? Number(sum.rating).toFixed(1) : "–"}</Text>
            <Small>{sum.ratings ? `from ${sum.ratings} customer${sum.ratings === 1 ? "" : "s"}` : "No ratings yet"}</Small>
          </View>
          <View style={{ flexDirection: "row", gap: 12, marginTop: 12 }}>
            <Stat label="Paid to you" value={compactKwacha(sum.paid)} />
            <Stat label="Deliveries" value={String(sum.completed)} onPress={() => router.navigate("/transport/deliveries")} />
          </View>

          <H2 style={{ marginTop: S.xl }}>Recent</H2>
          {!recent.length ? <Empty art="truck" small title="No deliveries yet" /> : recent.map((b, i) => (
            <Row key={b.id} icon={<Truck size={18} color={C.green} />} title={`${b.from_area || ""} → ${b.to_area || ""}`}
              subtitle={shortDate(b.completed_at || b.updated_at)} right={<Text style={{ fontFamily: F.bold, fontSize: 15, color: C.ink }}>{kwacha(b.provider_earning)}</Text>}
              last={i === recent.length - 1} onPress={() => router.push(`/transport/delivery/${b.id}`)} />
          ))}
        </>
      )}
    </Screen>
  );
}
