// Admin 07 Transport: Providers (approve or reject new ones), Pricing (how
// transport is priced now; edited in the web admin), Bookings.
import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { api } from "@/lib/api";
import { kwacha } from "@/lib/format";
import Ask from "@/features/admin/Ask";
import Shell, { openWebAdmin } from "@/features/admin/Shell";
import Table, { RowButton } from "@/features/admin/Table";
import { Badge, Button, Card, Chips, ErrorNote, H2, Note, Small, Stat } from "@/ui/kit";
import { S, Tone } from "@/ui/theme";

type Tab = "providers" | "pricing" | "bookings";
const STATE: Record<string, [string, Tone]> = { approved: ["Approved", "good"], pending: ["Waiting", "warn"], rejected: ["Rejected", "bad"], suspended: ["Suspended", "bad"] };

export default function AdminTransport() {
  const [tab, setTab] = useState<Tab>("providers");
  const [q, setQ] = useState("");
  const [providers, setProviders] = useState<any[] | null>(null);
  const [bookings, setBookings] = useState<any[] | null>(null);
  const [overview, setOverview] = useState<any>(null);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [rejecting, setRejecting] = useState<any>(null);

  const load = useCallback(async () => {
    setError("");
    try {
      if (tab === "providers") {
        const list = (await api<any[]>("admin", "/api/admin/transport/providers")).data || [];
        const s = q.toLowerCase();
        setProviders((s ? list.filter((p) => `${p.name} ${p.district} ${p.province} ${p.phone}`.toLowerCase().includes(s)) : list)
          .sort((a, b) => (a.status === "pending" ? -1 : 0) - (b.status === "pending" ? -1 : 0)));
      } else if (tab === "bookings") {
        setBookings((await api<any[]>("admin", `/api/admin/transport/bookings?limit=100${q ? `&q=${encodeURIComponent(q)}` : ""}`)).data);
      } else {
        setOverview((await api("admin", "/api/admin/transport/overview")).data);
      }
    } catch (e: any) {
      setError(e.message);
    }
  }, [tab, q]);
  useEffect(() => { const t = setTimeout(load, q ? 350 : 0); return () => clearTimeout(t); }, [load, q]);

  async function decide(p: any, action: "approve" | "reject", note = "") {
    const res = await api("admin", `/api/admin/transport/providers/${p.id}/status`, { method: "PATCH", body: { action, note } });
    setDone(res.message || "Saved.");
    setRejecting(null);
    load();
  }

  return (
    <Shell active="transport" title="Transport" search={tab === "pricing" ? undefined : { value: q, onChange: setQ, placeholder: tab === "providers" ? "Search providers" : "Search bookings" }}>
      <Chips<Tab> options={[["providers", "Providers"], ["pricing", "Pricing"], ["bookings", "Bookings"]]} value={tab} onChange={setTab} />
      {error ? <ErrorNote message={error} onRetry={load} /> : null}
      {done ? <Note tone="good">{done}</Note> : null}

      {tab === "providers" ? (
        <Table rows={providers} keyOf={(r) => r.id} empty="No transport providers yet."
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
      ) : null}

      {tab === "bookings" ? (
        <Table rows={bookings} keyOf={(r) => r.id} empty="No transport bookings yet." onPress={(r) => openWebAdmin(`/admin/transport?id=${r.id}`)}
          columns={[
            { key: "ref", label: "Booking", flex: 0.9, render: (r) => r.reference },
            { key: "route", label: "Route", flex: 2, render: (r) => `${r.from_area || ""} → ${r.to_area || ""}` },
            { key: "prov", label: "Provider", flex: 1.3, render: (r) => r.provider_name || "Not assigned" },
            { key: "fee", label: "Fee", render: (r) => kwacha(r.fee) },
            { key: "status", label: "Status", flex: 1.2, render: (r) => <Badge label={r.status_label} tone={r.group === "completed" ? "good" : r.delayed || r.unaccepted ? "bad" : "info"} /> },
          ]} />
      ) : null}

      {tab === "pricing" && overview ? (
        <>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            <Stat label="Transport fees" value={kwacha(overview.money?.fees)} style={{ minWidth: 150 }} />
            <Stat label="Owed to providers" value={kwacha(overview.money?.owed_providers)} style={{ minWidth: 150 }} />
            <Stat label="Refunds due" value={kwacha(overview.money?.refunds_due)} style={{ minWidth: 150 }} />
          </View>
          <Card>
            <H2>{overview.pricing_mode === "rates" ? "Rates per vehicle type" : "Distance bands"}</H2>
            <Small style={{ marginTop: 4, marginBottom: S.md }}>
              {overview.pricing_mode === "rates" ? `${overview.rated_types || 0} vehicle types have rates.` : `${(overview.bands || []).length || 0} price bands in use.`}
              {overview.enabled === false ? " Transport is switched off." : ""}
            </Small>
            <Button title="Edit pricing and settings" variant="outline" onPress={() => openWebAdmin("/admin/transport-pricing")} />
          </Card>
        </>
      ) : null}

      <Ask visible={!!rejecting} title={`Reject ${rejecting?.name || ""}?`} hint="The provider is told your reason." confirm="Reject"
        onCancel={() => setRejecting(null)} onConfirm={(note) => decide(rejecting, "reject", note)} />
    </Shell>
  );
}
