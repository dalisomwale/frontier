// Admin 12 Deliveries: on the go, requests sent to providers and waiting,
// and the history. A delivery opens in the web admin.
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import Shell, { openWebAdmin } from "@/features/admin/Shell";
import Table from "@/features/admin/Table";
import { Badge, Chips, ErrorNote } from "@/ui/kit";
import { Tone } from "@/ui/theme";

type Tab = "active" | "pending" | "history";
const IN: Record<Tab, string[]> = { active: ["accepted", "active", "disputed"], pending: ["pending", "unpaid"], history: ["completed", "closed"] };

function tone(r: any): Tone {
  if (r.group === "completed") return "good";
  if (r.group === "closed") return "off";
  if (r.group === "disputed" || r.delayed || r.unaccepted) return "bad";
  return r.group === "active" ? "warn" : "info";
}

export default function AdminDeliveries() {
  const [tab, setTab] = useState<Tab>("active");
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<any[] | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try { setRows((await api<any[]>("admin", `/api/admin/transport/bookings?limit=200${q ? `&q=${encodeURIComponent(q)}` : ""}`)).data || []); } catch (e: any) { setError(e.message); }
  }, [q]);
  useEffect(() => { const t = setTimeout(load, q ? 350 : 0); return () => clearTimeout(t); }, [load, q]);

  const list = rows ? rows.filter((r) => IN[tab].includes(r.group)) : null;
  return (
    <Shell active="deliveries" title="Deliveries" search={{ value: q, onChange: setQ, placeholder: "Search deliveries" }}>
      <Chips<Tab> options={[["active", "Active"], ["pending", "Requests sent"], ["history", "History"]]} value={tab} onChange={setTab} />
      {error ? <ErrorNote message={error} onRetry={load} /> : null}
      <Table rows={list} keyOf={(r) => r.id} empty={tab === "active" ? "Nothing on the road." : tab === "pending" ? "No requests waiting." : "No finished deliveries yet."}
        onPress={(r) => openWebAdmin(`/admin/transport?id=${r.id}`)}
        columns={[
          { key: "ref", label: "Delivery", flex: 0.9, render: (r) => r.reference },
          { key: "route", label: "Route", flex: 2.2, render: (r) => `${r.from_area || ""} → ${r.to_area || ""}` },
          { key: "prov", label: "Provider", flex: 1.3, render: (r) => r.provider_name || "–" },
          { key: "status", label: "Status", flex: 1.3, render: (r) => <Badge label={r.status_label} tone={tone(r)} /> },
        ]} />
    </Shell>
  );
}
