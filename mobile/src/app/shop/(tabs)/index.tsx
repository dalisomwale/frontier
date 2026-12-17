// 01 Home: find livestock (and feed, farm supplies, pets). Search, kind
// tabs, a two-column grid that loads more as you scroll. Filters (animal,
// purpose, breed, province) come from the Filters sheet through the address.
import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { Search, ShoppingBag, SlidersHorizontal, X } from "lucide-react-native";
import { api, fileUrl } from "@/lib/api";
import { useCart } from "@/lib/cart";
import { kwacha, unitLabel } from "@/lib/format";
import { Chips, Empty, ErrorNote, H1, Loading, Wash } from "@/ui/kit";
import { C, F, R, S } from "@/ui/theme";

export type Kind = "livestock" | "feed" | "supplies" | "pets";
export const KINDS: [Kind, string][] = [["livestock", "Livestock"], ["feed", "Feed"], ["supplies", "Supplies"], ["pets", "Pets"]];
const TITLE: Record<Kind, string> = { livestock: "Find livestock", feed: "Find feed", supplies: "Find farm supplies", pets: "Find pets" };

type Item = { id: number; title: string; price: number | null; price_unit: string; thumb_path: string | null; image_path: string | null; location: string; quantity: number };
const FILTER_KEYS = ["animal_id", "category_id", "breed_id", "location"] as const;

export default function Home() {
  const params = useLocalSearchParams<Record<string, string>>();
  const kind = (params.kind as Kind) || "livestock";
  const { count } = useCart();
  const [q, setQ] = useState(params.q || "");
  const [query, setQuery] = useState(params.q || "");
  const [items, setItems] = useState<Item[]>([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [petsId, setPetsId] = useState<number | null>(null);
  const seq = useRef(0);
  const filtered = FILTER_KEYS.some((k) => params[k]);

  // "Pets" is an animal in the livestock list.
  useEffect(() => {
    api(null, "/api/animals?kind=livestock").then(({ data }) => {
      const pets = (data || []).find((a: any) => /^pets?$/i.test(a.name));
      if (pets) setPetsId(pets.id);
    }).catch(() => null);
  }, []);

  // Typing: search after a short pause.
  useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim()), 400);
    return () => clearTimeout(t);
  }, [q]);

  const load = useCallback(async (p: number, mode: "replace" | "append" | "refresh" = "replace") => {
    const my = ++seq.current;
    if (mode === "replace") setLoading(true);
    if (mode === "refresh") setRefreshing(true);
    setError("");
    try {
      const sp = new URLSearchParams({ page: String(p), limit: "20" });
      if (kind === "pets") { if (petsId) sp.set("animal_id", String(petsId)); sp.set("kind", "livestock"); }
      else sp.set("kind", kind);
      FILTER_KEYS.forEach((k) => { if (params[k]) sp.set(k, String(params[k])); });
      if (query) sp.set("q", query);
      const res = await api<Item[]>(null, `/api/livestock?${sp}`);
      if (my !== seq.current) return;
      setItems((cur) => (mode === "append" ? [...cur, ...res.data] : res.data));
      setPage(p);
      setPages(res.pagination?.total || 1);
    } catch (e: any) {
      if (my === seq.current) setError(e.message);
    } finally {
      if (my === seq.current) { setLoading(false); setRefreshing(false); }
    }
  }, [kind, petsId, query, params.animal_id, params.category_id, params.breed_id, params.location]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(1); }, [load]);

  const setKind = (k: Kind) => router.setParams({ kind: k, animal_id: "", category_id: "", breed_id: "" });

  const header = (
    <View>
      <View style={st.top}>
        <Image source={require("../../../../assets/logo-mark.png")} style={st.logo} accessibilityLabel="Frontier Marketplace" />
        <Pressable onPress={() => router.push("/shop/cart")} accessibilityRole="button" accessibilityLabel={`Cart, ${count} item${count === 1 ? "" : "s"}`} hitSlop={10}>
          <ShoppingBag size={22} color={C.ink} />
          {count ? <View style={st.dot} /> : null}
        </Pressable>
      </View>
      <H1 style={{ marginTop: S.xxl, marginBottom: S.lg }}>{TITLE[kind]}</H1>
      <View style={st.search}>
        <Search size={20} color={C.greyText} />
        <TextInput value={q} onChangeText={setQ} placeholder="Search" placeholderTextColor={C.faint} style={st.searchInput} returnKeyType="search" accessibilityLabel="Search listings" autoCorrect={false} />
        {q ? <Pressable onPress={() => setQ("")} accessibilityLabel="Clear search" hitSlop={8}><X size={16} color={C.muted} /></Pressable> : null}
        {/* Filters (03): inside the search box, so the bar stays as designed. */}
        <Pressable
          onPress={() => router.push({ pathname: "/shop/filters", params: { kind: kind === "pets" ? "livestock" : kind, ...Object.fromEntries(FILTER_KEYS.map((k) => [k, params[k] || ""])) } })}
          accessibilityRole="button" accessibilityLabel={filtered ? "Filters (on)" : "Filters"} hitSlop={10}
          style={st.filterBtn}
        >
          <SlidersHorizontal size={18} color={filtered ? C.green : C.greyText} />
          {filtered ? <View style={[st.dot, { top: 4, right: 4 }]} /> : null}
        </Pressable>
      </View>
      <Chips<Kind> options={KINDS} value={kind} onChange={setKind} style={{ marginTop: S.md, marginBottom: S.lg }} />
      {error ? <ErrorNote message={error} onRetry={() => load(1)} /> : null}
    </View>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.page }} edges={["top"]}>
      <Wash />
      <FlatList
        data={loading ? [] : items}
        keyExtractor={(it) => String(it.id)}
        numColumns={2}
        columnWrapperStyle={{ gap: 14 }}
        contentContainerStyle={{ paddingHorizontal: S.gutter, paddingBottom: S.xxl, gap: 24 }}
        ListHeaderComponent={header}
        ListEmptyComponent={loading ? <Loading /> : !error ? (
          <Empty title="Nothing here yet" text={query || filtered ? "Try another search or fewer filters." : "New listings appear here as sellers add them."} />
        ) : undefined}
        renderItem={({ item }) => <Tile item={item} />}
        onEndReachedThreshold={0.6}
        onEndReached={() => { if (!loading && page < pages) load(page + 1, "append"); }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(1, "refresh")} tintColor={C.green} />}
      />
    </SafeAreaView>
  );
}

