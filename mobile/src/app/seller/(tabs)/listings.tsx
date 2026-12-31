// Seller My Listings (as on the website): Add Listing top right, a search
// with a status filter, then a card per listing (photo, status, name) in two
// columns; a card opens the listing's own page.
import { useCallback, useMemo, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import { Image } from "expo-image";
import { Check, Plus } from "lucide-react-native";
import { api, fileUrl } from "@/lib/api";
import { ErrorNote, Loading } from "@/ui/kit";
import { F, Tone } from "@/ui/theme";
import { EmptyCard, GoldButton, Pill, PillTone, SearchBar, SellerPage, W, WCard } from "@/features/seller/kit";

// The listing's state, as on the website.
export function listingState(l: any): [string, Tone] {
  if (l.review_status === "pending") return ["In review", "warn"];
  if (l.review_status === "rejected" || l.review_status === "changes_requested") return ["Changes needed", "bad"];
  if (l.status === "published") return Number(l.quantity) > 0 ? ["Live", "good"] : ["Sold out", "warn"];
  return ["Hidden", "off"];
}
export const pillTone = (t: Tone): PillTone => (t === "good" || t === "warn" || t === "bad" ? t : "off");

const FILTERS: [string, string][] = [["", "All listings"], ["Live", "Live"], ["In review", "In review"], ["Changes needed", "Changes needed"], ["Hidden", "Hidden"], ["Sold out", "Sold out"]];

export default function SellerListings() {
  const { width } = useWindowDimensions();
  const [items, setItems] = useState<any[] | null>(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [picking, setPicking] = useState(false);
  const load = useCallback(async () => {
    setError("");
    try { setItems((await api<any[]>("seller", "/api/seller/listings")).data); } catch (e: any) { setError(e.message); }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (items || []).filter((l) => (!status || listingState(l)[0] === status)
      && (!term || [l.title, l.breed_name, l.category_name, l.animal_name, l.location].some((v) => String(v || "").toLowerCase().includes(term))));
  }, [items, q, status]);
  const cardW = (width - 32 - 12) / 2;

  return (
    <SellerPage tabs title="My Listings" onRefresh={load}>
      <View style={{ alignItems: "flex-end", marginBottom: 14 }}>
        <GoldButton title="Add Listing" icon={<Plus size={18} color={W.goldInk} />} onPress={() => router.push("/seller/listing/new")} />
      </View>
      <WCard style={{ padding: 14, marginBottom: 14 }}>
        <SearchBar value={q} onChangeText={setQ} placeholder="Search title, breed, province" onFilter={() => setPicking(true)} filtered={Boolean(status)} />
      </WCard>
      {error ? <ErrorNote message={error} onRetry={load} /> : null}
      {!items ? <Loading /> : !shown.length ? (
        <WCard>
          <EmptyCard title={items.length ? "No listings match" : "No listings yet"} text={items.length ? "Try another search or status." : "Add your first listing: it goes live once Frontier has checked it."}
            action={items.length ? undefined : <GoldButton title="Add Listing" icon={<Plus size={18} color={W.goldInk} />} onPress={() => router.push("/seller/listing/new")} />} />
        </WCard>
      ) : (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
          {shown.map((l) => {
            const [label, tone] = listingState(l);
            return (
              <Pressable key={l.id} onPress={() => router.push(`/seller/item/${l.id}`)} accessibilityRole="button" accessibilityLabel={`${l.title}, ${label}`}
                style={({ pressed }) => [st.card, { width: cardW }, pressed && { opacity: 0.9 }]}>
                <View style={st.photo}>
                  {l.thumb_path ? <Image source={{ uri: fileUrl(l.thumb_path) }} style={StyleSheet.absoluteFill} contentFit="cover" transition={120} /> : null}
                  <Pill label={label} tone={pillTone(tone)} style={st.status} />
                </View>
                <Text style={st.name} numberOfLines={1}>{l.title}</Text>
              </Pressable>
            );
          })}
        </View>
      )}

      <Modal visible={picking} transparent animationType="slide" onRequestClose={() => setPicking(false)}>
        <Pressable style={st.scrim} onPress={() => setPicking(false)} accessibilityLabel="Close" />
        <SafeAreaView edges={["bottom"]} style={st.sheet}>
          <View style={st.grip} />
          <Text style={st.sheetTitle}>Status</Text>
          {FILTERS.map(([v, label]) => {
            const n = v ? (items || []).filter((l) => listingState(l)[0] === v).length : (items || []).length;
            return (
              <Pressable key={v || "all"} onPress={() => { setStatus(v); setPicking(false); }} accessibilityRole="radio" accessibilityState={{ selected: v === status }}
                style={({ pressed }) => [st.sheetItem, pressed && { backgroundColor: W.greenSoft }]}>
                <Text style={[st.sheetText, v === status && { color: W.green, fontFamily: F.bold }]}>{label} <Text style={{ color: W.faint }}>{n}</Text></Text>
                {v === status ? <Check size={18} color={W.green} /> : null}
              </Pressable>
            );
          })}
        </SafeAreaView>
      </Modal>
    </SellerPage>
  );
}

const st = StyleSheet.create({
  card: { backgroundColor: W.card, borderRadius: 16, borderWidth: 1, borderColor: W.border, overflow: "hidden" },
  photo: { height: 128, backgroundColor: "#ECF3EA" },
  status: { position: "absolute", top: 8, right: 8 },
  name: { fontFamily: F.bold, fontSize: 15, color: W.ink, paddingHorizontal: 12, paddingVertical: 12 },
  scrim: { flex: 1, backgroundColor: "rgba(16,24,16,0.35)" },
  sheet: { backgroundColor: "#fff", borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingTop: 10, paddingBottom: 8 },
  grip: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: "#D1D5DB", marginBottom: 10 },
  sheetTitle: { fontFamily: F.bold, fontSize: 16, color: W.ink, paddingHorizontal: 20, marginBottom: 4 },
  sheetItem: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingVertical: 14 },
  sheetText: { fontFamily: F.medium, fontSize: 15, color: W.ink },
});
