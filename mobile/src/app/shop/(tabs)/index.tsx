// 01 Home: find livestock (and feed, farm supplies, pets). Search, kind
// tabs, a two-column grid that loads more as you scroll. Filters (animal,
// purpose, breed, province) come from the Filters sheet through the address.
import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { LayoutGrid, PawPrint, Search, SlidersHorizontal, Sprout, Wrench, X } from "lucide-react-native";
import { api, fileUrl } from "@/lib/api";
import { CowIcon } from "@/ui/Illustrations";
import { CartButton, ListingCard, ListingItem } from "@/ui/ListingCard";
import { Empty, ErrorNote, Loading, Wash } from "@/ui/kit";
import { C, F, R, S } from "@/ui/theme";

export type Kind = "livestock" | "feed" | "supplies" | "pets";
export const KINDS: [Kind, string][] = [["livestock", "Livestock"], ["feed", "Feed"], ["supplies", "Supplies"], ["pets", "Pets"]];
const HERO: Record<Kind, string> = {
  livestock: "Healthy livestock, straight from the farm",
  feed: "Feed that keeps your animals thriving",
  supplies: "Everything your farm needs",
  pets: "Find a new friend for the family",
};
const KIND_ICON = { livestock: CowIcon, feed: Sprout, supplies: Wrench, pets: PawPrint } as const;

type Item = ListingItem & { quantity: number };
type Animal = { id: number; name: string; kind: string | null; image_path: string | null; cover_image: string | null };
const FILTER_KEYS = ["animal_id", "category_id", "breed_id", "location"] as const;

