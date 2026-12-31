// Seller Orders (as on the website): a search with a filter (All, To
// deliver, Waiting for customer, To hand over, Awaiting payment, Completed,
// Cancelled), then each order with its status; one opens its own page.
import { useCallback, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { api, fileUrl } from "@/lib/api";
import { inOrderTab, ORDER_TABS, orderPill, SellerOrder } from "@/lib/sellerOrders";
import { EmptyArt } from "@/ui/Illustrations";
import { ErrorNote, Loading } from "@/ui/kit";
import { F } from "@/ui/theme";
import { EmptyCard, ListRow, OptionSheet, SearchBar, SellerPage, W, WCard } from "@/features/seller/kit";

const PILL = {
  act: { bg: "#E0E7FF", fg: "#1E3A8A" },
  open: { bg: "#FEF3C7", fg: "#92400E" },
  done: { bg: "#DCFCE7", fg: "#14532D" },
  off: { bg: "#F3F4F6", fg: "#4B5563" },
};
const EMPTY: Record<string, [string, string]> = {
  send: ["Nothing to deliver", "New paid orders appear here."],
  buyer: ["Nothing waiting", "Orders wait here until the customer confirms."],
  open: ["Nothing to hand over", "Orders the customer has confirmed appear here."],
  payout: ["Nothing awaiting payment", "Orders you've handed over wait here until Frontier pays you."],
  completed: ["No completed orders yet", "Orders Frontier has paid you for appear here."],
  cancelled: ["No cancelled orders", "Cancelled orders appear here."],
  all: ["No orders yet", "When a customer orders and pays for one of your listings, it appears here and we email you."],
};

// The order's status as a coloured pill (the website's so-pill).
export function OrderPill({ o, large }: { o: SellerOrder; large?: boolean }) {
  const [label, tone] = orderPill(o);
  return (
    <View style={[st.pill, { backgroundColor: PILL[tone].bg }, large && { paddingHorizontal: 12, paddingVertical: 5 }]}>
      <Text style={[st.pillText, { color: PILL[tone].fg }, large && { fontSize: 13 }]}>{label}</Text>
    </View>
  );
}

export default function SellerOrders() {
  const [orders, setOrders] = useState<SellerOrder[] | null>(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [tab, setTab] = useState("all");
  const [picking, setPicking] = useState(false);
  const load = useCallback(async () => {
    setError("");
    try { setOrders((await api<SellerOrder[]>("seller", "/api/seller/orders")).data); } catch (e: any) { setError(e.message); }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const term = q.trim().toLowerCase();
  const rows = useMemo(() => (orders || []).filter((o) => inOrderTab(o, tab) && (!term || `${o.reference} ${o.title} ${o.location || ""}`.toLowerCase().includes(term))), [orders, tab, term]);
  const options = ORDER_TABS.map(([k, l]) => [k, l, (orders || []).filter((o) => inOrderTab(o, k)).length] as [string, string, number]);
  const empty = term ? ["No matching orders", "Try a different search or filter."] : EMPTY[tab];

  return (
    <SellerPage tabs title="Orders" onRefresh={load}>
      {error ? <ErrorNote message={error} onRetry={load} /> : null}
      <WCard flush>
        <View style={{ padding: 14, borderBottomWidth: 1, borderBottomColor: W.line }}>
          <SearchBar value={q} onChangeText={setQ} placeholder="Search order number or listing" onFilter={() => setPicking(true)} filtered={tab !== "all"} />
          {tab !== "all" ? <Text style={st.showing}>Showing: {ORDER_TABS.find(([k]) => k === tab)?.[1]}</Text> : null}
        </View>
        {!orders ? <Loading /> : !rows.length ? (
          <EmptyCard art={<EmptyArt kind={tab === "all" || tab === "completed" || term ? (term ? "search" : "box") : "list"} width={120} />} title={empty[0]} text={empty[1]} />
        ) : rows.map((o, i) => (
          <ListRow key={o.id} thumb={fileUrl(o.thumb_path)} title={o.title} last={i === rows.length - 1} onPress={() => router.push(`/seller/order/${o.id}`)}
            pill={<OrderPill o={o} />} />
        ))}
      </WCard>
      <OptionSheet open={picking} title="Show orders" options={options} value={tab} onPick={setTab} onClose={() => setPicking(false)} />
    </SellerPage>
  );
}

const st = StyleSheet.create({
  showing: { fontFamily: F.medium, fontSize: 12.5, color: W.green, marginTop: 8 },
  pill: { alignSelf: "flex-start", borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  pillText: { fontFamily: F.bold, fontSize: 11.5 },
});
