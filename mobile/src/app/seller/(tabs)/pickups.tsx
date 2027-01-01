// The seller's pickup points: the main one and their store branches, one
// line each (the place chosen, "Main" on the main one). "Add Pickup Point"
// sits top right; each row's 3 dots open Edit, Make main and Remove (the
// main one can only be edited: another branch is made main instead).
import { useCallback, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect, usePathname } from "expo-router";
import { EllipsisVertical, MapPin, Pencil, Plus, Star, Trash2 } from "lucide-react-native";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import { loadSellerPoints, pointLabel, SellerPoint } from "@/lib/pickups";
import { Confirm, ErrorNote, Loading, Note } from "@/ui/kit";
import { C, F, R, S } from "@/ui/theme";
import { GoldButton, SellerPage, W, WCard } from "@/features/seller/kit";

export default function PickupPoints() {
  // Opened from the listing form (seller/pickup-points), not the tab.
  const stacked = usePathname().includes("pickup-points");
  const { accounts, setAccount } = useSession();
  const [points, setPoints] = useState<SellerPoint[] | null>(null);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [menu, setMenu] = useState<SellerPoint | null>(null);
  const [ask, setAsk] = useState<{ kind: "main" | "remove"; p: SellerPoint } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    loadSellerPoints().then(setPoints).catch((e) => setError(e.message));
  }, []);
  useFocusEffect(load);

  const main = points?.find((p) => p.main);
  const edit = (p: SellerPoint) => router.push({ pathname: "/seller/pickup", params: { id: p.main ? "main" : String(p.id) } });

  async function confirm() {
    if (!ask) return;
    const { kind, p } = ask;
    setBusy(true);
    setError("");
    try {
      const res = kind === "main"
        ? await api<SellerPoint[]>("seller", `/api/seller/me/pickups/${p.id}/main`, { method: "POST" })
        : await api<SellerPoint[]>("seller", `/api/seller/me/pickups/${p.id}`, { method: "DELETE" });
      setPoints(res.data);
      setDone((res as any).message || "");
      // The main point lives on the seller's account too (Profile, transport).
      if (kind === "main") {
        const m = res.data.find((x) => x.main);
        if (m) setAccount("seller", { ...accounts.seller, pickup_name: m.name, pickup_district: m.district, pickup_address: m.address, pickup_lat: m.lat, pickup_lng: m.lng, province: m.province || accounts.seller?.province });
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
      setAsk(null);
    }
  }

  function remove(p: SellerPoint) {
    if (p.listing_count) {
      setError(`${p.listing_count} listing${p.listing_count === 1 ? " is" : "s are"} collected from ${pointLabel(p)}. Choose another pickup point for ${p.listing_count === 1 ? "it" : "them"} first.`);
      return;
    }
    setAsk({ kind: "remove", p });
  }

  return (
    <SellerPage tabs={!stacked} noTitle title="Pickup Points & Branches" crumbs={stacked ? [{ label: "Listing", onPress: () => router.back() }, { label: "Pickup Points & Branches" }] : undefined} onRefresh={load}>
      <View style={st.head}>
        {stacked ? <View style={{ flex: 1 }} /> : <Text style={st.headTitle} accessibilityRole="header">{"Pickup Points & Branches"}</Text>}
        {main?.set ? <GoldButton small title="Add Pickup Point" icon={<Plus size={16} color={W.goldInk} />} onPress={() => router.push({ pathname: "/seller/pickup", params: { id: "new" } })} /> : null}
      </View>
      {error ? <ErrorNote message={error} /> : null}
      {done && !error ? <Note tone="info">{done}</Note> : null}
      {!points ? (error ? null : <Loading />) : !main?.set ? (
        <WCard>
          <Note tone="warn">No pickup point yet: customers can&apos;t choose transport for your listings.</Note>
          <GoldButton title="Set Pickup Point" onPress={() => router.push({ pathname: "/seller/pickup", params: { id: "main" } })} style={{ marginTop: S.md, alignSelf: "flex-start" }} />
        </WCard>
      ) : (
        <WCard flush>
          {points.filter((p) => p.set).map((p, i, list) => (
            <View key={p.main ? "main" : p.id} style={[st.row, i < list.length - 1 && st.rowLine]}>
              <View style={st.pin}><MapPin size={17} color={C.green} /></View>
              <Text style={st.name} numberOfLines={1}>{pointLabel(p)}</Text>
              {p.main ? <View style={st.tag}><Text style={st.tagText}>Main</Text></View> : null}
              <Pressable onPress={() => setMenu(p)} hitSlop={8} style={({ pressed }) => [st.dots, pressed && { backgroundColor: C.fill }]}
                accessibilityRole="button" accessibilityLabel={`Options for ${pointLabel(p)}`}>
                <EllipsisVertical size={20} color={C.muted} />
              </Pressable>
            </View>
          ))}
        </WCard>
      )}

      {/* The 3-dot menu: a small sheet from the bottom. */}
      <Modal visible={Boolean(menu)} transparent animationType="slide" onRequestClose={() => setMenu(null)}>
        <Pressable style={st.scrim} onPress={() => setMenu(null)} accessibilityLabel="Close" />
        <SafeAreaView edges={["bottom"]} style={st.sheet}>
          <View style={st.grip} />
          <Text style={st.sheetTitle} numberOfLines={1}>{pointLabel(menu)}</Text>
          {menu ? (
            <>
              <MenuItem icon={<Pencil size={18} color={C.green} />} label="Edit" onPress={() => { const p = menu; setMenu(null); edit(p); }} />
              {!menu.main ? <MenuItem icon={<Star size={18} color={C.green} />} label="Make main" onPress={() => { const p = menu; setMenu(null); setAsk({ kind: "main", p }); }} /> : null}
              {!menu.main ? <MenuItem danger icon={<Trash2 size={18} color={C.redText} />} label="Remove" onPress={() => { const p = menu; setMenu(null); remove(p); }} /> : null}
            </>
          ) : null}
        </SafeAreaView>
      </Modal>

      <Confirm
        open={Boolean(ask)}
        title={ask?.kind === "main" ? `Make ${pointLabel(ask.p)} your main pickup point?` : `Remove ${pointLabel(ask?.p)}?`}
        text={ask?.kind === "main"
          ? `${main ? `${pointLabel(main)} becomes a branch. ` : ""}Your listings stay at the pickup points they have now.`
          : "It won't be offered for your listings any more."}
        yes={ask?.kind === "main" ? "Make main" : "Remove"}
        danger={ask?.kind === "remove"}
        busy={busy}
        onYes={confirm}
        onNo={() => setAsk(null)}
      />
    </SellerPage>
  );
}

