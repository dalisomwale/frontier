// Admin 13 Transport providers: approved, waiting (approve or reject) and
// suspended. Details open in the web admin.
import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { api } from "@/lib/api";
import Ask from "@/features/admin/Ask";
import Shell, { openWebAdmin } from "@/features/admin/Shell";
import Table, { RowButton } from "@/features/admin/Table";
import { Badge, Chips, ErrorNote, Note } from "@/ui/kit";
import { Tone } from "@/ui/theme";

type Tab = "approved" | "pending" | "suspended";
const STATE: Record<string, [string, Tone]> = { approved: ["Approved", "good"], pending: ["Waiting", "warn"], rejected: ["Rejected", "bad"], suspended: ["Suspended", "bad"] };

export default function AdminProviders() {
  const [tab, setTab] = useState<Tab>("approved");
  const [q, setQ] = useState("");
  const [all, setAll] = useState<any[] | null>(null);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [rejecting, setRejecting] = useState<any>(null);

  const load = useCallback(async () => {
    setError("");
    try { setAll((await api<any[]>("admin", "/api/admin/transport/providers")).data || []); } catch (e: any) { setError(e.message); }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function decide(p: any, action: "approve" | "reject", note = "") {
    const res = await api("admin", `/api/admin/transport/providers/${p.id}/status`, { method: "PATCH", body: { action, note } });
    setDone(res.message || "Saved.");
    setRejecting(null);
    load();
  }

  const s = q.toLowerCase();
  const rows = all
    ? all.filter((p) => (tab === "suspended" ? ["suspended", "rejected"].includes(p.status) : p.status === tab))
        .filter((p) => !s || `${p.name} ${p.district} ${p.province} ${p.phone}`.toLowerCase().includes(s))
    : null;
  const waiting = (all || []).filter((p) => p.status === "pending").length;

  return (
    <Shell active="providers" title="Transport providers" search={{ value: q, onChange: setQ, placeholder: "Search providers" }}>
      <Chips<Tab> options={[["approved", "Approved"], ["pending", waiting ? `Waiting (${waiting})` : "Waiting"], ["suspended", "Suspended"]]} value={tab} onChange={setTab} />
      {error ? <ErrorNote message={error} onRetry={load} /> : null}
      {done ? <Note tone="good">{done}</Note> : null}
      <Table rows={rows} keyOf={(r) => r.id} empty={tab === "pending" ? "Nobody waiting for approval." : "No providers here."}
        columns={[
          { key: "name", label: "Provider", flex: 1.8, render: (r) => r.name },
          { key: "veh", label: "Vehicles", flex: 0.7, render: (r) => String(Array.isArray(r.vehicles) ? r.vehicles.length : r.vehicles ?? 0) },
          { key: "base", label: "Base", render: (r) => r.district || r.province },
          { key: "rating", label: "Rating", flex: 0.7, render: (r) => (r.rating ? Number(r.rating).toFixed(1) : "–") },
          { key: "status", label: "Status", render: (r) => { const [l, t] = STATE[r.status] || [r.status, "off"]; return <Badge label={l} tone={t} />; } },
        ]}
        actions={(r) => r.status === "pending" ? (
          <>
            <RowButton title="Approve" primary onPress={() => decide(r, "approve").catch((e) => setError(e.message))} />
            <RowButton title="Reject" onPress={() => setRejecting(r)} />
          </>
        ) : <RowButton title="View" onPress={() => openWebAdmin(`/admin/transport-providers?id=${r.id}`)} />} />
      <Ask visible={!!rejecting} title={`Reject ${rejecting?.name || ""}?`} hint="The provider is told your reason." confirm="Reject"
        onCancel={() => setRejecting(null)} onConfirm={(note) => decide(rejecting, "reject", note)} />
    </Shell>
  );
}