function Tile({ item }: { item: Item }) {
  return (
    <Pressable style={{ flex: 1, maxWidth: "50%" }} onPress={() => router.push(`/shop/listing/${item.id}`)} accessibilityRole="button"
      accessibilityLabel={`${item.title}, ${item.price ? kwacha(item.price) : "price on request"}`}>
      <View style={st.tileImg}>
        {item.thumb_path || item.image_path ? (
          <Image source={{ uri: fileUrl(item.image_path || item.thumb_path) }} placeholder={{ uri: fileUrl(item.thumb_path) }} style={{ flex: 1 }} contentFit="cover" transition={150} />
        ) : null}
      </View>
      <Text style={st.tileTitle} numberOfLines={1}>{item.title}</Text>
      <Text style={st.tilePrice} numberOfLines={1}>
        {item.price ? kwacha(item.price) : "Price on request"}
        {item.price && item.price_unit && item.price_unit !== "head" ? <Text style={st.unit}> / {unitLabel(item.price_unit)}</Text> : null}
      </Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: S.md },
  logo: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#fff" },
  dot: { position: "absolute", top: -3, right: -4, width: 9, height: 9, borderRadius: 5, backgroundColor: C.dot, borderWidth: 1.5, borderColor: C.page },
  search: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: C.fill, borderRadius: R.pill, paddingLeft: 20, paddingRight: 8, height: 52 },
  searchInput: { flex: 1, fontFamily: F.regular, fontSize: 15.5, color: C.ink, height: "100%" },
  filterBtn: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  tileImg: { aspectRatio: 0.865, borderRadius: 22, overflow: "hidden", backgroundColor: C.fill },
  tileTitle: { fontFamily: F.medium, fontSize: 15, color: C.ink, marginTop: 10 },
  tilePrice: { fontFamily: F.bold, fontSize: 14, color: C.green, marginTop: 2 },
  unit: { fontFamily: F.regular, color: C.muted, fontSize: 12 },
});
