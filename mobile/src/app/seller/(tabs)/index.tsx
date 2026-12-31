// Seller Overview (the website's Dashboard): the period (Last 7 / 30 / 90
// days) with Add Listing beside it, four cards (sales and orders in that
// period, live listings and unread messages now), then Sales Over Time,
// Sales By Category and Best-Selling Listings.
import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Plus } from "lucide-react-native";
import { api } from "@/lib/api";
import { compactKwacha, kwacha } from "@/lib/format";
import { useSession } from "@/lib/session";
import { BarList, ColumnChart } from "@/ui/Bars";
import { ErrorNote, Note } from "@/ui/kit";
import { F } from "@/ui/theme";
import { DropPill, GoldButton, SellerPage, StatCard, W, WCard } from "@/features/seller/kit";

type Range = "7d" | "30d" | "90d";
const RANGES: [Range, string][] = [["7d", "Last 7 days"], ["30d", "Last 30 days"], ["90d", "Last 90 days"]];

export default function SellerOverview() {
  const { accounts } = useSession();
  const me = accounts.seller || {};
  const [range, setRange] = useState<Range>("30d");
  const [d, setD] = useState<any>(null);
  const [summary, setSummary] = useState<any>(null);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (pull = false) => {
    if (pull) setRefreshing(true);
    setError("");
    try {
      const [ins, sum] = await Promise.all([
        api("seller", `/api/seller/insights?range=${range}`),
        api("seller", "/api/seller/summary"),
      ]);
      setD(ins.data);
      setSummary(sum.data);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setRefreshing(false);
    }
  }, [range]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const k = d?.kpis;
  const series: { date: string; sales: number }[] = d?.sales || [];
  const labels = series.map((x) => new Date(`${x.date}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" }));
  const money = (n: number) => (n >= 1e6 ? compactKwacha(n) : kwacha(n));

  return (
    <SellerPage tabs title="Dashboard" onRefresh={() => load(true)} refreshing={refreshing}>
      {me.account_status === "pending" ? <Note tone="warn">Frontier is checking your account. You can add listings now; they go live once you’re approved.</Note> : null}
      {me.account_status === "rejected" ? <Note tone="bad">{me.account_note || "Your seller account wasn't approved. Contact Frontier for help."}</Note> : null}
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 14 }}>
        <DropPill label="Time period" value={range} options={RANGES} onChange={setRange} />
        {me.account_status !== "rejected" ? (
          <GoldButton title="Add Listing" icon={<Plus size={18} color={W.goldInk} />} onPress={() => router.push("/seller/listing/new")} />
        ) : null}
      </View>
      {error ? <ErrorNote message={error} onRetry={() => load()} /> : null}

      <View style={{ flexDirection: "row", gap: 10 }}>
        <StatCard tone="forest" label="Sales" value={k ? money(k.sales) : "–"} onPress={() => router.navigate("/seller/orders")} />
        <StatCard tone="teal" label="Orders" value={k ? k.orders.toLocaleString() : "–"} onPress={() => router.navigate("/seller/orders")} />
      </View>
      <View style={{ flexDirection: "row", gap: 10, marginTop: 10 }}>
        <StatCard tone="amber" label="Live listings" value={summary ? String(summary.listings.live) : "–"} onPress={() => router.navigate("/seller/listings")} />
        <StatCard tone="slate" label="Unread messages" value={summary ? String(summary.messages.unread) : "–"} onPress={() => router.navigate("/seller/messages")} />
      </View>

      <WCard title="Sales Over Time" style={{ marginTop: 14 }}>
        <ColumnChart values={series.map((x) => x.sales)} labels={labels} format={compactKwacha} height={170} empty="Nothing to show for this period yet." />
      </WCard>
      <WCard title="Sales By Category" style={{ marginTop: 14 }}>
        <BarList items={(d?.sales_by_kind || []).map((x: any) => ({ label: x.label, value: x.value, text: compactKwacha(x.value) }))} empty="Nothing to show for this period yet." />
      </WCard>
      <WCard title="Best-Selling Listings" style={{ marginTop: 14 }}>
        {(d?.top_listings || []).length ? (d.top_listings as any[]).map((t, i) => (
          <View key={t.id ?? i} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: W.line }}>
            <Text style={{ width: 20, fontFamily: F.bold, fontSize: 13, color: W.faint }}>{i + 1}</Text>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: F.semibold, fontSize: 14.5, color: W.ink }} numberOfLines={1}>{t.title}</Text>
              <Text style={{ fontFamily: F.regular, fontSize: 12.5, color: W.muted, marginTop: 2 }}>{t.orders} order{t.orders === 1 ? "" : "s"}</Text>
            </View>
            <Text style={{ fontFamily: F.bold, fontSize: 14, color: W.green }}>{compactKwacha(t.sales)}</Text>
          </View>
        )) : <Text style={{ fontFamily: F.regular, fontSize: 14, color: W.faint, textAlign: "center", paddingVertical: 28 }}>Nothing to show for this period yet.</Text>}
      </WCard>
    </SellerPage>
  );
}