export default function Home() {
  const params = useLocalSearchParams<Record<string, string>>();
  const kind = (params.kind as Kind) || "livestock";
  const [q, setQ] = useState(params.q || "");
  const [query, setQuery] = useState(params.q || "");
  const [items, setItems] = useState<Item[]>([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [petsId, setPetsId] = useState<number | null>(null);
  const [animals, setAnimals] = useState<Animal[]>([]);
  const seq = useRef(0);
  const filtered = FILTER_KEYS.some((k) => params[k]);

  // The categories row. "Pets" is an animal in the livestock list.
  useEffect(() => {
    api<Animal[]>(null, "/api/animals?kind=all").then(({ data }) => {
      const rows = data || [];
      const pets = rows.find((a) => /^pets?$/i.test(a.name));
      if (pets) setPetsId(pets.id);
      setAnimals(rows.filter((a) => a !== pets));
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
  const pickAnimal = (aid: number | null) => router.setParams({ animal_id: aid ? String(aid) : "", category_id: "", breed_id: "" });
  const openFilters = () => router.push({ pathname: "/shop/filters", params: { kind: kind === "pets" ? "livestock" : kind, ...Object.fromEntries(FILTER_KEYS.map((k) => [k, params[k] || ""])) } });
  // Supplies is everything that isn't livestock (as on the website).
  const cats = kind === "pets" ? [] : animals.filter((a) => (kind === "supplies" ? a.kind !== "livestock" : a.kind === kind));

  const header = (
    <View>
      <View style={st.top}>
        <View style={st.brand}>
          <Image source={require("../../../../assets/logo-mark.png")} style={st.logo} accessibilityIgnoresInvertColors />
          <View>
            <Text style={st.word} accessibilityRole="header">Frontier</Text>
            <Text style={st.wordSub}>MARKETPLACE</Text>
          </View>
        </View>
        <CartButton />
      </View>

      {/* Hero: what Frontier is, the search, and the four kinds of goods. */}
      <View style={st.hero}>
        <Image source={require("../../../../assets/herd.webp")} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityIgnoresInvertColors />
        <LinearGradient colors={["rgba(10,40,20,0.92)", "rgba(20,83,45,0.72)", "rgba(77,124,15,0.55)"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
        <Text style={st.heroKicker}>{"ZAMBIA'S FARM MARKET"}</Text>
        <Text style={st.heroTitle}>{HERO[kind]}</Text>
        <View style={st.search}>
          <Search size={19} color={C.greyText} />
          <TextInput value={q} onChangeText={setQ} placeholder={`Search ${KINDS.find(([k]) => k === kind)?.[1].toLowerCase()}`} placeholderTextColor={C.faint} style={st.searchInput} returnKeyType="search" accessibilityLabel="Search listings" autoCorrect={false} />
          {q ? <Pressable onPress={() => setQ("")} accessibilityLabel="Clear search" hitSlop={8}><X size={16} color={C.muted} /></Pressable> : null}
          <Pressable onPress={openFilters} accessibilityRole="button" accessibilityLabel={filtered ? "Filters (on)" : "Filters"} hitSlop={6} style={st.filterBtn}>
            <SlidersHorizontal size={17} color="#fff" />
            {filtered ? <View style={st.filterDot} /> : null}
          </Pressable>
        </View>
        <View style={st.kinds}>
          {KINDS.map(([k, label]) => {
            const Icon = KIND_ICON[k];
            const on = k === kind;
            return (
              <Pressable key={k} onPress={() => setKind(k)} style={st.kind} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={label}>
                <View style={[st.kindIcon, on && st.kindIconOn]}><Icon size={20} color={on ? C.green : "#fff"} /></View>
                <Text style={[st.kindText, on && { color: "#fff", fontFamily: F.bold }]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {cats.length ? (
        <View style={{ marginTop: S.xl }}>
          <Text style={st.section}>Browse by category</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: S.md, paddingRight: S.gutter }} style={{ marginHorizontal: -S.gutter, paddingLeft: S.gutter, marginTop: S.md }}>
            <Cat label="All" on={!params.animal_id} onPress={() => pickAnimal(null)} />
            {cats.map((a) => (
              <Cat key={a.id} label={a.name} image={a.image_path || a.cover_image} on={String(a.id) === params.animal_id} onPress={() => pickAnimal(a.id)} />
            ))}
          </ScrollView>
        </View>
      ) : null}

      <View style={st.listHead}>
        <Text style={st.section}>{query ? `Results for "${query}"` : filtered ? "Matching listings" : "Fresh listings"}</Text>
        {filtered ? (
          <Pressable onPress={() => router.setParams(Object.fromEntries(FILTER_KEYS.map((k) => [k, ""])))} accessibilityRole="button" hitSlop={8}>
            <Text style={st.clear}>Clear filters</Text>
          </Pressable>
        ) : null}
      </View>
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
        contentContainerStyle={{ paddingHorizontal: S.gutter, paddingBottom: S.xxl, gap: 22 }}
        ListHeaderComponent={header}
        ListEmptyComponent={loading ? <Loading /> : !error ? (
          <Empty title="Nothing here yet" text={query || filtered ? "Try another search or fewer filters." : "New listings appear here as sellers add them."} />
        ) : undefined}
        renderItem={({ item }) => <ListingCard item={item} />}
        onEndReachedThreshold={0.6}
        onEndReached={() => { if (!loading && page < pages) load(page + 1, "append"); }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(1, "refresh")} tintColor={C.green} />}
      />
    </SafeAreaView>
  );
}

function Cat({ label, image, on, onPress }: { label: string; image?: string | null; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={st.cat} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={label}>
      <View style={[st.catImg, on && st.catImgOn]}>
        {image ? <Image source={{ uri: fileUrl(image) }} style={st.catPhoto} contentFit="cover" transition={120} />
          : <LayoutGrid size={22} color={on ? C.green : C.muted} />}
      </View>
      <Text style={[st.catText, on && { color: C.green, fontFamily: F.bold }]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: S.md },
  brand: { flexDirection: "row", alignItems: "center", gap: 10 },
  logo: { width: 42, height: 42, borderRadius: 21, backgroundColor: "#fff" },
  word: { fontFamily: F.heavy, fontSize: 21, lineHeight: 23, color: C.greenDark, letterSpacing: -0.3 },
  wordSub: { fontFamily: F.bold, fontSize: 9.5, letterSpacing: 2.6, color: C.lime, marginTop: 1 },
  hero: { marginTop: S.lg, borderRadius: 26, overflow: "hidden", padding: S.xl, paddingBottom: S.lg, backgroundColor: C.greenDark },
  heroKicker: { fontFamily: F.bold, fontSize: 10.5, letterSpacing: 1.8, color: "#D9F99D" },
  heroTitle: { fontFamily: F.heavy, fontSize: 25, lineHeight: 29, color: "#fff", marginTop: 6, maxWidth: 290 },
  search: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#fff", borderRadius: R.pill, paddingLeft: 16, paddingRight: 5, height: 50, marginTop: S.lg },
  searchInput: { flex: 1, fontFamily: F.regular, fontSize: 15, color: C.ink, height: "100%" },
  filterBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: C.green },
  filterDot: { position: "absolute", top: 6, right: 7, width: 8, height: 8, borderRadius: 4, backgroundColor: "#FDE047" },
  kinds: { flexDirection: "row", justifyContent: "space-between", marginTop: S.lg },
  kind: { alignItems: "center", gap: 6, flex: 1 },
  kindIcon: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.16)", borderWidth: 1, borderColor: "rgba(255,255,255,0.22)" },
  kindIconOn: { backgroundColor: "#FDE047", borderColor: "#FDE047" },
  kindText: { fontFamily: F.medium, fontSize: 12, color: "rgba(255,255,255,0.85)" },
  section: { fontFamily: F.heavy, fontSize: 19, color: C.ink },
  cat: { alignItems: "center", width: 70, gap: 6 },
  catImg: { width: 62, height: 62, borderRadius: 31, backgroundColor: C.fill, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "transparent", overflow: "hidden" },
  catImgOn: { borderColor: C.green },
  catPhoto: { width: "100%", height: "100%" },
  catText: { fontFamily: F.medium, fontSize: 12, color: C.text },
  listHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: S.xl, marginBottom: S.md },
  clear: { fontFamily: F.semibold, fontSize: 13, color: C.green },
});
