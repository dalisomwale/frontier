// The seller's Analytics tab, laid out like the website's report: period
// chips, six number cards, sales / visitors / inquiries-and-orders charts,
// from visit to sale, what sells, service and money, each listing, latest
// orders and the totals since joining.
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { api, fileUrl } from "@/lib/api";
import { compactKwacha, kwacha } from "@/lib/format";
import { ErrorNote, Loading } from "@/ui/kit";
import { BarList, ColumnChart } from "@/ui/Bars";
import { F } from "@/ui/theme";
import { ListRow, Pill, SellerPage, W, WCard } from "@/features/seller/kit";
import { listingState, pillTone } from "./listings";

const RANGES: [string, string][] = [["7d", "7 days"], ["30d", "30 days"], ["90d", "90 days"], ["12m", "12 months"], ["all", "All time"]];
const WORDS: Record<string, string> = { "7d": "the last 7 days", "30d": "the last 30 days", "90d": "the last 90 days", "12m": "the last 12 months", all: "all time" };
const SHORT: Record<string, string> = { "7d": "7 days", "30d": "30 days", "90d": "90 days", "12m": "12 months" };
const PAY: Record<string, string> = { airtel: "Airtel Money", mtn: "MTN MoMo", zamtel: "Zamtel Kwacha", card: "Visa / Mastercard", bank_transfer: "Bank transfer", mobile: "Mobile money" };
const ORDER_STATUS: Record<string, [string, "good" | "warn" | "bad" | "off"]> = {
  new: ["New", "warn"], confirmed: ["Awaiting payment", "warn"], paid: ["Paid", "good"], completed: ["Completed", "good"], cancelled: ["Cancelled", "off"],
};

const int = (n: any) => Number(n || 0).toLocaleString("en-GB");
const pct = (v: number | null | undefined) => (v === null || v === undefined ? "–" : `${Math.round(v)}%`);
const plural = (n: any, one: string, many = `${one}s`) => `${int(n)} ${Number(n) === 1 ? one : many}`;
const date = (d?: string | null) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "–");
const hours = (m: number | null | undefined) => {
  if (m === null || m === undefined) return "–";
  if (m < 60) return `${m} min`;
  if (m < 48 * 60) return `${Math.round(m / 6) / 10} hrs`;
  return `${Math.round(m / 144) / 10} days`;
};
const ago = (d?: string | null) => {
  if (!d) return "";
  const days = Math.floor((Date.now() - new Date(d).getTime()) / 86400000);
  return days <= 0 ? "today" : days === 1 ? "yesterday" : days < 30 ? `${days} days ago` : date(d);
};

// "↑ 12%" against the period before, as on the website.
function delta(now: number, before: number | null | undefined, range: string): [string, "up" | "down" | "flat"] | null {
  if (before === null || before === undefined || !SHORT[range]) return null;
  if (!before && !now) return ["No change", "flat"];
  if (!before) return ["New", "up"];
  const r = Math.round(((now - before) / before) * 100);
  return [`${r > 0 ? "↑" : r < 0 ? "↓" : ""} ${Math.abs(r)}%`.trim(), r === 0 ? "flat" : r > 0 ? "up" : "down"];
}

