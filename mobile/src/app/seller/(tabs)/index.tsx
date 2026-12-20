// Seller 01 Dashboard: a big Add a listing button, what they've earned and
// are owed, live listings and new orders (each opens its list), and the
// things that need them now.
import { useCallback, useState } from "react";
import { Pressable, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Image } from "expo-image";
import { Bell, ChartColumn, CircleCheck, MessageSquare, Plus, TriangleAlert } from "lucide-react-native";
import { api, fileUrl } from "@/lib/api";
import { compactKwacha, firstName } from "@/lib/format";
import { useSession } from "@/lib/session";
import { nextStep, SellerOrder, toHandOver } from "@/lib/sellerOrders";
import { Button, ErrorNote, H1, H2, Note, Row, Screen, Stat, Txt } from "@/ui/kit";
import { C, S } from "@/ui/theme";

export default function SellerHome() {
  const { accounts } = useSession();
  const me = accounts.seller || {};
  const [money, setMoney] = useState<{ earned: number; due: number } | null>(null);
  const [summary, setSummary] = useState<any>(null);
  const [orders, setOrders] = useState<SellerOrder[]>([]);
  const [listings, setListings] = useState<any[]>([]);
  const [unread, setUnread] = useState(0);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (pull = false) => {
    if (pull) setRefreshing(true);
    setError("");
    try {
      const [s, o, l, a, n] = await Promise.all([
        api("seller", "/api/seller/summary"),
        api<SellerOrder[]>("seller", "/api/seller/orders"),
        api<any[]>("seller", "/api/seller/listings"),
        api("seller", "/api/seller/analytics?range=all").catch(() => null),
        api<any[]>("seller", "/api/seller/notifications").catch(() => null),
      ]);
      setSummary(s.data);
      setOrders(o.data || []);
      setListings(l.data || []);
      if (a) setMoney({ earned: a.data.lifetime.revenue, due: a.data.payouts.owed + a.data.payouts.pending_handover });
      if (n) setUnread((n.data || []).filter((x: any) => !x.read_at).length);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const open = orders.filter(toHandOver);
  const fresh = orders.filter((o) => o.paid && !o.sent_at && !o.handed_over_at && o.status !== "cancelled").length;
  const fixes = listings.filter((l) => l.review_status === "rejected" || l.review_status === "changes_requested");
  const pending = me.account_status === "pending";

  return (
    <Screen tabs refreshing={refreshing} onRefresh={() => load(true)}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: S.md }}>
        <Image source={require("../../../../assets/logo-mark.png")} style={{ width: 38, height: 38, borderRadius: 19 }} accessibilityLabel="Frontier" />
        <Pressable onPress={() => router.push("/seller/notifications")} accessibilityRole="button" accessibilityLabel={unread ? `Notifications, ${unread} new` : "Notifications"} hitSlop={10}>
          <Bell size={22} color={C.ink} />
          {unread ? <View style={{ position: "absolute", top: -2, right: -2, width: 8, height: 8, borderRadius: 4, backgroundColor: C.dot }} /> : null}
        </Pressable>
      </View>
      <H1 style={{ marginTop: S.lg, marginBottom: S.lg }}>Hi, {firstName(me.name)}</H1>
      {error ? <ErrorNote message={error} onRetry={() => load()} /> : null}
      {pending ? <Note tone="warn">Frontier is checking your account. You can add listings now; they go live once you’re approved.</Note> : null}
      {me.account_status === "rejected" ? <Note tone="bad">{me.account_note || "Your seller account wasn't approved. Contact Frontier for help."}</Note> : null}

      {me.account_status !== "rejected" ? (
        <Button title="Add a listing" icon={<Plus size={20} color="#fff" />} style={{ marginBottom: S.lg }} onPress={() => router.push("/seller/listing/new")} />
      ) : null}

      <View style={{ flexDirection: "row", gap: 12 }}>
        <Stat dark label="You earn" value={money ? compactKwacha(money.earned) : "–"} onPress={() => router.push("/seller/insights")} />
        <Stat label="To be paid" value={money ? compactKwacha(money.due) : "–"} onPress={() => router.push("/seller/insights")} />
      </View>
      <View style={{ flexDirection: "row", gap: 12, marginTop: 12 }}>
        <Stat label="Live listings" value={summary ? String(summary.listings.live) : "–"} onPress={() => router.navigate("/seller/listings")} />
        <Stat label="New orders" value={String(fresh)} onPress={() => router.navigate("/seller/orders")} />
      </View>

      <H2 style={{ marginTop: S.xl, marginBottom: 2 }}>Needs you</H2>
      {!open.length && !fixes.length && !summary?.messages?.unread ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 12 }}>
          <CircleCheck size={22} color={C.green} /><Txt style={{ color: C.muted }}>All done</Txt>
        </View>
      ) : null}
      {open.map((o) => (
        <Row key={o.id} image={fileUrl(o.thumb_path) || ""} title={o.can_hand_over ? "Mark as handed over" : o.can_send ? "Hand it over" : nextStep(o)}
          subtitle={`${o.title} × ${o.quantity}`} chevron onPress={() => router.push(`/seller/order/${o.id}`)} />
      ))}
      {fixes.map((l) => (
        <Row key={`l${l.id}`} icon={<TriangleAlert size={18} color={C.orange} />} title="Listing sent back" subtitle={l.review_note || l.title} chevron onPress={() => router.push(`/seller/listing/${l.id}`)} />
      ))}
      {summary?.messages?.unread ? (
        <Row icon={<MessageSquare size={18} color={C.green} />} title={`${summary.messages.unread} new message${summary.messages.unread === 1 ? "" : "s"}`} subtitle="From customers, through Frontier" chevron onPress={() => router.navigate("/seller/messages")} />
      ) : null}
      <Row icon={<ChartColumn size={18} color={C.green} />} title="Your analytics" subtitle="Sales, visitors and what sells" chevron last onPress={() => router.push("/seller/insights")} />
    </Screen>
  );
}
