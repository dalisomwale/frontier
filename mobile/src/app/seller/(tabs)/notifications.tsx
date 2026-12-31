// Seller Notifications (as on the website): filters with counts (All,
// Orders, Listings, Messages, Account), then the updates by day (Today,
// Yesterday, dates); new ones are tinted with a green edge and "New".
import { useCallback, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { ChevronRight, ClipboardList, Inbox, ShoppingCart, Users } from "lucide-react-native";
import { api } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import { markSeen } from "@/lib/unread";
import { appLink } from "@/features/common";
import { EmptyArt } from "@/ui/Illustrations";
import { ErrorNote, Loading } from "@/ui/kit";
import { F } from "@/ui/theme";
import { CountChips, EmptyCard, SellerPage, W, WCard } from "@/features/seller/kit";

type Kind = "order" | "listing" | "message" | "account";
const KINDS: Record<Kind, { label: string; Icon: any }> = {
  order: { label: "Orders", Icon: ShoppingCart },
  listing: { label: "Listings", Icon: ClipboardList },
  message: { label: "Messages", Icon: Inbox },
  account: { label: "Account", Icon: Users },
};
const kindOf = (n: any): Kind => (n.type in KINDS ? n.type : "account");
const dayLabel = (v: string) => {
  const d = new Date(v).toDateString();
  if (d === new Date().toDateString()) return "Today";
  if (d === new Date(Date.now() - 86400000).toDateString()) return "Yesterday";
  return new Date(v).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
};

export default function SellerNotifications() {
  const [items, setItems] = useState<any[] | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<"all" | Kind>("all");
  const load = useCallback(async () => {
    try {
      const { data } = await api<any[]>("seller", "/api/seller/notifications");
      setItems(data || []);
      setError("");
      markSeen("seller");
      // Shown as new this time; marked read on the server for next time.
      if ((data || []).some((n: any) => !n.read_at)) api("seller", "/api/seller/notifications/read", { method: "POST", body: {} }).catch(() => null);
    } catch (e: any) {
      setError(e.message);
    }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const all = useMemo(() => items || [], [items]);
  const rows = useMemo(() => all.filter((n) => filter === "all" || kindOf(n) === filter), [all, filter]);
  const count = (k: "all" | Kind) => (k === "all" ? all.length : all.filter((n) => kindOf(n) === k).length);
  const days = rows.map((n) => dayLabel(n.created_at));

  return (
    <SellerPage tabs title="Notifications" onRefresh={load}>
      {error ? <ErrorNote message={error} onRetry={load} /> : null}
      <WCard flush>
        <View style={{ padding: 14, borderBottomWidth: 1, borderBottomColor: W.line }}>
          <CountChips options={[["all", "All", count("all")], ...(Object.keys(KINDS) as Kind[]).map((k) => [k, KINDS[k].label, count(k)] as [Kind, string, number])]} value={filter} onChange={setFilter} />
        </View>
        {!items ? <Loading /> : !rows.length ? (
          <EmptyCard art={<EmptyArt kind={all.length ? "search" : "bell"} width={120} />} title={all.length ? "Nothing here" : "No notifications yet"}
            text={all.length ? "Try another filter." : "Updates about your account, listings, orders and messages appear here."} />
        ) : (
          <View style={{ paddingVertical: 8 }}>
            {rows.map((n, i) => {
              const head = days[i] !== days[i - 1] ? days[i] : "";
              const { Icon } = KINDS[kindOf(n)];
              const to = appLink("seller", n.link);
              const fresh = !n.read_at;
              return (
                <View key={n.id}>
                  {head ? <Text style={st.day}>{head.toUpperCase()}</Text> : null}
                  <Pressable onPress={to ? () => router.push(to as any) : undefined} accessibilityRole={to ? "button" : undefined}
                    style={({ pressed }) => [st.item, fresh && st.itemNew, pressed && to && { opacity: 0.85 }]}>
                    <View style={[st.icon, fresh && { backgroundColor: W.green }]}><Icon size={18} color={fresh ? "#fff" : W.green} strokeWidth={1.9} /></View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={st.title}>{n.title}</Text>
                      {n.body ? <Text style={st.body}>{n.body}</Text> : null}
                      <Text style={st.time}>{timeAgo(n.created_at)}</Text>
                    </View>
                    {fresh ? <View style={st.new}><Text style={st.newText}>New</Text></View> : null}
                    {to ? <ChevronRight size={17} color={W.faint} /> : null}
                  </Pressable>
                </View>
              );
            })}
          </View>
        )}
      </WCard>
    </SellerPage>
  );
}

const st = StyleSheet.create({
  day: { fontFamily: F.bold, fontSize: 12, letterSpacing: 0.6, color: W.muted, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8 },
  item: { flexDirection: "row", alignItems: "flex-start", gap: 12, marginHorizontal: 6, marginBottom: 6, paddingHorizontal: 12, paddingVertical: 12, borderRadius: 12, borderLeftWidth: 3, borderLeftColor: "transparent" },
  itemNew: { backgroundColor: "#F0F7EC", borderLeftColor: W.green },
  icon: { width: 38, height: 38, borderRadius: 10, backgroundColor: W.greenSoft, alignItems: "center", justifyContent: "center" },
  title: { fontFamily: F.bold, fontSize: 15, color: W.ink, lineHeight: 20 },
  body: { fontFamily: F.regular, fontSize: 13.5, color: W.muted, marginTop: 3, lineHeight: 19 },
  time: { fontFamily: F.regular, fontSize: 12, color: W.faint, marginTop: 5 },
  new: { backgroundColor: W.greenTint, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, alignSelf: "center" },
  newText: { fontFamily: F.bold, fontSize: 11, color: W.green },
});
