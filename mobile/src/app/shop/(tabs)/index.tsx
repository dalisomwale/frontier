// 01 Home: find livestock (and feed, farm supplies, pets). Flyer slides for
// the chosen kind, a search that suggests as you type, the kinds of goods
// on sale right now, word filters, then a two-column grid that loads more as
// you scroll. Browse by Suppliers opens a trusted supplier's products. More filters (purpose, breed, province) come from the Filters
// sheet through the address.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { Search, SlidersHorizontal, Tag, X } from "lucide-react-native";
import { api, fileUrl } from "@/lib/api";
import { kwacha } from "@/lib/format";
import type { Supplier } from "@/lib/suppliers";
import HeroSlides from "@/features/HeroSlides";
import { KindArt } from "@/ui/Illustrations";
import { CartButton, ListingCard, ListingItem } from "@/ui/ListingCard";
import { Empty, ErrorNote, Loading, Wash } from "@/ui/kit";
import { C, F, R, S } from "@/ui/theme";

export type Kind = "livestock" | "feed" | "supplies" | "pets";
export const KINDS: [Kind, string][] = [["livestock", "Livestock"], ["feed", "Feed"], ["supplies", "Supplies"], ["pets", "Pets"]];
const KIND_TINT: Record<Kind, { bg: string; on: string }> = {
  livestock: { bg: "#EEF6E6", on: "#CFE8B4" },
  feed: { bg: "#FDF6E3", on: "#F8E3A8" },
  supplies: { bg: "#EAF4F0", on: "#C4E3D6" },
  pets: { bg: "#FBEFF3", on: "#F5CFDB" },
};

type Item = ListingItem & { quantity: number };
type Animal = { id: number; name: string; kind: string | null; livestock_count: number };
type Suggestion = { key: string; label: string; hint?: string; onPick: () => void; listing?: boolean };
const FILTER_KEYS = ["animal_id", "category_id", "breed_id", "location"] as const;

const isPets = (a: Animal) => /^pets?$/i.test(a.name);
// Which kind of goods an animal (or product type) belongs to.
const kindOf = (a: Animal): Kind => (isPets(a) ? "pets" : a.kind === "livestock" ? "livestock" : a.kind === "feed" ? "feed" : "supplies");
// The types listed under a kind. Supplies is everything that isn't
// livestock (as on the website), so feed shows there too.
const inKind = (a: Animal, k: Kind) => (k === "pets" ? isPets(a) : k === "livestock" ? a.kind === "livestock" && !isPets(a) : k === "supplies" ? a.kind !== "livestock" : a.kind === k);

