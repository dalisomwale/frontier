// Admin 08 Transactions: every payment attempt at checkout, by state.
// A transaction's full history opens in the web admin.
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { kwacha, shortDate } from "@/lib/format";
import Shell, { openWebAdmin } from "@/features/admin/Shell";
import Table from "@/features/admin/Table";
import { Badge, Chips, ErrorNote } from "@/ui/kit";
import { Tone } from "@/ui/theme";

type Tab = "" | "paid" | "pending" | "failed";
const STATE: Record<string, [string, Tone]> = { paid: ["Paid", "good"], pending: ["Pending", "warn"], failed: ["Failed", "bad"], unpaid: ["Unpaid", "off"] };
const METHOD: Record<string, string> = { airtel: "Airtel Money", mtn: "MTN MoMo", zamtel: "Zamtel Kwacha" };

export default function AdminTransactions() {
  const [tab, setTab] = useState<Tab>("");
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<any[] | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const qs = [tab ? `status=${tab}` : "", q ? `q=${encodeURIComponent(q)}` : ""].filter(Boolean).join("&");
      setRows((await api<any[]>("admin", `/api/admin/transactions${qs ? `?${qs}` : ""}`)).data || []);
    } catch (e: any) {
      setError(e.message);
    }
  }, [tab, q]);
  useEffect(() => { const t = setTimeout(load, q ? 350 : 0); return () => clearTimeout(t); }, [load, q]);

  return (
    <Shell active="transactions" title="Transactions" search={{ value: q, onChange: setQ, placeholder: "Search payments" }}>
      <Chips<Tab> options={[["", "All"], ["paid", "Paid"], ["pending", "Pending"], ["failed", "Failed"]]} value={tab} onChange={setTab} />
      {error ? <ErrorNote message={error} onRetry={load} /> : null}
      <Table rows={rows} keyOf={(r) => r.id} empty="No payments here." onPress={(r) => openWebAdmin(`/admin/transactions?id=${r.id}`)}
        columns={[
          { key: "ref", label: "Reference", flex: 1.1, render: (r) => r.payment_reference || r.reference },
          { key: "order", label: "Order", render: (r) => r.reference },
          { key: "buyer", label: "Customer", flex: 1.3, render: (r) => r.full_name },
          { key: "method", label: "Method", flex: 1.1, render: (r) => (r.payment_method === "card" ? "Card" : METHOD[r.mobile_operator] || "Mobile money") },
          { key: "amount", label: "Amount", render: (r) => kwacha(r.total) },
          { key: "date", label: "Date", flex: 0.8, hideNarrow: true, render: (r) => shortDate(r.created_at) },
          { key: "status", label: "Status", flex: 0.8, render: (r) => { const [l, t] = STATE[r.payment_status] || [r.payment_status, "off"]; return <Badge label={l} tone={t} />; } },
        ]} />
    </Shell>
  );
}
