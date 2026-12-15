// The seller's analytics (the same report as on the website): sales over
// time, the main numbers, what sells, how buyers pay, each listing.
import { useCallback, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { api, fileUrl } from "@/lib/api";
import { compactKwacha, kwacha } from "@/lib/format";
import { Card, Chips, ErrorNote, H2, Loading, Row, Screen, Small, Stat } from "@/ui/kit";
import { BarList, ColumnChart } from "@/ui/Bars";
import { S } from "@/ui/theme";

const RANGES: [string, string][] = [["7d", "7 days"], ["30d", "30 days"], ["90d", "90 days"], ["12m", "Year"], ["all", "All"]];
const PAY: Record<string, string> = { airtel: "Airtel Money", mtn: "MTN MoMo", zamtel: "Zamtel", card: "Card", bank_transfer: "Bank transfer", mobile: "Mobile money" };
const pct = (v: number | null) => (v === null || v === undefined ? "–" : `${Math.round(v)}%`);

export default function Insights() {
  const [range, setRange] = useState("30d");
  const [d, setD] = useState<any>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setError("");
    try { setD((await api("seller", `/api/seller/analytics?range=${range}`)).data); } catch (e: any) { setError(e.message); }
  }, [range]);
  useEffect(() => { load(); }, [load]);

  const c = d?.current;
  const labels = (d?.series || []).map((x: any) => new Date(`${x.t}${String(x.t).length === 7 ? "-01" : ""}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" }));
  return (
    <Screen back="back" title="Your analytics" onRefresh={load}>
      <Chips options={RANGES} value={range} onChange={setRange} style={{ marginBottom: S.lg }} />
      {error ? <ErrorNote message={error} onRetry={load} /> : null}
      {!d ? <Loading /> : (
        <>
          <View style={st.row}><Stat label="Sales" value={compactKwacha(c.revenue)} /><Stat label="Paid orders" value={String(c.paid_orders)} /></View>
          <View style={[st.row, { marginTop: 10 }]}><Stat label="Listing visitors" value={String(c.visitors)} /><Stat label="Visitors who bought" value={pct(c.conversion)} /></View>

          <Card style={{ marginTop: S.lg }}>
            <H2 style={{ marginBottom: S.md }}>Sales over time</H2>
            <ColumnChart values={(d.series || []).map((x: any) => Number(x.revenue) || 0)} labels={labels} format={compactKwacha} empty="No paid orders in this period." />
          </Card>
          <Card style={{ marginTop: S.md }}>
            <H2 style={{ marginBottom: S.md }}>What sells</H2>
            <BarList items={(d.by_type || []).map((x: any) => ({ label: x.label, value: x.revenue, text: compactKwacha(x.revenue) }))} empty="No sales in this period." />
          </Card>
          <Card style={{ marginTop: S.md }}>
            <H2 style={{ marginBottom: S.md }}>How buyers pay</H2>
            <BarList items={(d.payments || []).map((x: any) => ({ label: PAY[x.label] || x.label, value: x.orders }))} empty="No paid orders in this period." />
          </Card>
          <Card style={{ marginTop: S.md }}>
            <H2 style={{ marginBottom: S.sm }}>Payouts</H2>
            <View style={st.row}><Stat label="Owed to you" value={compactKwacha(d.payouts.owed)} /><Stat label="Paid, not handed over" value={compactKwacha(d.payouts.pending_handover)} /></View>
            <Small style={{ marginTop: 8 }}>{kwacha(d.payouts.paid_lifetime)} paid to you in total.</Small>
          </Card>
          <Card style={{ marginTop: S.md }}>
            <H2 style={{ marginBottom: 4 }}>Answering buyers</H2>
            <Small>Replied to {pct(d.service.reply_rate)} of {d.service.forwarded} questions · handed over {d.service.handed_over} of {d.service.paid} paid orders</Small>
          </Card>

          <H2 style={{ marginTop: S.xl }}>Listings</H2>
          {(d.listings || []).map((l: any, i: number) => (
            <Row key={l.id} image={fileUrl(l.thumb_path) || ""} title={l.title}
              subtitle={`${l.visitors} visitors · ${l.inquiries} inquiries · ${l.orders} orders · ${compactKwacha(l.revenue)}`}
              chevron last={i === d.listings.length - 1} onPress={() => router.push(`/seller/listing/${l.id}`)} />
          ))}
        </>
      )}
    </Screen>
  );
}

const st = StyleSheet.create({ row: { flexDirection: "row", gap: 10 } });