export default function Home() {
  const params = useLocalSearchParams<Record<string, string>>();
  const [q, setQ] = useState(params.q || "");
  const [query, setQuery] = useState(params.q || "");
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [found, setFound] = useState<{ id: number; title: string; price: number | null }[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [animals, setAnimals] = useState<Animal[] | null>(null);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const seq = useRef(0);
  const filtered = FILTER_KEYS.some((k) => params[k]);

  // Only what is on sale right now: types with listings, and the kinds
  // they make up.
  const live = useMemo(() => (animals || []).filter((a) => Number(a.livestock_count) > 0), [animals]);
  const kinds = useMemo(() => KINDS.filter(([k]) => live.some((a) => inKind(a, k))), [live]);
  const wanted = (params.kind as Kind) || "livestock";
  const kind: Kind = !animals || !kinds.length || kinds.some(([k]) => k === wanted) ? wanted : kinds[0][0];
  const petsId = (animals || []).find(isPets)?.id ?? null;
  const types = kind === "pets" ? [] : live.filter((a) => inKind(a, kind));

  useEffect(() => {
    api<Animal[]>(null, "/api/animals?kind=all").then(({ data }) => setAnimals(data || [])).catch(() => setAnimals([]));
    api<Supplier[]>(null, "/api/suppliers").then(({ data }) => setSuppliers(data || [])).catch(() => setSuppliers([]));
  }, []);

  // Suggestions as you type: matching types of goods, and listings.
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setFound([]); return; } // eslint-disable-line react-hooks/set-state-in-effect
    let on = true;
    const t = setTimeout(() => {
      api<any[]>(null, `/api/livestock?${new URLSearchParams({ kind: "all", q: term, limit: "12", page: "1" })}`)
        .then(({ data }) => {
          if (!on) return;
          const seen = new Set<string>();
          setFound((data || []).filter((l) => { const k = String(l.title).toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; })
            .map((l) => ({ id: l.id, title: l.title, price: l.price })));
        })
        .catch(() => null);
    }, 220);
    return () => { on = false; clearTimeout(t); };
  }, [q]);

  const load = useCallback(async (p: number, mode: "replace" | "append" | "refresh" = "replace") => {
    if (kind === "pets" && !petsId) return;
    const my = ++seq.current;
    if (mode === "replace") setLoading(true);
    if (mode === "refresh") setRefreshing(true);
    setError("");
    try {
      const sp = new URLSearchParams({ page: String(p), limit: "20" });
      if (kind === "pets") { sp.set("animal_id", String(petsId)); sp.set("kind", "livestock"); }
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

  const runSearch = (term: string) => { setQ(term); setQuery(term.trim()); setSuggestOpen(false); };
  const clearSearch = () => { setQ(""); setQuery(""); setFound([]); setSuggestOpen(false); };

  const term = q.trim();
  const lower = term.toLowerCase();
  const suggestions: Suggestion[] = !suggestOpen || term.length < 2 ? [] : [
    ...live.filter((a) => a.name.toLowerCase().includes(lower)).slice(0, 3).map((a) => ({
      key: `a${a.id}`, label: a.name, hint: `${KINDS.find(([k]) => k === kindOf(a))?.[1]} · ${a.livestock_count} listed`,
      onPick: () => { clearSearch(); router.setParams({ kind: kindOf(a), animal_id: kindOf(a) === "pets" ? "" : String(a.id), category_id: "", breed_id: "" }); },
    })),
    ...found.slice(0, 5).map((l) => ({
      key: `l${l.id}`, label: l.title, hint: l.price ? kwacha(l.price) : undefined, listing: true,
      onPick: () => { setSuggestOpen(false); router.push(`/shop/listing/${l.id}`); },
    })),
  ];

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

      <HeroSlides kind={kind} petsId={petsId} />

      <View style={[st.search, suggestions.length ? st.searchOpen : null]}>
        <Search size={18} color={C.greyText} />
        <TextInput
          value={q}
          onChangeText={(v) => { setQ(v); setSuggestOpen(true); if (!v.trim()) setQuery(""); }}
          onSubmitEditing={() => runSearch(q)}
          onFocus={() => setSuggestOpen(true)}
          placeholder="Search animals, feed, supplies…"
          placeholderTextColor={C.faint}
          style={st.searchInput}
          returnKeyType="search"
          accessibilityLabel="Search listings"
          autoCorrect={false}
        />
        {q ? <Pressable onPress={clearSearch} accessibilityLabel="Clear search" hitSlop={8}><X size={16} color={C.muted} /></Pressable> : null}
      </View>
      {suggestions.length ? (
        <View style={st.suggest} accessibilityRole="menu">
          {suggestions.map((s) => (
            <Pressable key={s.key} onPress={s.onPick} style={({ pressed }) => [st.sRow, pressed && { backgroundColor: C.fill }]} accessibilityRole="button" accessibilityLabel={s.hint ? `${s.label}, ${s.hint}` : s.label}>
              {s.listing ? <Search size={15} color={C.faint} /> : <Tag size={15} color={C.green} />}
              <Text style={st.sText} numberOfLines={1}>{s.label}</Text>
              {s.hint ? <Text style={st.sHint} numberOfLines={1}>{s.hint}</Text> : null}
            </Pressable>
          ))}
          <Pressable onPress={() => runSearch(q)} style={({ pressed }) => [st.sRow, st.sAll, pressed && { backgroundColor: C.fill }]} accessibilityRole="button">
            <Search size={15} color={C.green} />
            <Text style={[st.sText, { color: C.green, fontFamily: F.semibold }]} numberOfLines={1}>{`See all results for "${term}"`}</Text>
          </Pressable>
        </View>
      ) : null}

      {kinds.length ? (
        <View style={{ marginTop: S.xl }}>
          <Text style={st.section}>Browse by category</Text>
          <View style={st.kinds}>
            {kinds.map(([k, label]) => {
              const on = k === kind;
              return (
                <Pressable key={k} onPress={() => setKind(k)} style={({ pressed }) => [st.kind, { backgroundColor: on ? KIND_TINT[k].on : KIND_TINT[k].bg }, pressed && { opacity: 0.85 }]}
                  accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={label}>
                  <KindArt kind={k} size={46} />
                  <Text style={[st.kindText, on && { color: C.ink, fontFamily: F.bold }]}>{label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}

      {suppliers.length ? (
        <View style={{ marginTop: S.xl }}>
          <Text style={st.section}>Browse by Suppliers</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingRight: S.gutter }} style={{ marginHorizontal: -S.gutter, paddingLeft: S.gutter, marginTop: S.md }}>
            {suppliers.map((x) => (
              <Pressable key={x.slug} onPress={() => router.push(`/shop/supplier/${x.slug}`)} style={({ pressed }) => [st.sup, pressed && { opacity: 0.85 }]}
                accessibilityRole="button" accessibilityLabel={`${x.name}: see their products`}>
                <View style={st.supPlate}>
                  <Image source={{ uri: fileUrl(x.logo) }} style={st.supLogo} contentFit="contain" transition={150} />
                </View>
                <Text style={st.supName} numberOfLines={2}>{x.name}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}

      <View style={st.filterHead}>
        <Text style={st.section}>Filter by</Text>
        <Pressable onPress={openFilters} accessibilityRole="button" accessibilityLabel={filtered ? "More filters (on)" : "More filters"} hitSlop={8} style={({ pressed }) => [st.filterBtn, pressed && { opacity: 0.6 }]}>
          <SlidersHorizontal size={20} color={C.ink} />
          {filtered ? <View style={st.filterDot} /> : null}
        </Pressable>
      </View>
      {types.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: S.sm, paddingRight: S.gutter }} style={{ marginHorizontal: -S.gutter, paddingLeft: S.gutter, marginTop: S.md }}>
          <Chip label="All" on={!params.animal_id} onPress={() => pickAnimal(null)} />
          {types.map((a) => <Chip key={a.id} label={a.name} on={String(a.id) === params.animal_id} onPress={() => pickAnimal(a.id)} />)}
        </ScrollView>
      ) : null}

      <View style={st.listHead}>
        <Text style={st.section}>{query ? `Results for "${query}"` : filtered ? "Matching listings" : "Listings"}</Text>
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
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={header}
        ListEmptyComponent={loading ? <Loading /> : !error ? (
          <Empty art="search" title="Nothing here yet" text={query || filtered ? "Try another search or fewer filters." : "New listings appear here as sellers add them."} />
        ) : undefined}
        renderItem={({ item }) => <ListingCard item={item} />}
        onEndReachedThreshold={0.6}
        onEndReached={() => { if (!loading && page < pages) load(page + 1, "append"); }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(1, "refresh")} tintColor={C.green} />}
      />
    </SafeAreaView>
  );
}

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [st.chip, on && st.chipOn, pressed && { opacity: 0.8 }]} accessibilityRole="button" accessibilityState={{ selected: on }}>
      <Text style={[st.chipText, on && st.chipTextOn]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: S.md },
  brand: { flexDirection: "row", alignItems: "center", gap: 10 },
  logo: { width: 42, height: 42, borderRadius: 21, backgroundColor: "#fff" },
  word: { fontFamily: F.heavy, fontSize: 21, lineHeight: 23, color: C.greenDark, letterSpacing: -0.3 },
  wordSub: { fontFamily: F.bold, fontSize: 9.5, letterSpacing: 2.6, color: C.lime, marginTop: 1 },
  search: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: C.fill, borderRadius: R.pill, paddingHorizontal: 16, height: 44, marginTop: S.lg },
  searchOpen: { borderBottomLeftRadius: 0, borderBottomRightRadius: 0, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  searchInput: { flex: 1, fontFamily: F.regular, fontSize: 14.5, color: C.ink, height: "100%" },
  suggest: { backgroundColor: "#fff", borderBottomLeftRadius: 18, borderBottomRightRadius: 18, paddingVertical: 4, shadowColor: "#0F1A12", shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 3 },
  sRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, height: 42 },
  sAll: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border },
  sText: { flex: 1, fontFamily: F.medium, fontSize: 14, color: C.ink },
  sHint: { fontFamily: F.regular, fontSize: 12, color: C.muted, maxWidth: 140 },
  kinds: { flexDirection: "row", gap: 10, marginTop: S.md },
  kind: { width: "23%", flexGrow: 1, maxWidth: "25%", alignItems: "center", borderRadius: 20, paddingTop: 10, paddingBottom: 10, gap: 4 },
  kindText: { fontFamily: F.semibold, fontSize: 12, color: C.text },
  section: { fontFamily: F.heavy, fontSize: 19, color: C.ink },
  sup: { width: 132 },
  supPlate: { height: 86, borderRadius: 18, backgroundColor: C.fill, alignItems: "center", justifyContent: "center", padding: 12 },
  supLogo: { width: "100%", height: "100%" },
  supName: { fontFamily: F.semibold, fontSize: 12.5, lineHeight: 16, color: C.text, marginTop: 6 },
  filterHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: S.xl },
  filterBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: C.fill },
  filterDot: { position: "absolute", top: 8, right: 8, width: 8, height: 8, borderRadius: 4, backgroundColor: C.dot },
  chip: { height: 36, paddingHorizontal: 16, borderRadius: R.pill, backgroundColor: C.fill, alignItems: "center", justifyContent: "center" },
  chipOn: { backgroundColor: C.green },
  chipText: { fontFamily: F.medium, fontSize: 13.5, color: C.text },
  chipTextOn: { color: "#fff", fontFamily: F.semibold },
  listHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: S.xl, marginBottom: S.md },
  clear: { fontFamily: F.semibold, fontSize: 13, color: C.green },
});
