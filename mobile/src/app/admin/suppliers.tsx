// Admin: Suppliers. The trusted suppliers under Browse by Suppliers (Home on
// the website and in the app): show or hide each one and remove it. Adding
// and editing open the web admin, where the logo is uploaded (as listings
// and sellers do).
import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { Image } from "expo-image";
import { api, fileUrl } from "@/lib/api";
import Shell, { openWebAdmin } from "@/features/admin/Shell";
import Table, { RowButton } from "@/features/admin/Table";
import { Button, Confirm, ErrorNote, Note, Small, Toggle } from "@/ui/kit";
import { C, F } from "@/ui/theme";

type Row = { id: number; slug: string; name: string; logo: string; url: string | null; status: "active" | "hidden"; product_count: number; ticked_count: number; seller_count: number };
const host = (url: string | null) => { try { return url ? new URL(url).hostname.replace(/^www\./, "") : ""; } catch { return ""; } };

export default function AdminSuppliers() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [removing, setRemoving] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try { setRows((await api<Row[]>("admin", "/api/admin/suppliers")).data); } catch (e: any) { setError(e.message); }
  }, []);
  // Back from the web admin (after adding or editing): show the change.
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function setShown(row: Row, shown: boolean) {
    setError("");
    setRows((cur) => cur && cur.map((r) => (r.id === row.id ? { ...r, status: shown ? "active" : "hidden" } : r)));
    try {
      const res = await api("admin", `/api/admin/suppliers/${row.id}/status`, { method: "PATCH", body: { status: shown ? "active" : "hidden" } });
      setDone(res.message || "Saved.");
    } catch (e: any) {
      setError(e.message);
      load();
    }
  }

  async function remove() {
    if (!removing) return;
    setBusy(true);
    try {
      const res = await api("admin", `/api/admin/suppliers/${removing.id}`, { method: "DELETE" });
      setDone(res.message || "Removed.");
      setRemoving(null);
      load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const linked = (r: Row) => [r.ticked_count ? `${r.ticked_count} listing${r.ticked_count === 1 ? "" : "s"} ticked` : "", r.seller_count ? `${r.seller_count} seller${r.seller_count === 1 ? "" : "s"} linked` : ""].filter(Boolean).join(", ");

  return (
    <Shell active="suppliers" title="Suppliers" action={<Button title="Add supplier" small onPress={() => openWebAdmin("/admin/suppliers?new=1")} />}>
      <Small style={{ marginBottom: 12 }}>Shown under Browse by Suppliers on the website and in the app. New suppliers go at the end. Tick a supplier on a listing to show it on that supplier{"\u2019"}s page.</Small>
      {error ? <ErrorNote message={error} onRetry={load} /> : null}
      {done ? <Note tone="good">{done}</Note> : null}
      <Table
        rows={rows}
        keyOf={(r) => r.id}
        empty="No suppliers yet."
        onPress={(r) => openWebAdmin(`/admin/suppliers?edit=${r.id}`)}
        columns={[
          { key: "who", label: "Supplier", flex: 2.2, render: (r) => (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <View style={{ width: 64, height: 40, borderRadius: 9, backgroundColor: C.fill, padding: 4 }}>
                <Image source={{ uri: fileUrl(r.logo) }} style={{ flex: 1 }} contentFit="contain" accessibilityLabel="" />
              </View>
              <Text style={{ fontFamily: F.bold, fontSize: 13.5, color: C.ink, flexShrink: 1 }} numberOfLines={2}>{r.name}</Text>
            </View>
          ) },
          { key: "web", label: "Website", flex: 1.3, render: (r) => host(r.url) || "None" },
          { key: "products", label: "Products", render: (r) => (
            <View>
              <Text style={{ fontFamily: F.semibold, fontSize: 13, color: C.ink }}>{`${r.product_count} live`}</Text>
              {linked(r) ? <Small>{linked(r)}</Small> : null}
            </View>
          ) },
          { key: "shown", label: "Shown", flex: 0.7, render: (r) => <Toggle value={r.status === "active"} onChange={(v) => setShown(r, v)} label={`Show ${r.name} on the website and app`} /> },
        ]}
        actions={(r) => (
          <>
            <RowButton title="Edit" onPress={() => openWebAdmin(`/admin/suppliers?edit=${r.id}`)} />
            <RowButton title="Remove" onPress={() => setRemoving(r)} />
          </>
        )}
      />
      <Confirm open={!!removing} danger busy={busy} yes="Remove" title={`Remove ${removing?.name || ""}?`}
        text="It goes from Browse by Suppliers and its page closes. Its listings stay up; they're just no longer linked to it."
        onYes={remove} onNo={() => setRemoving(null)} />
    </Shell>
  );
}
