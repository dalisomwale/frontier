// Admin 06 Customers: buyers with their orders and spending.
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { kwacha } from "@/lib/format";
import Shell, { openWebAdmin } from "@/features/admin/Shell";
import Table from "@/features/admin/Table";
import { Badge, ErrorNote } from "@/ui/kit";

const masked = (p?: string) => { const d = String(p || "").replace(/\D/g, ""); return d.length >= 7 ? `${d.slice(0, 3)} •••• ${d.slice(-3)}` : p || ""; };

export default function AdminCustomers() {
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<any[] | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setError("");
    try { setRows((await api<any[]>("admin", `/api/admin/customers${q ? `?q=${encodeURIComponent(q)}` : ""}`)).data); } catch (e: any) { setError(e.message); }
  }, [q]);
  useEffect(() => { const t = setTimeout(load, q ? 350 : 0); return () => clearTimeout(t); }, [load, q]);

  return (
    <Shell active="customers" title="Customers" search={{ value: q, onChange: setQ, placeholder: "Search customers" }}>
      {error ? <ErrorNote message={error} onRetry={load} /> : null}
      <Table rows={rows} keyOf={(r) => r.id} empty="No customers yet." onPress={(r) => openWebAdmin(`/admin/customers?id=${r.id}`)}
        columns={[
          { key: "name", label: "Name", flex: 1.6, render: (r) => r.full_name },
          { key: "phone", label: "Phone", flex: 1.2, render: (r) => masked(r.phone) },
          { key: "email", label: "Email", flex: 1.8, render: (r) => r.email, hideNarrow: true },
          { key: "orders", label: "Orders", flex: 0.7, render: (r) => String(r.orders || 0) },
          { key: "spent", label: "Spent", render: (r) => kwacha(r.spent) },
          { key: "state", label: "Status", flex: 0.9, render: (r) => (r.active === false || r.status !== "active" ? <Badge label="Off" tone="off" /> : <Badge label="Active" tone="good" />) },
        ]} />
    </Shell>
  );
}
