// Admin 05 Sellers: Waiting / Approved / Rejected, with Approve and Reject
// for sign-ups (rejecting needs a reason; the seller is told).
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { shortDate } from "@/lib/format";
import Ask from "@/features/admin/Ask";
import Shell, { openWebAdmin } from "@/features/admin/Shell";
import Table, { RowButton } from "@/features/admin/Table";
import { Button, Chips, ErrorNote, Note } from "@/ui/kit";

type Tab = "pending" | "approved" | "rejected";
const masked = (p?: string) => { const d = String(p || "").replace(/\D/g, ""); return d.length >= 7 ? `${d.slice(0, 3)} •••• ${d.slice(-3)}` : p || ""; };

export default function AdminSellers() {
  const [tab, setTab] = useState<Tab>("pending");
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<any[] | null>(null);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [rejecting, setRejecting] = useState<any>(null);
  const load = useCallback(async () => {
    setError("");
    try { setRows((await api<any[]>("admin", `/api/admin/sellers?account=${tab}${q ? `&q=${encodeURIComponent(q)}` : ""}`)).data); } catch (e: any) { setError(e.message); }
  }, [tab, q]);
  useEffect(() => { const t = setTimeout(load, q ? 350 : 0); return () => clearTimeout(t); }, [load, q]);

  async function decide(row: any, action: "approve" | "reject", note = "") {
    const res = await api("admin", `/api/admin/sellers/${row.id}/account`, { method: "PATCH", body: { action, note } });
    setDone(res.message || (action === "approve" ? "Approved." : "Rejected."));
    setRejecting(null);
    load();
  }

  return (
    <Shell active="sellers" title="Sellers" search={{ value: q, onChange: setQ, placeholder: "Search sellers" }}
      action={<Button title="Add seller" small onPress={() => openWebAdmin("/admin/sellers?new=1")} />}>
      <Chips<Tab> options={[["pending", "Waiting"], ["approved", "Approved"], ["rejected", "Rejected"]]} value={tab} onChange={(t) => { setTab(t); setRows(null); }} />
      {error ? <ErrorNote message={error} onRetry={load} /> : null}
      {done ? <Note tone="good">{done}</Note> : null}
      <Table rows={rows} keyOf={(r) => r.id} empty={tab === "pending" ? "No sellers waiting." : "No sellers here."} onPress={(r) => openWebAdmin(`/admin/sellers?id=${r.id}`)}
        columns={[
          { key: "biz", label: "Business", flex: 1.8, render: (r) => r.business_name || r.name },
          { key: "contact", label: "Contact", flex: 1.3, render: (r) => masked(r.phone) },
          { key: "province", label: "Province", render: (r) => r.province },
          { key: "applied", label: tab === "pending" ? "Applied" : "Listings", render: (r) => (tab === "pending" ? shortDate(r.created_at) : `${r.published_count || 0} live`) },
        ]}
        actions={tab === "pending" ? (r) => (
          <>
            <RowButton title="Approve" primary onPress={() => decide(r, "approve").catch((e) => setError(e.message))} />
            <RowButton title="Reject" onPress={() => setRejecting(r)} />
          </>
        ) : undefined} />
      <Ask visible={!!rejecting} title={`Reject ${rejecting?.business_name || rejecting?.name || ""}?`} hint="They're emailed your reason." confirm="Reject"
        onCancel={() => setRejecting(null)} onConfirm={(note) => decide(rejecting, "reject", note)} />
    </Shell>
  );
}