function Kpi({ label, value, foot, d, hero }: { label: string; value: string; foot?: string; d?: ReturnType<typeof delta>; hero?: boolean }) {
  const tone = d ? { up: [W.greenTint, W.green], down: [W.redSoft, W.red], flat: [hero ? "rgba(255,255,255,0.16)" : "#F3F4F6", hero ? "#fff" : W.muted] }[d[1]] : null;
  return (
    <View style={[st.kpi, hero && st.kpiHero]} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text style={[st.kpiLabel, hero && { color: "rgba(255,255,255,0.85)" }]} numberOfLines={1}>{label}</Text>
      <Text style={[st.kpiValue, hero && { color: "#fff" }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      {d && tone ? <Text style={[st.delta, { backgroundColor: tone[0], color: tone[1] }]}>{d[0]}</Text>
        : foot ? <Text style={[st.kpiFoot, hero && { color: "rgba(255,255,255,0.8)" }]} numberOfLines={1}>{foot}</Text> : null}
    </View>
  );
}

// A grey tile: label, big value, small line ("Handed over 3 / 4").
function Tile({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "good" | "warn" | "" }) {
  return (
    <View style={st.tile}>
      <Text style={st.tileLabel}>{label}</Text>
      <Text style={[st.tileValue, tone === "good" && { color: W.green }, tone === "warn" && { color: W.amber }]}>{value}</Text>
      {sub ? <Text style={st.tileSub}>{sub}</Text> : null}
    </View>
  );
}
const Tiles = ({ items }: { items: Parameters<typeof Tile>[0][] }) => (
  <View style={st.tiles}>{items.map((t) => <Tile key={t.label} {...t} />)}</View>
);

function Link({ title, onPress }: { title: string; onPress: () => void }) {
  return <Pressable onPress={onPress} hitSlop={8} accessibilityRole="link"><Text style={st.link}>{title}</Text></Pressable>;
}

// Orders (green) and inquiries (amber) side by side for each period.
function PairChart({ a, b, empty }: { a: number[]; b: number[]; empty: string }) {
  const per = Math.ceil(a.length / 12) || 1;
  const sum = (v: number[], i: number) => v.slice(i, i + per).reduce((s, x) => s + x, 0);
  const groups: [number, number][] = [];
  for (let i = 0; i < a.length; i += per) groups.push([sum(a, i), sum(b, i)]);
  const max = Math.max(0, ...groups.flat());
  if (!max) return <Text style={st.chartEmpty}>{empty}</Text>;
  return (
    <View style={st.pairs} accessible accessibilityLabel={`Orders ${a.reduce((s, x) => s + x, 0)}, inquiries ${b.reduce((s, x) => s + x, 0)}`}>
      {groups.map(([x, y], i) => (
        <View key={i} style={st.pair}>
          <View style={[st.pairBar, { height: x ? Math.max(3, (x / max) * 120) : 0, backgroundColor: W.green }]} />
          <View style={[st.pairBar, { height: y ? Math.max(3, (y / max) * 120) : 0, backgroundColor: W.amberLine }]} />
        </View>
      ))}
    </View>
  );
}

function Funnel({ steps }: { steps: { label: string; value: number }[] }) {
  const top = Math.max(1, steps[0]?.value || 0);
  return (
    <View style={{ gap: 10 }}>
      {steps.map((s, i) => {
        const prev = i ? steps[i - 1].value : 0;
        return (
          <View key={s.label} style={st.funnelRow}>
            <Text style={st.funnelLabel}>{s.label}</Text>
            <View style={st.funnelTrack}>
              <View style={[st.funnelFill, { width: `${Math.max(2, (s.value / top) * 100)}%` }]} />
              <Text style={st.funnelValue}>{int(s.value)}</Text>
            </View>
            <Text style={st.funnelPct}>{i === 0 ? "" : prev ? `${Math.round((s.value / prev) * 100)}%` : "–"}</Text>
          </View>
        );
      })}
    </View>
  );
}

export default function Analytics() {
  const [range, setRange] = useState("30d");
  const [d, setD] = useState<any>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try { setD((await api("seller", `/api/seller/analytics?range=${range}`)).data); setError(""); } catch (e: any) { setError(e.message); }
  }, [range]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const r = d?.range || range;
  const words = WORDS[r];
  const c = d?.current;
  const p = d?.previous;
  const series: any[] = d?.series || [];
  const labels = series.map((x) => new Date(`${x.t}${String(x.t).length === 7 ? "-01" : ""}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" }));
  const col = (k: string) => series.map((x) => Number(x[k]) || 0);
  const deliv: Record<string, number> = Object.fromEntries((d?.delivery || []).map((x: any) => [x.label, Number(x.orders) || 0]));
  const delivTotal = (deliv.deliver || 0) + (deliv.collect || 0);

  return (
    <SellerPage tabs title="Analytics" onRefresh={load}>
      <Text style={st.period}>{d ? (r === "all" ? "All time" : `${date(d.from)} – ${date(d.to)}`) : " "}</Text>
      <View style={st.range} accessibilityRole="tablist">
        {RANGES.map(([v, label]) => {
          const on = v === range;
          return (
            <Pressable key={v} onPress={() => setRange(v)} accessibilityRole="tab" accessibilityState={{ selected: on }} style={[st.rangeItem, on && st.rangeOn]}>
              <Text style={[st.rangeText, on && st.rangeTextOn]} numberOfLines={1} adjustsFontSizeToFit>{label}</Text>
            </Pressable>
          );
        })}
      </View>
      {error ? <ErrorNote message={error} onRetry={load} /> : null}
      {!d ? (error ? null : <Loading />) : (
        <>
          <View style={st.kpis}>
            <Kpi hero label="Sales (paid)" value={compactKwacha(c.revenue)} d={p ? delta(c.revenue, p.revenue, r) : null} foot={kwacha(c.revenue)} />
            <Kpi label="Paid orders" value={int(c.paid_orders)} d={p ? delta(c.paid_orders, p.paid_orders, r) : null} />
            <Kpi label="Units sold" value={int(c.units)} d={p ? delta(c.units, p.units, r) : null} />
            <Kpi label="Average order" value={compactKwacha(c.avg_order)} d={p ? delta(c.avg_order, p.avg_order, r) : null} />
            <Kpi label="Listing visitors" value={int(c.visitors)} d={p ? delta(c.visitors, p.visitors, r) : null} foot={`${int(c.views)} views`} />
            <Kpi label="Visitors who bought" value={pct(c.conversion)} foot={`${plural(c.inquiries, "inquiry", "inquiries")} · ${int(c.cart_adds)} cart adds`} />
          </View>

          <WCard title="Sales over time" style={st.gap}>
            <ColumnChart values={col("revenue")} labels={labels} format={compactKwacha} empty={`No paid orders in ${words}.`} />
          </WCard>
          <WCard title="Listing visitors" style={st.gap}>
            <ColumnChart values={col("visitors")} labels={labels} height={120} empty={`No visits recorded in ${words}.`} />
          </WCard>
          <WCard title="Inquiries and orders" style={st.gap} right={
            <View style={st.legend}>
              <View style={[st.swatch, { backgroundColor: W.green }]} /><Text style={st.legendText}>Orders</Text>
              <View style={[st.swatch, { backgroundColor: W.amberLine, marginLeft: 8 }]} /><Text style={st.legendText}>Inquiries</Text>
            </View>}>
            <PairChart a={col("orders")} b={col("inquiries")} empty={`No inquiries or orders in ${words}.`} />
          </WCard>
          <WCard title="From visit to sale" style={st.gap}>
            <Funnel steps={[
              { label: "Visitors", value: d.funnel.visitors }, { label: "Added to cart", value: d.funnel.cart_adds },
              { label: "Ordered", value: d.funnel.orders }, { label: "Paid", value: d.funnel.paid }, { label: "Handed over", value: d.funnel.handed_over },
            ]} />
          </WCard>
          <WCard title="What sells" style={st.gap}>
            <BarList items={(d.by_type || []).map((x: any) => ({ label: `${x.label} · ${int(x.units)} sold`, value: Number(x.revenue) || 0, text: compactKwacha(x.revenue) }))} empty={`No sales in ${words}.`} />
          </WCard>

          <Text style={st.section}>SERVICE AND MONEY</Text>
          <WCard title="Handing over" style={st.gap}>
            <Tiles items={[
              { label: "Average time to hand over", value: hours(d.service.handover_minutes), sub: "From payment to handover", tone: d.service.handover_minutes > 4320 ? "warn" : "" },
              { label: "Handed over", value: `${int(d.service.handed_over)} / ${int(d.service.paid)}`, sub: d.service.paid ? `${Math.round((d.service.handed_over / d.service.paid) * 100)}% of paid orders` : "" },
              { label: "Customer confirmed receipt", value: int(d.service.received), sub: d.service.handed_over ? `${Math.round((d.service.received / d.service.handed_over) * 100)}% of handovers` : "" },
              { label: "Waiting now", value: int(d.service.waiting), sub: d.service.waiting ? `Oldest ${date(d.service.waiting_since)}` : "Nothing waiting", tone: d.service.waiting ? "warn" : "good" },
            ]} />
          </WCard>
          <WCard title="Answering customers" style={st.gap} right={<Link title="Messages" onPress={() => router.push("/seller/messages")} />}>
            <Tiles items={[
              { label: "Replied", value: pct(d.service.reply_rate), sub: `${int(d.service.replied)} of ${int(d.service.forwarded)}`, tone: d.service.reply_rate === null ? "" : d.service.reply_rate >= 90 ? "good" : d.service.reply_rate < 70 ? "warn" : "" },
              { label: "Average reply time", value: hours(d.service.reply_minutes) },
              { label: "Opened by you", value: `${int(d.service.seen)} / ${int(d.service.forwarded)}` },
              { label: "Inquiries from buyers", value: int(c.inquiries), sub: p ? `${int(p.inquiries)} the period before` : "" },
            ]} />
          </WCard>
          <WCard title="Payouts" style={st.gap}>
            <Tiles items={[
              { label: "Owed to you now", value: compactKwacha(d.payouts.owed), sub: d.payouts.owed ? `${plural(d.payouts.owed_orders, "order")} handed over` : "Nothing owed", tone: d.payouts.owed ? "good" : "" },
              { label: "Paid, not handed over", value: compactKwacha(d.payouts.pending_handover), sub: "Yours once handed over" },
              { label: `Paid to you in ${r === "all" ? "total" : SHORT[r]}`, value: compactKwacha(d.payouts.paid_period) },
              { label: "Last payout", value: d.payouts.last_paid ? date(d.payouts.last_paid) : "–", sub: `${compactKwacha(d.payouts.paid_lifetime)} in total` },
            ]} />
          </WCard>
          <WCard title="How customers pay" style={st.gap}>
            <BarList items={(d.payments || []).map((x: any) => ({ label: PAY[x.label] || x.label, value: Number(x.orders) || 0, text: `${int(x.orders)} · ${compactKwacha(x.revenue)}` }))} empty={`No paid orders in ${words}.`} />
            {delivTotal ? (
              <View style={[st.tiles, { marginTop: 16 }]}>
                <Tile label="Delivered" value={`${Math.round(((deliv.deliver || 0) / delivTotal) * 100)}%`} sub={plural(deliv.deliver || 0, "order")} />
                <Tile label="Collected" value={`${Math.round(((deliv.collect || 0) / delivTotal) * 100)}%`} sub={plural(deliv.collect || 0, "order")} />
              </View>
            ) : null}
          </WCard>

          <Text style={st.section}>LISTINGS</Text>
          <WCard flush style={st.gap}>
            <View style={st.flushHead}>
              <View style={{ flex: 1 }}>
                <Text style={st.cardTitle}>How each listing is doing</Text>
                <Text style={st.cardSub}>{`${plural(d.stock.listings, "listing")}: ${int(d.stock.live)} live, ${int(d.stock.in_review)} in review, ${int(d.stock.verified)} verified.`}</Text>
              </View>
              <Link title="Add listing" onPress={() => router.push("/seller/listing/new")} />
            </View>
            {(d.listings || []).length ? d.listings.map((l: any, i: number) => {
              const [label, tone] = listingState(l);
              return (
                <ListRow key={l.id} thumb={fileUrl(l.thumb_path)} title={l.title} last={i === d.listings.length - 1}
                  sub={`${int(l.visitors)} visitors · ${int(l.inquiries)} inquiries · ${int(l.orders)} orders · ${compactKwacha(l.revenue)}`}
                  pill={<Pill label={label} tone={pillTone(tone)} />} onPress={() => router.push(`/seller/item/${l.id}`)} />
              );
            }) : <Text style={[st.none, { paddingHorizontal: 16, paddingBottom: 16 }]}>No listings yet.</Text>}
          </WCard>

          <WCard title="Latest orders" style={st.gap} right={<Link title="Orders" onPress={() => router.push("/seller/orders")} />}>
            {(d.recent_orders || []).length ? d.recent_orders.map((o: any, i: number) => {
              const s = ORDER_STATUS[o.status] || [o.status, "off"];
              return (
                <Pressable key={o.id} onPress={() => router.push(`/seller/order/${o.id}`)} accessibilityRole="button"
                  style={[st.order, i < d.recent_orders.length - 1 && st.orderLine]}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={st.orderTitle} numberOfLines={1}>{`${o.ref} · ${o.livestock_title}`}</Text>
                    <Text style={st.orderSub} numberOfLines={1}>{`${plural(o.quantity, "unit")} · ${date(o.created_at)}${o.seller_paid_at ? " · Paid to you" : o.handed_over_at ? " · Payout due" : ""}`}</Text>
                  </View>
                  <View style={{ alignItems: "flex-end", gap: 4 }}>
                    <Text style={st.orderTotal}>{kwacha(o.total)}</Text>
                    <Pill label={s[0]} tone={s[1]} />
                  </View>
                </Pressable>
              );
            }) : <Text style={st.none}>No orders yet.</Text>}
          </WCard>

          <WCard style={st.gap}>
            <Text style={st.cardTitle}>Since joining</Text>
            <Text style={[st.cardSub, { marginBottom: 12 }]}>{`All time, ${date(d.seller?.created_at)} to today`}</Text>
            <Tiles items={[
              { label: "Sales", value: compactKwacha(d.lifetime.revenue), sub: kwacha(d.lifetime.revenue) },
              { label: "Paid orders", value: int(d.lifetime.paid_orders), sub: `${int(d.lifetime.units)} units` },
              { label: "Customers", value: int(d.lifetime.buyers) },
              { label: "First sale", value: d.lifetime.first_sale ? date(d.lifetime.first_sale) : "–", sub: d.lifetime.last_sale ? `Last ${ago(d.lifetime.last_sale)}` : "No sales yet" },
            ]} />
          </WCard>
        </>
      )}
    </SellerPage>
  );
}

const st = StyleSheet.create({
  gap: { marginBottom: 14 },
  period: { fontFamily: F.medium, fontSize: 14, color: W.muted, marginBottom: 10 },
  range: { flexDirection: "row", backgroundColor: "#EEF0EE", borderRadius: 12, padding: 4, marginBottom: 14 },
  rangeItem: { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 8, paddingHorizontal: 2, borderRadius: 9 },
  rangeOn: { backgroundColor: "#fff", shadowColor: "#000", shadowOpacity: 0.08, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  rangeText: { fontFamily: F.semibold, fontSize: 13, color: W.text },
  rangeTextOn: { color: W.green, fontFamily: F.bold },
  kpis: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginBottom: 14 },
  kpi: { flexBasis: "47%", flexGrow: 1, backgroundColor: "#fff", borderRadius: 14, borderWidth: 1, borderColor: W.border, padding: 14 },
  kpiHero: { backgroundColor: W.greenDark, borderColor: W.greenDark },
  kpiLabel: { fontFamily: F.semibold, fontSize: 13, color: W.text },
  kpiValue: { fontFamily: F.heavy, fontSize: 22, color: W.ink, marginTop: 6, letterSpacing: -0.3 },
  kpiFoot: { fontFamily: F.medium, fontSize: 11.5, color: W.muted, marginTop: 8 },
  delta: { alignSelf: "flex-start", marginTop: 8, borderRadius: 999, overflow: "hidden", paddingHorizontal: 8, paddingVertical: 3, fontFamily: F.bold, fontSize: 11.5 },
  legend: { flexDirection: "row", alignItems: "center", gap: 5 },
  swatch: { width: 10, height: 10, borderRadius: 2 },
  legendText: { fontFamily: F.medium, fontSize: 12, color: W.text },
  chartEmpty: { fontFamily: F.regular, fontSize: 14, color: W.muted, textAlign: "center", paddingVertical: 28 },
  pairs: { flexDirection: "row", alignItems: "flex-end", gap: 6, height: 120 },
  pair: { flex: 1, flexDirection: "row", alignItems: "flex-end", gap: 2 },
  pairBar: { flex: 1, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  funnelRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  funnelLabel: { width: 96, fontFamily: F.semibold, fontSize: 13.5, color: W.ink },
  funnelTrack: { flex: 1, height: 26, borderRadius: 6, backgroundColor: "#F1F4F1", justifyContent: "center", overflow: "hidden" },
  funnelFill: { position: "absolute", left: 0, top: 0, bottom: 0, backgroundColor: "#CFE6D2", borderLeftWidth: 3, borderLeftColor: W.green },
  funnelValue: { marginLeft: 10, fontFamily: F.bold, fontSize: 13, color: W.ink },
  funnelPct: { width: 36, textAlign: "right", fontFamily: F.medium, fontSize: 12.5, color: W.muted },
  section: { fontFamily: F.bold, fontSize: 12.5, letterSpacing: 0.8, color: W.muted, marginTop: 10, marginBottom: 10 },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  tile: { flexBasis: "46%", flexGrow: 1, backgroundColor: "#F7F9F7", borderRadius: 12, padding: 12 },
  tileLabel: { fontFamily: F.semibold, fontSize: 12.5, color: W.text },
  tileValue: { fontFamily: F.heavy, fontSize: 18, color: W.ink, marginTop: 6 },
  tileSub: { fontFamily: F.regular, fontSize: 12, color: W.muted, marginTop: 4 },
  link: { fontFamily: F.bold, fontSize: 14, color: W.green },
  flushHead: { flexDirection: "row", alignItems: "flex-start", gap: 10, padding: 16, paddingBottom: 10 },
  cardTitle: { fontFamily: F.bold, fontSize: 16, color: W.ink },
  cardSub: { fontFamily: F.regular, fontSize: 13, color: W.muted, marginTop: 3 },
  none: { fontFamily: F.regular, fontSize: 14, color: W.muted },
  order: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 },
  orderLine: { borderBottomWidth: 1, borderBottomColor: W.line },
  orderTitle: { fontFamily: F.semibold, fontSize: 14.5, color: W.ink },
  orderSub: { fontFamily: F.regular, fontSize: 12.5, color: W.muted, marginTop: 2 },
  orderTotal: { fontFamily: F.bold, fontSize: 14, color: W.ink },
});
