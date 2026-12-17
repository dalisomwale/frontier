// 03 Listing: photos (with Verified and Save on top), the title, price and
// key facts, how many, the details, the description, then related listings;
// ask about it, add to cart, or buy now (straight to checkout with just this
// listing).
import { useEffect, useState } from "react";
import { Dimensions, FlatList, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { BadgeCheck, CalendarDays, ChevronLeft, Heart, Layers, MapPin, MessageSquare, Minus, Plus, ShoppingBag } from "lucide-react-native";
import { api, ApiError, fileUrl } from "@/lib/api";
import { useCart } from "@/lib/cart";
import { kwacha, unitLabel } from "@/lib/format";
import { useSaved } from "@/lib/saved";
import { Button, ErrorNote, H1, H2, IconButton, Loading, Small, Txt } from "@/ui/kit";
import { C, F, R, S } from "@/ui/theme";

export default function Listing() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const cart = useCart();
  const saved = useSaved();
  const [l, setL] = useState<any>(null);
  const [error, setError] = useState("");
  const [qty, setQty] = useState(1);
  const [photo, setPhoto] = useState(0);
  const [added, setAdded] = useState(false);
  const [related, setRelated] = useState<any[]>([]);
  const width = Dimensions.get("window").width;

  useEffect(() => {
    api(null, `/api/livestock/${id}`).then(({ data }) => setL(data)).catch((e: ApiError) => setError(e.status === 404 ? "This listing is no longer available." : e.message));
  }, [id]);

  // Related: the same kind and purpose first, topped up with the same animal.
  useEffect(() => {
    if (!l?.animal_id) return;
    let live = true;
    const ask = (extra: Record<string, string>) =>
      api<any[]>(null, `/api/livestock?${new URLSearchParams({ limit: "8", exclude: String(id), animal_id: String(l.animal_id), ...extra })}`).then((r) => r.data || []).catch(() => []);
    (async () => {
      let rows = l.category_id ? await ask({ category_id: String(l.category_id) }) : [];
      if (rows.length < 4) {
        const more = await ask({});
        rows = [...rows, ...more.filter((m) => !rows.some((r) => r.id === m.id))];
      }
      if (live) setRelated(rows.slice(0, 8));
    })();
    return () => { live = false; };
  }, [l?.animal_id, l?.category_id, id]);

  if (error) return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.page, padding: S.gutter }}>
      <Pressable onPress={() => router.back()} accessibilityLabel="Back"><ChevronLeft size={24} color={C.ink} /></Pressable>
      <ErrorNote message={error} />
    </SafeAreaView>
  );
  if (!l) return <SafeAreaView style={{ flex: 1, backgroundColor: C.page }}><Loading /></SafeAreaView>;

  const lot = l.price_unit === "lot";
  const max = Math.max(1, Number(l.quantity) || 1);
  const canQty = !lot && max > 1;
  const facts = [
    l.location ? { icon: MapPin, text: l.location } : null,
    l.quantity ? { icon: Layers, text: `${l.quantity} ${l.animal_kind === "livestock" ? "head" : unitLabel(l.price_unit) || "available"}` } : null,
    l.age_months ? { icon: CalendarDays, text: `${l.age_months} months old` } : null,
  ].filter(Boolean) as { icon: typeof MapPin; text: string }[];
  const verified = l.verification === "verified";
  const photos: { image_path: string; thumb_path: string }[] = l.images?.length ? l.images : [];
  const line = { id: Number(id), qty: lot ? 1 : qty };

  const details = [
    ["Animal", l.animal_kind === "livestock" ? l.animal_name : null],
    ["Type", l.animal_kind !== "livestock" ? l.animal_name : null],
    ["Purpose", l.animal_kind === "livestock" ? l.category_name : null],
    ["Breed", l.breed_name],
    ["Weight", l.weight_min ? `${Math.round(l.weight_min)}${l.weight_max ? `–${Math.round(l.weight_max)}` : ""} kg` : null],
    ["Condition", l.item_condition ? (l.item_condition === "new" ? "New" : "Used") : null],
  ].filter(([, v]) => v) as [string, string][];

  return (
    <View style={{ flex: 1, backgroundColor: C.page }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 140 }}>
        <View style={{ width, height: width * 1.17, backgroundColor: C.fill }}>
          {photos.length ? (
            <FlatList
              data={photos}
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              keyExtractor={(p, i) => `${p.image_path}${i}`}
              onMomentumScrollEnd={(e) => setPhoto(Math.round(e.nativeEvent.contentOffset.x / width))}
              renderItem={({ item }) => (
                <Image source={{ uri: fileUrl(item.image_path) }} placeholder={{ uri: fileUrl(item.thumb_path) }} style={{ width, height: width * 1.17 }} contentFit="cover" transition={150} accessibilityLabel={l.title} />
              )}
            />
          ) : null}
          <View style={[st.overlay, { top: insets.top + 8 }]}>
            <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/shop"))} style={st.round} accessibilityRole="button" accessibilityLabel="Back">
              <ChevronLeft size={22} color={C.ink} />
            </Pressable>
            <View style={st.topRight}>
              {verified ? (
                <View style={st.verified} accessibilityLabel="Verified by Frontier">
                  <BadgeCheck size={16} color={C.green} />
                  <Text style={st.verifiedText}>Verified</Text>
                </View>
              ) : null}
              <Pressable onPress={() => saved.toggle(Number(id))} style={st.round} accessibilityRole="button" accessibilityLabel={saved.has(Number(id)) ? "Remove from saved" : "Save"}>
                <Heart size={19} color={saved.has(Number(id)) ? C.orange : C.ink} fill={saved.has(Number(id)) ? C.orange : "transparent"} />
              </Pressable>
            </View>
          </View>
          {photos.length > 1 ? (
            <View style={st.dots}>{photos.map((_, i) => <View key={i} style={[st.pdot, i === photo && { backgroundColor: "#fff", width: 16 }]} />)}</View>
          ) : null}
        </View>

        <View style={{ paddingHorizontal: S.gutter, paddingTop: S.xl }}>
          <H1 style={{ fontSize: 30, lineHeight: 36 }}>{l.title}</H1>
          <View style={st.priceRow}>
            <Text style={st.price}>{l.price ? kwacha(l.price) : "Price on request"}</Text>
            {l.price ? <Small>/ {lot ? "the whole lot" : unitLabel(l.price_unit)}</Small> : null}
            {l.price_negotiable ? <View style={st.tag}><Text style={st.tagText}>Negotiable</Text></View> : null}
          </View>
          {facts.length ? (
            <View style={st.facts}>
              {facts.map(({ icon: Icon, text }) => (
                <View key={text} style={st.fact}><Icon size={14} color={C.green} /><Text style={st.factText} numberOfLines={1}>{text}</Text></View>
              ))}
            </View>
          ) : null}

          {canQty ? (
            <View style={st.qtyRow}>
              <View>
                <Txt style={{ fontFamily: F.semibold }}>How many</Txt>
                <Small>{max} available</Small>
              </View>
              <View style={st.stepper}>
                <Pressable onPress={() => setQty((q) => Math.max(1, q - 1))} accessibilityLabel="Fewer" style={st.stepBtn}><Minus size={16} color={C.ink} /></Pressable>
                <Text style={st.qty} accessibilityLabel={`${qty}`}>{qty}</Text>
                <Pressable onPress={() => setQty((q) => Math.min(max, q + 1))} accessibilityLabel="More" style={st.stepBtn}><Plus size={16} color={C.ink} /></Pressable>
              </View>
            </View>
          ) : null}
          {added ? <Small style={{ marginTop: S.md, color: C.green }}>Added to your cart.</Small> : null}

          {details.length ? (
            <View style={st.section}>
              <H2>Details</H2>
              <View style={st.card}>
                {details.map(([k, v], i) => (
                  <View key={k} style={[st.detail, i === details.length - 1 && { borderBottomWidth: 0 }]}><Small>{k}</Small><Txt style={{ fontFamily: F.semibold }}>{v}</Txt></View>
                ))}
              </View>
            </View>
          ) : null}

          {l.description ? (
            <View style={st.section}>
              <H2>About this listing</H2>
              <Txt style={{ marginTop: S.sm, lineHeight: 22 }}>{l.description}</Txt>
            </View>
          ) : null}
        </View>

        {related.length ? (
          <View style={st.section}>
            <H2 style={{ paddingHorizontal: S.gutter }}>Related listings</H2>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: S.gutter, gap: S.md, paddingTop: S.sm }}>
              {related.map((r) => (
                <Pressable key={r.id} style={{ width: 150 }} onPress={() => router.push(`/shop/listing/${r.id}`)} accessibilityRole="button"
                  accessibilityLabel={`${r.title}, ${r.price ? kwacha(r.price) : "price on request"}`}>
                  <View style={st.relImg}>
                    {r.thumb_path || r.image_path ? (
                      <Image source={{ uri: fileUrl(r.image_path || r.thumb_path) }} placeholder={{ uri: fileUrl(r.thumb_path) }} style={{ flex: 1 }} contentFit="cover" transition={150} />
                    ) : null}
                  </View>
                  <Text style={st.relTitle} numberOfLines={1}>{r.title}</Text>
                  <Text style={st.relPrice} numberOfLines={1}>{r.price ? kwacha(r.price) : "Price on request"}</Text>
                  {r.location ? <Small numberOfLines={1}>{r.location}</Small> : null}
                </Pressable>
              ))}
            </ScrollView>
          </View>
        ) : null}
      </ScrollView>

      <View style={[st.bar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <IconButton label="Ask about this" onPress={() => router.push({ pathname: "/shop/inquire/[id]", params: { id: String(id), title: l.title } })}>
          <MessageSquare size={19} color={C.ink} />
        </IconButton>
        <IconButton label="Add to cart" onPress={() => { cart.add(line.id, line.qty); setAdded(true); }}>
          <ShoppingBag size={19} color={C.ink} />
        </IconButton>
        <Button title="Buy now" style={{ flex: 1 }} onPress={() => router.push({ pathname: "/shop/checkout", params: { only: JSON.stringify([line]) } })} />
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  overlay: { position: "absolute", left: S.gutter, right: S.gutter, flexDirection: "row", justifyContent: "space-between" },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  dots: { position: "absolute", bottom: 12, alignSelf: "center", flexDirection: "row", gap: 5 },
  pdot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.55)" },
  topRight: { flexDirection: "row", alignItems: "center", gap: S.sm },
  verified: { flexDirection: "row", gap: 5, alignItems: "center", backgroundColor: "#fff", borderRadius: R.pill, paddingHorizontal: 12, height: 36 },
  verifiedText: { fontFamily: F.bold, fontSize: 13, color: C.green },
  priceRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6, marginTop: S.sm },
  price: { fontFamily: F.heavy, fontSize: 26, color: C.green },
  tag: { backgroundColor: C.greenSoft, borderRadius: R.pill, paddingHorizontal: 10, paddingVertical: 3, marginLeft: 4 },
  tagText: { fontFamily: F.semibold, fontSize: 12, color: C.green },
  facts: { flexDirection: "row", flexWrap: "wrap", gap: S.sm, marginTop: S.md },
  fact: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: C.fill, borderRadius: R.pill, paddingHorizontal: 12, height: 32, maxWidth: "100%" },
  factText: { fontFamily: F.medium, fontSize: 13, color: C.text },
  qtyRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: S.lg, backgroundColor: "#fff", borderRadius: R.lg, borderWidth: 1, borderColor: C.line, padding: S.md },
  section: { marginTop: S.xxl },
  card: { backgroundColor: "#fff", borderRadius: R.lg, borderWidth: 1, borderColor: C.line, paddingHorizontal: S.lg, marginTop: S.sm },
  relImg: { width: 150, height: 160, borderRadius: 18, overflow: "hidden", backgroundColor: C.fill },
  relTitle: { fontFamily: F.medium, fontSize: 14, color: C.ink, marginTop: 8 },
  relPrice: { fontFamily: F.bold, fontSize: 13.5, color: C.green, marginTop: 1 },
  stepper: { flexDirection: "row", alignItems: "center", backgroundColor: C.fill, borderRadius: R.pill },
  stepBtn: { width: 42, height: 42, alignItems: "center", justifyContent: "center" },
  qty: { minWidth: 32, textAlign: "center", fontFamily: F.bold, fontSize: 16, color: C.ink },
  detail: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
  bar: { position: "absolute", left: 0, right: 0, bottom: 0, flexDirection: "row", gap: 10, alignItems: "center", paddingHorizontal: S.gutter, paddingTop: 12, backgroundColor: C.page },
});