function MenuItem({ icon, label, onPress, danger }: { icon: React.ReactNode; label: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [st.item, pressed && { backgroundColor: C.fill }]}>
      {icon}
      <Text style={[st.itemText, danger && { color: C.redText }]}>{label}</Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 14 },
  headTitle: { flex: 1, fontFamily: F.bold, fontSize: 22, lineHeight: 28, color: W.ink, letterSpacing: -0.2 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingLeft: 14, paddingRight: 6, paddingVertical: 12 },
  rowLine: { borderBottomWidth: 1, borderBottomColor: W.line },
  pin: { width: 34, height: 34, borderRadius: 17, backgroundColor: C.greenSoft, alignItems: "center", justifyContent: "center" },
  name: { flex: 1, fontFamily: F.semibold, fontSize: 15, color: C.ink },
  tag: { backgroundColor: C.greenSoft, borderRadius: R.pill, paddingHorizontal: 8, paddingVertical: 2 },
  tagText: { fontFamily: F.bold, fontSize: 11, color: C.green },
  dots: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  scrim: { flex: 1, backgroundColor: "rgba(16,24,16,0.35)" },
  sheet: { backgroundColor: C.page, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 10, paddingBottom: 8 },
  grip: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: "#CBD3C6", marginBottom: 12 },
  sheetTitle: { fontFamily: F.bold, fontSize: 16, color: C.ink, paddingHorizontal: S.gutter, marginBottom: 6 },
  item: { flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: S.gutter, paddingVertical: 15 },
  itemText: { fontFamily: F.semibold, fontSize: 15.5, color: C.ink },
});
