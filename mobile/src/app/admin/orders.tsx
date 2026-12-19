// Admin 03 Orders: All / New / Paid / Completed / Cancelled, with payment
// and delivery state. An order opens in the web admin (handover, payouts,
// payment checks, PDF receipts).
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { kwacha } from "@/lib/format";
import { router } from "expo-router";
import Shell from "@/features/admin/Shell";
import Table from "@/features/admin/Table";
import { Badge, Chips, ErrorNote } from "@/ui/kit";

type Tab = "" | "new" | "paid" | "completed" | "cancelled";

const pay = (o: any) => o.payment_status === "paid" ? <Badge label="Paid" tone="good" /> : o.payment_status === "failed" ? <Badge label="Failed" tone="bad" /> : o.payment_status === "pending" ? <Badge label="Waiting" tone="warn" /> : <Badge label="Unpaid" tone="off" />;
const delivery = (o: any) => o.status === "cancelled" ? <Badge label="Cancelled" tone="off" />
  : o.status === "completed" || o.handed_over_at ? <Badge label="Completed" tone="good" />
  : o.received_at ? <Badge label="Delivered" tone="good" />
  : o.sent_at ? <Badge label={o.transport_booking_id ? "In transit" : "Handed over"} tone="warn" />
  : <Badge label="Not started" tone="off" />;

export default function AdminOrders() {
  const [tab, setTab] = useState<Tab>("");
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<any[] | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setError("");
    try {
      const sp = new URLSearchParams({ limit: "100" });
      if (tab) sp.set("status", tab);
      if (q) sp.set("q", q);
      setRows((await api<any[]>("admin", `/api/admin/orders?${sp}`)).data);
    } catch (e: any) {
      setError(e.message);
    }
  }, [tab, q]);
  useEffect(() => { const t = setTimeout(load, q ? 350 : 0); return () => clearTimeout(t); }, [load, q]);

  return (
    <Shell active="orders" title="Orders" search={{ value: q, onChange: setQ, placeholder: "Search orders" }}>
      <Chips<Tab> options={[["", "All"], ["new", "New"], ["paid", "Paid"], ["completed", "Completed"], ["cancelled", "Cancelled"]]} value={tab} onChange={(t) => { setTab(t); setRows(null); }} />
      {error ? <ErrorNote message={error} onRetry={load} /> : null}
      <Table rows={rows} keyOf={(r) => r.id} empty="No orders here." onPress={(r) => router.push(`/admin/order/${r.id}`)}
        columns={[
          { key: "ref", label: "Order", render: (r) => r.reference },
          { key: "buyer", label: "Customer", flex: 1.3, render: (r) => r.full_name },
          { key: "items", label: "Items", flex: 2, render: (r) => `${r.livestock_title} × ${r.quantity}` },
          { key: "total", label: "Total", render: (r) => kwacha(r.total) },
          { key: "payment", label: "Payment", render: pay },
          { key: "delivery", label: "Delivery", render: delivery },
        ]} />
    </Shell>
  );
}
