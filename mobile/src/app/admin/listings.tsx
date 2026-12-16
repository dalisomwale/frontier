// Admin 02 Listings: Pending review / Live / Unpublished / Rejected, with
// Approve and Reject for listings waiting for review. Editing and adding
// listings open the web admin (photos, sellers, all the fields).
import { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";
import { api, fileUrl } from "@/lib/api";
import { kwacha } from "@/lib/format";
import Ask from "@/features/admin/Ask";
import Shell, { openWebAdmin } from "@/features/admin/Shell";
import Table, { RowButton } from "@/features/admin/Table";
import { Badge, Button, Chips, ErrorNote, Note, Thumb } from "@/ui/kit";
import { C, F } from "@/ui/theme";

type Tab = "pending" | "live" | "unpublished" | "rejected";
const QUERY: Record<Tab, string> = { pending: "review=pending", live: "status=published&review=approved", unpublished: "status=unpublished&review=approved", rejected: "review=rejected" };

export default function AdminListings() {
  const [tab, setTab] = useState<Tab>("pending");
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<any[] | null>(null);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [rejecting, setRejecting] = useState<any>(null);

  const load = useCallback(async () => {
    setError("");
    try {
      const { data } = await api<any[]>("admin", `/api/admin/livestock?${QUERY[tab]}&limit=100${q ? `&q=${encodeURIComponent(q)}` : ""}`);
      setRows(data);
    } catch (e: any) {
      setError(e.message);
    }
  }, [tab, q]);
  useEffect(() => { const t = setTimeout(load, q ? 350 : 0); return () => clearTimeout(t); }, [load, q]);

  async function review(row: any, action: "approve" | "reject", note = "") {
    const res = await api("admin", `/api/admin/livestock/${row.id}/review`, { body: { action, note } });
    setDone(res.message || (action === "approve" ? "Approved." : "Sent back to the seller."));
    setRejecting(null);
    load();
  }

  return (
    <Shell active="listings" title="Listings" search={{ value: q, onChange: setQ, placeholder: "Search listings" }}
      action={<Button title="Add livestock" small onPress={() => openWebAdmin("/admin/livestock?new=1")} />}>
      <Chips<Tab> options={[["pending", "Pending review"], ["live", "Live"], ["unpublished", "Unpublished"], ["rejected", "Rejected"]]} value={tab} onChange={(t) => { setTab(t); setRows(null); }} />
      {error ? <ErrorNote message={error} onRetry={load} /> : null}
      {done ? <Note tone="good">{done}</Note> : null}
      <Table
        rows={rows}
        keyOf={(r) => r.id}
        empty={tab === "pending" ? "Nothing waiting for review." : "No listings here."}
        onPress={(r) => openWebAdmin(`/admin/livestock?edit=${r.id}`)}
        columns={[
          { key: "listing", label: "Listing", flex: 2.2, render: (r) => (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Thumb uri={fileUrl(r.thumb_path)} size={36} radius={9} />
              <Text style={{ fontFamily: F.bold, fontSize: 13.5, color: C.ink, flexShrink: 1 }} numberOfLines={2}>{r.title}</Text>
            </View>
          ) },
          { key: "seller", label: "Seller", flex: 1.3, render: (r) => r.seller_business_name || r.seller_name || "Frontier" },
          { key: "cat", label: "Category", flex: 1.3, render: (r) => [r.animal_name, r.category_name].filter(Boolean).join(" · ") },
          { key: "price", label: "Price", render: (r) => (r.price ? kwacha(r.price) : "On request") },
          { key: "status", label: "Status", render: (r) => r.review_status === "pending" ? <Badge label="Pending" tone="warn" /> : r.review_status === "rejected" ? <Badge label="Rejected" tone="bad" /> : r.status === "published" ? <Badge label="Live" tone="good" /> : <Badge label="Hidden" tone="off" /> },
        ]}
        actions={tab === "pending" ? (r) => (
          <>
            <RowButton title="Approve" primary onPress={() => review(r, "approve").catch((e) => setError(e.message))} />
            <RowButton title="Reject" onPress={() => setRejecting(r)} />
          </>
        ) : undefined}
      />
      <Ask visible={!!rejecting} title={`Send back “${rejecting?.title || ""}”?`} hint="The seller sees your reason and can fix the listing." confirm="Reject"
        onCancel={() => setRejecting(null)} onConfirm={(note) => review(rejecting, "reject", note)} />
    </Shell>
  );
}
