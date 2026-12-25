// A trusted supplier's page (from Browse by Suppliers on Home): their logo,
// then "Products By <name>" with type chips (when they sell more than one
// kind), where to buy from (their pickup points: a dropdown, "Near me" from
// the phone's position, and a map of the pickups), and their products from
// there in two columns that load more as you scroll.
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { Image } from "expo-image";
import { LocateFixed } from "lucide-react-native";
import { api, fileUrl } from "@/lib/api";
import { Pickup, SUPPLY_KIND_NAMES, Supplier } from "@/lib/suppliers";
import PickupMap from "@/ui/PickupMap";
import { myPosition, Point } from "@/ui/place";
import Select from "@/ui/Select";
import { CartButton, ListingCard, ListingItem } from "@/ui/ListingCard";
import { Empty, ErrorNote, H1, Loading, Screen } from "@/ui/kit";
import { C, F, R, S } from "@/ui/theme";

const KIND_NAMES = SUPPLY_KIND_NAMES;

// Straight-line distance in km between two points.
function kmBetween(a: Point, b: Point) {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}
const kmText = (km: number) => (km < 10 ? `${km.toFixed(1)} km` : `${Math.round(km)} km`);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export default function SupplierScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const [supplier, setSupplier] = useState<Supplier | null>(null);
  const [missing, setMissing] = useState(false);
  const [kind, setKind] = useState("");
  const [pickups, setPickups] = useState<Pickup[]>([]);
  const [pickup, setPickup] = useState("");
  const [me, setMe] = useState<Point | null>(null);
  const [locating, setLocating] = useState(false);
  const [nearNote, setNearNote] = useState("");
  const [items, setItems] = useState<ListingItem[]>([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const seq = useRef(0);

  useEffect(() => {
    api<Supplier>(null, `/api/suppliers/${encodeURIComponent(String(slug || ""))}`)
      .then(({ data }) => setSupplier(data))
      .catch(() => { setMissing(true); setLoading(false); });
    api<Pickup[]>(null, `/api/suppliers/${encodeURIComponent(String(slug || ""))}/pickups`)
      .then(({ data }) => setPickups(data || []))
      .catch(() => setPickups([]));
  }, [slug]);

  // Near me: the phone's position, every pickup point's distance from it,
  // nearest first, and the nearest one chosen.
  async function nearMe() {
    setLocating(true);
    setNearNote("");
    try {
      const here = await myPosition();
      const withKm = pickups.map((p) => ({ ...p, km: p.lat !== null && p.lng !== null ? kmBetween(here, { lat: p.lat, lng: p.lng }) : null }))
        .sort((a, b) => (a.km ?? Infinity) - (b.km ?? Infinity));
      setMe(here);
      setPickups(withKm);
      const nearest = withKm.find((p) => p.km !== null);
      if (nearest) {
        setPickup(nearest.key);
        setNearNote(`Nearest pickup: ${nearest.label}, ${kmText(nearest.km!)} away`);
      } else {
        setNearNote("These pickup points aren't on the map yet. Please choose one from the list.");
      }
    } catch (e: any) {
      setNearNote(e.message || "We couldn't find your position.");
    } finally {
      setLocating(false);
    }
  }
  const choosePickup = (key: string) => { setPickup(key); setNearNote(""); };

  const load = useCallback(async (p: number, mode: "replace" | "append" | "refresh" = "replace") => {
    if (!supplier) return;
    const my = ++seq.current;
    if (mode === "replace") setLoading(true);
    if (mode === "refresh") setRefreshing(true);
    setError("");
    try {
      const sp = new URLSearchParams({ supplier: supplier.slug, kind: kind || "all", page: String(p), limit: "20" });
      if (pickup) sp.set("pickup", pickup);
      const res = await api<ListingItem[]>(null, `/api/livestock?${sp}`);
      if (my !== seq.current) return;
      setItems((cur) => (mode === "append" ? [...cur, ...res.data] : res.data));
      setPage(p);
      setPages(res.pagination?.total || 1);
    } catch (e: any) {
      if (my === seq.current) setError(e.message);
    } finally {
      if (my === seq.current) { setLoading(false); setRefreshing(false); }
    }
  }, [supplier, kind, pickup]);

  useEffect(() => { load(1); }, [load]); // eslint-disable-line react-hooks/set-state-in-effect

  if (missing) {
    return (
      <Screen back="back">
        <Empty art="search" title="We couldn't find that supplier" text="Please choose one from Browse by Suppliers on Home." />
      </Screen>
    );
  }

  const kinds = Object.entries(supplier?.kinds || {}).filter(([k, n]) => KIND_NAMES[k] && n > 0);
  const header = supplier ? (
    <View>
      <H1 style={{ marginTop: S.md }}>{supplier.name}</H1>
      <View style={st.plate} accessibilityRole="image" accessibilityLabel={`${supplier.name} logo`}>
        <Image source={{ uri: fileUrl(supplier.logo) }} style={st.logo} contentFit="contain" transition={150} />
      </View>
      <Text style={st.section} accessibilityRole="header">{`Products By ${supplier.name}`}</Text>
      {kinds.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: S.sm, paddingRight: S.gutter }} style={{ marginHorizontal: -S.gutter, paddingLeft: S.gutter, marginTop: S.md }}>
          <Chip label="All" on={!kind} onPress={() => setKind("")} />
          {kinds.map(([k]) => <Chip key={k} label={KIND_NAMES[k]} on={kind === k} onPress={() => setKind(k)} />)}
        </ScrollView>
      ) : null}
      {pickups.length ? (
        <View style={st.where}>
          <Text style={st.whereTitle} accessibilityRole="header">Where to buy from</Text>
          <Text style={st.whereSub}>Choose a pickup point, or find the one nearest you.</Text>
          <View style={st.whereRow}>
            <View style={{ flex: 1 }}>
              <Select placeholder="All pickup points" title="Where to buy from" value={pickup} onChange={choosePickup}
                options={[
                  { value: "", label: "All pickup points", hint: plural(pickups.length, "place") },
                  ...pickups.map((p) => ({
                    value: p.key,
                    label: p.label,
                    hint: [p.province && p.province !== p.label ? p.province : "", p.km != null ? `${kmText(p.km)} away` : "", plural(p.product_count, "product")].filter(Boolean).join(" · "),
                  })),
                ]} />
            </View>
            <Pressable onPress={nearMe} disabled={locating} style={({ pressed }) => [st.near, me && st.nearOn, pressed && { opacity: 0.85 }]}
              accessibilityRole="button" accessibilityLabel="Near me: find the pickup point nearest you">
              {locating ? <ActivityIndicator size="small" color={me ? "#fff" : C.green} /> : <LocateFixed size={17} color={me ? "#fff" : C.green} strokeWidth={2.4} />}
              <Text style={[st.nearText, me && { color: "#fff" }]}>Near me</Text>
            </Pressable>
          </View>
          {nearNote ? <Text style={st.nearNote}>{nearNote}</Text> : null}
          {pickups.some((p) => p.lat !== null) ? (
            <View style={{ marginTop: S.sm }}>
              <PickupMap pickups={pickups} chosen={pickup} me={me} onChoose={choosePickup} />
            </View>
          ) : null}
        </View>
      ) : null}
      {error ? <ErrorNote message={error} onRetry={() => load(1)} /> : null}
      <View style={{ height: S.md }} />
    </View>
  ) : undefined;

  return (
    <Screen back="back" right={<CartButton />} scroll={false}>
      <FlatList
        data={loading ? [] : items}
        keyExtractor={(it) => String(it.id)}
        numColumns={2}
        columnWrapperStyle={{ gap: 14 }}
        contentContainerStyle={{ paddingBottom: S.xxl, gap: 22 }}
        ListHeaderComponent={header}
        ListEmptyComponent={loading ? <Loading /> : !error ? (
          <Empty art="search" title={kind || pickup ? "Nothing here at the moment" : `No products from ${supplier?.name || "this supplier"} yet`}
            text={pickup ? "Try another pickup point, or all of them." : kind ? "Try a different type." : "Please check back soon."} />
        ) : undefined}
        renderItem={({ item }) => <ListingCard item={item} />}
        onEndReachedThreshold={0.6}
        onEndReached={() => { if (!loading && page < pages) load(page + 1, "append"); }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(1, "refresh")} tintColor={C.green} />}
      />
    </Screen>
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
  plate: { marginTop: S.lg, height: 150, borderRadius: 20, backgroundColor: C.fill, alignItems: "center", justifyContent: "center", padding: 18 },
  logo: { width: "80%", height: "100%" },
  section: { fontFamily: F.heavy, fontSize: 19, color: C.ink, marginTop: S.xl },
  where: { marginTop: S.lg, backgroundColor: C.card, borderRadius: 22, padding: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  whereTitle: { fontFamily: F.bold, fontSize: 15.5, color: C.ink },
  whereSub: { fontFamily: F.regular, fontSize: 12.5, color: C.muted, marginTop: 2, marginBottom: S.md },
  whereRow: { flexDirection: "row", alignItems: "flex-start", gap: S.sm },
  near: { height: 50, paddingHorizontal: 14, borderRadius: R.pill, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: C.greenSoft },
  nearOn: { backgroundColor: C.green },
  nearText: { fontFamily: F.bold, fontSize: 13.5, color: C.green },
  nearNote: { fontFamily: F.semibold, fontSize: 12.5, color: C.green, marginBottom: 4 },
  chip: { height: 36, paddingHorizontal: 16, borderRadius: R.pill, backgroundColor: C.fill, alignItems: "center", justifyContent: "center" },
  chipOn: { backgroundColor: C.green },
  chipText: { fontFamily: F.medium, fontSize: 13.5, color: C.text },
  chipTextOn: { color: "#fff", fontFamily: F.semibold },
});
