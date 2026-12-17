// Admin 20 Feedback: buyers' ratings of Frontier (per order) and of the
// transport providers. A rating can be hidden from the averages.
import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { useFocusEffect } from "expo-router";
import { api } from "@/lib/api";
import { shortDate } from "@/lib/format";
import Shell from "@/features/admin/Shell";
import Table, { RowButton } from "@/features/admin/Table";
import { Chips, ErrorNote, Note, Stat } from "@/ui/kit";

type Tab = "platform" | "provider";

export default function AdminFeedback() {
  const [tab, setTab] = useState<Tab>("platform");
  const [rows, setRows] = useState<any[] | null>(null);
  const [sum, setSum] = useState<any>(null);
  const [disputes, setDisputes] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  const load = useCallback(async () => {
    setError("");
    setRows(null);
    try {
      const res: any = await api<any[]>("admin", `/api/admin/transport/ratings?type=${tab}`);
      setRows(res.data || []);
      setSum(res.summary || null);
    } catch (e: any) {
      setError(e.message);
    }
  }, [tab]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  useEffect(() => {
    api<any[]>("admin", "/api/admin/transport/bookings?group=disputed&limit=200").then(({ data }) => setDisputes((data || []).length)).catch(() => null);
  }, []);

  async function hide(r: any) {
    try {
      const res = await api("admin", `/api/admin/transport/ratings/${tab}/${r.id}`, { method: "PATCH", body: { hidden: !r.hidden } });
      setDone(res.message || "Saved.");
      load();
    } catch (e: any) {
      setError(e.message);
    }
  }

  return (
    <Shell active="feedback" title="Feedback">
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
        <Stat dark label="Average rating" value={sum?.average != null ? Number(sum.average).toFixed(1) : "–"} style={{ minWidth: 160 }} />
        <Stat label="Ratings" value={sum ? String(sum.count) : "–"} style={{ minWidth: 140 }} />
        <Stat label="Open disputes" value={disputes == null ? "–" : String(disputes)} style={{ minWidth: 140 }} />
      </View>
      <Chips<Tab> options={[["platform", "Orders"], ["provider", "Transport"]]} value={tab} onChange={setTab} />
      {error ? <ErrorNote message={error} onRetry={load} /> : null}
      {done ? <Note tone="good">{done}</Note> : null}
      <Table rows={rows} keyOf={(r) => r.id} empty="No ratings yet."
        columns={[
          { key: "from", label: "From", flex: 1.2, render: (r) => r.buyer || "–" },
          { key: "about", label: "About", flex: 1.2, render: (r) => (tab === "provider" ? `${r.provider} · ${r.reference}` : `Order ${r.reference}`) },
          { key: "stars", label: "Rating", flex: 0.6, render: (r) => String(r.stars) },
          { key: "text", label: "Comment", flex: 2.4, render: (r) => r.feedback || "–" },
          { key: "date", label: "Date", flex: 0.7, hideNarrow: true, render: (r) => shortDate(r.created_at) },
        ]}
        actions={(r) => <RowButton title={r.hidden ? "Show" : "Hide"} onPress={() => hide(r)} />} />
    </Shell>
  );
}
