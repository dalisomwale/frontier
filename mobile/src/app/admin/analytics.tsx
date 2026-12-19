// Admin 10 Analytics: 7 days / 30 days / Year; sales over time, how buyers
// pay, and the businesses selling most (each business in depth on the web).
import { useCallback, useEffect, useState } from "react";
import { useWindowDimensions, View } from "react-native";
import { api } from "@/lib/api";
import { compactKwacha, kwacha } from "@/lib/format";
import Shell, { openWebAdmin } from "@/features/admin/Shell";
import Table from "@/features/admin/Table";
import { BarList, ColumnChart } from "@/ui/Bars";
import { Card, Chips, ErrorNote, H2, Loading, Stat } from "@/ui/kit";
import { S } from "@/ui/theme";

type Range = "7d" | "30d" | "12m";
const PAY: Record<string, string> = { airtel: "Airtel Money", mtn: "MTN MoMo", zamtel: "Zamtel", card: "Card", bank_transfer: "Bank transfer", mobile: "Mobile money" };

export default function AdminAnalytics() {
  const { width } = useWindowDimensions();
  const [range, setRange] = useState<Range>("30d");
  const [q, setQ] = useState("");
  const [d, setD] = useState<any>(null);
  const [biz, setBiz] = useState<any[] | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setError("");
    try {
      const [a, b] = await Promise.all([api("admin", `/api/admin/dashboard/insights?range=${range}`), api<any[]>("admin", `/api/admin/analytics/businesses?range=${range}`)]);
      setD(a.data);
      setBiz(b.data);
    } catch (e: any) {
      setError(e.message);
    }
  }, [range]);
  useEffect(() => { load(); }, [load]);

  const c = d?.current;
  const s = q.toLowerCase();
  return (
    <Shell active="analytics" title="Analytics" search={{ value: q, onChange: setQ, placeholder: "Search businesses" }}>
      <Chips<Range> options={[["7d", "7 days"], ["30d", "30 days"], ["12m", "Year"]]} value={range} onChange={(r) => { setRange(r); setD(null); }} />
      {error ? <ErrorNote message={error} onRetry={load} /> : null}
      {!d ? <Loading /> : (
        <>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            <Stat label="Sales" value={kwacha(c.revenue)} style={{ minWidth: 150 }} />
            <Stat label="Paid orders" value={String(c.paid_orders)} style={{ minWidth: 120 }} />
            <Stat label="Average order" value={compactKwacha(c.avg_order)} style={{ minWidth: 120 }} />
            <Stat label="Listing visitors" value={String(c.visitors)} style={{ minWidth: 120 }} />
          </View>
          <View style={{ flexDirection: width >= 980 ? "row" : "column", gap: S.md }}>
            <Card style={{ flex: 1.3 }}>
              <H2 style={{ marginBottom: S.md }}>Sales over time</H2>
              <ColumnChart values={(d.series || []).map((x: any) => Number(x.revenue) || 0)} height={170} format={compactKwacha} empty="No paid orders in this period." />
            </Card>
            <Card style={{ flex: 1 }}>
              <H2 style={{ marginBottom: S.md }}>How customers pay</H2>
              <BarList items={(d.payments || []).map((x: any) => ({ label: PAY[x.label] || x.label, value: Number(x.value) || 0 }))} empty="No paid orders in this period." />
            </Card>
          </View>
          <H2 style={{ marginTop: S.sm }}>Businesses</H2>
          <Table rows={biz ? biz.filter((b) => !s || `${b.business_name} ${b.name} ${b.province}`.toLowerCase().includes(s)).slice(0, 50) : null} keyOf={(r) => r.id}
            empty="No sales yet." onPress={(r) => openWebAdmin(`/admin/analytics?id=${r.id}`)}
            columns={[
              { key: "name", label: "Business", flex: 1.8, render: (r) => r.business_name || r.name },
              { key: "sales", label: "Sales", render: (r) => compactKwacha(r.revenue) },
              { key: "orders", label: "Paid orders", flex: 0.8, render: (r) => String(r.paid_orders || 0) },
              { key: "visitors", label: "Visitors", flex: 0.8, render: (r) => String(r.visitors || 0), hideNarrow: true },
              { key: "owed", label: "Owed", render: (r) => (r.owed ? compactKwacha(r.owed) : "–") },
            ]} />
        </>
      )}
    </Shell>
  );
}
