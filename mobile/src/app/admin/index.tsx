// Admin 01 Dashboard: sales this month, orders, pending reviews, new
// inquiries; sales over time; recent inquiries.
import { useCallback, useState } from "react";
import { useWindowDimensions, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { MessageSquare } from "lucide-react-native";
import { api } from "@/lib/api";
import { compactKwacha, kwacha, timeAgo } from "@/lib/format";
import Shell from "@/features/admin/Shell";
import { ColumnChart } from "@/ui/Bars";
import { Card, ErrorNote, H2, Loading, Row, Stat } from "@/ui/kit";
import { C, S } from "@/ui/theme";

export default function AdminDashboard() {
  const { width } = useWindowDimensions();
  const [d, setD] = useState<any>(null);
  const [ins, setIns] = useState<any>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setError("");
    try {
      const [a, b] = await Promise.all([api("admin", "/api/admin/dashboard"), api("admin", "/api/admin/dashboard/insights?range=30d")]);
      setD(a.data);
      setIns(b.data);
    } catch (e: any) {
      setError(e.message);
    }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const twoCol = width >= 980;
  return (
    <Shell active="dashboard" title="Dashboard">
      {error ? <ErrorNote message={error} onRetry={load} /> : null}
      {!d || !ins ? <Loading /> : (
        <>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            <Stat label="Sales, last 30 days" value={kwacha(ins.current.revenue)} style={{ minWidth: 160 }} />
            <Stat label="Orders" value={String(ins.current.orders)} style={{ minWidth: 120 }} />
            <Stat label="Pending reviews" value={String((d.stats.pending_listings || 0) + (d.stats.pending_sellers || 0))} style={{ minWidth: 120 }} />
            <Stat label="New inquiries" value={String(d.stats.new_inquiries)} style={{ minWidth: 120 }} />
          </View>
          <View style={{ flexDirection: twoCol ? "row" : "column", gap: S.md }}>
            <Card style={{ flex: 1.3 }}>
              <H2 style={{ marginBottom: S.md }}>Sales over time</H2>
              <ColumnChart values={(ins.series || []).map((x: any) => Number(x.revenue) || 0)} height={170} format={compactKwacha} empty="No paid orders in the last 30 days." />
            </Card>
            <Card style={{ flex: 1 }}>
              <H2 style={{ marginBottom: 4 }}>Recent inquiries</H2>
              {(d.recentInquiries || []).slice(0, 5).map((q: any, i: number, all: any[]) => (
                <Row key={q.id} icon={<MessageSquare size={17} color={C.green} />} title={q.livestock_title || "General"} subtitle={`${q.full_name} · ${timeAgo(q.created_at)}`}
                  last={i === all.length - 1} onPress={() => router.replace({ pathname: "/admin/inquiries", params: { id: String(q.id) } })} />
              ))}
            </Card>
          </View>
          <Card>
            <H2 style={{ marginBottom: 4 }}>Owed to sellers</H2>
            <Row title={kwacha(ins.owed?.amount)} subtitle={`${ins.owed?.sellers || 0} sellers waiting`} chevron last onPress={() => router.replace("/admin/payouts")} />
          </Card>
        </>
      )}
    </Shell>
  );
}
