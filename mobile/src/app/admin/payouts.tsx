// Admin 08 Payouts: what's owed to sellers and transporters, paid this
// month, and Pay. Sellers: choose the orders, add the reference and a proof
// (photo of the receipt). Transporters: the reference for their completed
// deliveries.
import { useCallback, useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Check } from "lucide-react-native";
import { api, ApiError, appendFile } from "@/lib/api";
import { kwacha } from "@/lib/format";
import Shell from "@/features/admin/Shell";
import Table, { RowButton } from "@/features/admin/Table";
import { Button, ErrorNote, Field, H2, Label, Loading, Note, Small, Stat } from "@/ui/kit";
import PhotoSlots, { Photo } from "@/ui/PhotoSlots";
import { C, F, R, S } from "@/ui/theme";

type Payee = { key: string; type: "Seller" | "Transport"; id: number; name: string; orders: number; amount: number; bookings?: any[] };

export default function AdminPayouts() {
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Payee[] | null>(null);
  const [totals, setTotals] = useState<any>(null);
  const [transportOwed, setTransportOwed] = useState(0);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [paying, setPaying] = useState<Payee | null>(null);

  const load = useCallback(async () => {
    setError("");
    try {
      const [p, b] = await Promise.all([api<any[]>("admin", "/api/admin/payouts"), api<any[]>("admin", "/api/admin/transport/bookings?limit=500")]);
      setTotals(p.totals);
      const sellers: Payee[] = (p.data || []).map((s) => ({ key: `s${s.id}`, type: "Seller", id: s.id, name: s.business_name || s.name, orders: s.orders, amount: Number(s.owed) }));
      const unpaid = (b.data || []).filter((x) => x.status === "completed" && !x.provider_paid);
      const byProvider = new Map<string, Payee>();
      for (const x of unpaid) {
        const k = `t${x.provider_name}`;
        const cur = byProvider.get(k) || { key: k, type: "Transport" as const, id: 0, name: x.provider_name || "Provider", orders: 0, amount: 0, bookings: [] as any[] };
        cur.orders += 1;
        cur.amount += Number(x.provider_earning) || 0;
        cur.bookings!.push(x);
        byProvider.set(k, cur);
      }
      const transport = [...byProvider.values()];
      setTransportOwed(transport.reduce((s, x) => s + x.amount, 0));
      const all = [...sellers, ...transport].sort((a, b2) => b2.amount - a.amount);
      const s = q.toLowerCase();
      setRows(s ? all.filter((x) => x.name.toLowerCase().includes(s)) : all);
    } catch (e: any) {
      setError(e.message);
    }
  }, [q]);
  useEffect(() => { load(); }, [load]);

  return (
    <Shell active="payouts" title="Payouts" search={{ value: q, onChange: setQ, placeholder: "Search payees" }}>
      {error ? <ErrorNote message={error} onRetry={load} /> : null}
      {done ? <Note tone="good">{done}</Note> : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        <Stat dark label="To pay sellers" value={totals ? kwacha(totals.owed) : "–"} style={{ minWidth: 160 }} />
        <Stat label="To pay transport" value={kwacha(transportOwed)} style={{ minWidth: 160 }} />
        <Stat label="Paid this month" value={totals ? kwacha(totals.paid_this_month) : "–"} style={{ minWidth: 160 }} />
      </View>
      <Table rows={rows} keyOf={(r) => r.key} empty="Nobody is owed anything right now."
        columns={[
          { key: "name", label: "Payee", flex: 1.8, render: (r) => r.name },
          { key: "type", label: "Type", render: (r) => r.type },
          { key: "orders", label: "Orders", flex: 0.8, render: (r) => String(r.orders) },
          { key: "amount", label: "Amount", render: (r) => kwacha(r.amount) },
        ]}
        actions={(r) => <RowButton title="Pay" primary onPress={() => setPaying(r)} />} />
      {paying ? <PaySheet payee={paying} onClose={() => setPaying(null)} onPaid={(m) => { setPaying(null); setDone(m); load(); }} /> : null}
    </Shell>
  );
}

function PaySheet({ payee, onClose, onPaid }: { payee: Payee; onClose: () => void; onPaid: (message: string) => void }) {
  const [orders, setOrders] = useState<any[] | null>(payee.type === "Transport" ? payee.bookings || [] : null);
  const [chosen, setChosen] = useState<number[]>((payee.bookings || []).map((b) => b.id));
  const [reference, setReference] = useState("");
  const [proof, setProof] = useState<Photo[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (payee.type !== "Seller") return;
    api("admin", `/api/admin/payouts/sellers/${payee.id}`).then(({ data }) => {
      const owed = (data.orders || []).filter((o: any) => !o.seller_paid_at && (o.can_pay ?? true));
      setOrders(owed);
      setChosen(owed.map((o: any) => o.id));
    }).catch((e) => setMessage(e.message));
  }, [payee]);

  const amount = (orders || []).filter((o) => chosen.includes(o.id)).reduce((s, o) => s + Number(payee.type === "Seller" ? o.total : o.provider_earning), 0);

  async function pay() {
    setBusy(true);
    setErrors({});
    setMessage("");
    try {
      if (payee.type === "Seller") {
        const form = new FormData();
        form.append("order_ids", chosen.join(","));
        form.append("reference", reference.trim());
        for (const p of proof) await appendFile(form, "images", p);
        const res = await api("admin", `/api/admin/payouts/sellers/${payee.id}/pay`, { body: form, form: true });
        onPaid(res.message || `Paid ${payee.name}.`);
      } else {
        if (!reference.trim()) { setErrors({ reference: "Please enter the payment reference." }); return; }
        for (const id of chosen) await api("admin", `/api/admin/transport/bookings/${id}/provider-paid`, { body: { reference: reference.trim() } });
        onPaid(`${payee.name} marked as paid.`);
      }
    } catch (e) {
      const err = e as ApiError;
      setErrors(err.errors || {});
      setMessage(err.errors?.images || err.errors?.orders || err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={st.scrim} onPress={onClose} accessibilityLabel="Close" />
      <View style={st.box}>
        <ScrollView contentContainerStyle={{ padding: S.xl }} keyboardShouldPersistTaps="handled">
          <H2>Pay {payee.name}</H2>
          <Small style={{ marginTop: 4, marginBottom: S.md }}>{payee.type === "Seller" ? "Orders handed over and not paid yet." : "Completed deliveries not paid yet."}</Small>
          {message ? <ErrorNote message={message} /> : null}
          {!orders ? <Loading /> : orders.map((o) => {
            const on = chosen.includes(o.id);
            return (
              <Pressable key={o.id} onPress={() => setChosen((c) => (on ? c.filter((x) => x !== o.id) : [...c, o.id]))} accessibilityRole="checkbox" accessibilityState={{ checked: on }} style={st.line}>
                <View style={[st.check, on && { backgroundColor: C.green, borderColor: C.green }]}>{on ? <Check size={14} color="#fff" /> : null}</View>
                <Text style={st.lineText} numberOfLines={1}>{o.reference} · {payee.type === "Seller" ? o.livestock_title : `${o.from_area} → ${o.to_area}`}</Text>
                <Text style={st.lineAmount}>{kwacha(payee.type === "Seller" ? o.total : o.provider_earning)}</Text>
              </Pressable>
            );
          })}
          <Label style={{ marginTop: S.md, marginBottom: 6 }}>Total {kwacha(amount)}</Label>
          <Field placeholder="Payment reference (e.g. mobile money ID)" value={reference} onChangeText={setReference} error={errors.reference} />
          {payee.type === "Seller" ? (
            <>
              <Label style={{ marginBottom: 8 }}>Proof of payment</Label>
              <PhotoSlots photos={proof} onChange={setProof} size={80} error={errors.images} />
            </>
          ) : null}
          <View style={{ flexDirection: "row", gap: 10, marginTop: S.lg }}>
            <Button title="Cancel" variant="outline" style={{ flex: 1 }} onPress={onClose} />
            <Button title={`Pay ${kwacha(amount)}`} style={{ flex: 1 }} loading={busy} disabled={!chosen.length} onPress={pay} />
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  scrim: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(16,24,16,0.4)" },
  box: { position: "absolute", left: 16, right: 16, top: "10%", bottom: "10%", maxWidth: 560, alignSelf: "center", backgroundColor: C.page, borderRadius: R.lg, overflow: "hidden" },
  line: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  check: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: "#C9D3C4", alignItems: "center", justifyContent: "center" },
  lineText: { flex: 1, fontFamily: F.medium, fontSize: 13.5, color: C.ink },
  lineAmount: { fontFamily: F.bold, fontSize: 13.5, color: C.ink },
});
