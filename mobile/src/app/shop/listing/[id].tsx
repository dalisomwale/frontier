// 03 Listing: photos (the word Verified on top when checked), the name, the price, how many, all
// the details in one card, the seller's ratings and reviews, then related
// listings; ask about it, add to cart, or buy now (straight to checkout with
// just this listing).
import { useEffect, useState } from "react";
import { Dimensions, FlatList, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { ChevronLeft, MessageSquare, Minus, Plus, ShoppingCart, Star } from "lucide-react-native";
import { api, ApiError, fileUrl } from "@/lib/api";
import { useCart } from "@/lib/cart";
import { kwacha, shortDate, unitLabel } from "@/lib/format";
import { kmText, nearParam } from "@/lib/pickups";
import { Button, ErrorNote, IconButton, Loading, Small } from "@/ui/kit";
import { EmptyArt } from "@/ui/Illustrations";
import { ListingCard } from "@/ui/ListingCard";
import { C, F, R, S } from "@/ui/theme";

export default function Listing() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const cart = useCart();
  const [l, setL] = useState<any>(null);
  const [error, setError] = useState("");
  const [qty, setQty] = useState(1);
  const [photo, setPhoto] = useState(0);
  const [added, setAdded] = useState(false);
  const [related, setRelated] = useState<any[]>([]);
  const [reviews, setReviews] = useState<Reviews | null>(null);
  const width = Dimensions.get("window").width;

  useEffect(() => {
    api(null, `/api/livestock/${id}${nearParam() ? `?near=${nearParam()}` : ""}`).then(({ data }) => setL(data)).catch((e: ApiError) => setError(e.status === 404 ? "This listing is no longer available." : e.message));
  }, [id]);

  useEffect(() => {
    api<Reviews>(null, `/api/livestock/${id}/reviews`).then(({ data }) => setReviews(data)).catch(() => setReviews({ count: 0, average: null, reviews: [] }));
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
  const verified = l.verification === "verified";
  const photos: { image_path: string; thumb_path: string }[] = l.images?.length ? l.images : [];
  const line = { id: Number(id), qty: lot ? 1 : qty };

  // Everything about it, in one card.
  const details = [
    ["Pickup point", l.pickup?.label || l.location],
    ["Distance", l.pickup?.km != null ? `${kmText(l.pickup.km)} from you` : null],
    ["Available", l.quantity ? `${l.quantity} ${l.animal_kind === "livestock" ? "head" : unitLabel(l.price_unit) || ""}`.trim() : null],
    ["Animal", l.animal_kind === "livestock" ? l.animal_name : null],
    ["Type", l.animal_kind !== "livestock" ? l.animal_name : null],
    ["Purpose", l.animal_kind === "livestock" ? l.category_name : null],
    ["Breed", l.breed_name],
    ["Weight", l.weight_min ? `${Math.round(l.weight_min)}${l.weight_max ? `–${Math.round(l.weight_max)}` : ""} kg` : null],
    ["Age", l.age_months ? `${l.age_months} months` : null],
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
                  <Text style={st.verifiedText}>Verified</Text>
                </View>
              ) : null}
            </View>
          </View>
          {photos.length > 1 ? (
            <View style={st.dots}>{photos.map((_, i) => <View key={i} style={[st.pdot, i === photo && { backgroundColor: "#fff", width: 16 }]} />)}</View>
          ) : null}
        </View>

        <View style={{ paddingHorizontal: S.gutter, paddingTop: S.lg }}>
          <Text style={st.title} accessibilityRole="header">{l.title}</Text>
          <View style={st.priceRow}>
            <Text style={st.price}>{l.price ? kwacha(l.price) : "Price on request"}</Text>
            {l.price ? <Small>/ {lot ? "the whole lot" : unitLabel(l.price_unit)}</Small> : null}
            {l.price_negotiable ? <View style={st.tag}><Text style={st.tagText}>Negotiable</Text></View> : null}
          </View>

          {canQty ? (
            <View style={st.qtyRow}>
              <View>
                <Text style={st.label}>Quantity</Text>
                <Small style={{ fontSize: 12 }}>{max} available</Small>
              </View>
              <View style={st.stepper}>
                <Pressable onPress={() => setQty((q) => Math.max(1, q - 1))} accessibilityLabel="Fewer" style={st.stepBtn}><Minus size={15} color={C.ink} /></Pressable>
                <Text style={st.qty} accessibilityLabel={`${qty}`}>{qty}</Text>
                <Pressable onPress={() => setQty((q) => Math.min(max, q + 1))} accessibilityLabel="More" style={st.stepBtn}><Plus size={15} color={C.ink} /></Pressable>
              </View>
            </View>
          ) : null}
          {added ? <Small style={{ marginTop: S.sm, color: C.green, fontSize: 12.5 }}>Added to your cart.</Small> : null}

          {details.length || l.description ? (
            <View style={st.section}>
              <Text style={st.h}>Details</Text>
              <View style={st.card}>
                {details.map(([k, v], i) => (
                  <View key={k} style={[st.detail, i === details.length - 1 && !l.description && { borderBottomWidth: 0 }]}>
                    <Text style={st.dk}>{k}</Text>
                    <Text style={st.dv} numberOfLines={2}>{v}</Text>
                  </View>
                ))}
                {l.description ? <Text style={st.about}>{l.description}</Text> : null}
              </View>
            </View>
          ) : null}

          <View style={st.section}>
            <Text style={st.h}>Ratings & reviews</Text>
            <ReviewsBlock data={reviews} />
          </View>
        </View>

        {related.length ? (
          <View style={st.section}>
            <Text style={[st.h, { paddingHorizontal: S.gutter }]}>Related listings</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: S.gutter, gap: S.md, paddingTop: S.sm }}>
              {related.map((r) => <ListingCard key={r.id} item={r} width={148} compact />)}
            </ScrollView>
          </View>
        ) : null}
      </ScrollView>

      <View style={[st.bar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <IconButton label="Ask about this" onPress={() => router.push({ pathname: "/shop/inquire/[id]", params: { id: String(id), title: l.title } })}>
          <MessageSquare size={19} color={C.ink} />
        </IconButton>
        <IconButton label="Add to cart" onPress={() => { cart.add(line.id, line.qty); setAdded(true); }}>
          <ShoppingCart size={19} color={C.ink} />
        </IconButton>
        <Button title="Buy now" style={{ flex: 1 }} onPress={() => router.push({ pathname: "/shop/checkout", params: { only: JSON.stringify([line]) } })} />
      </View>
    </View>
  );
}

type Reviews = { count: number; average: number | null; reviews: { id: number; stars: number; comment: string | null; created_at: string; name: string }[] };

function Stars({ value, size = 13 }: { value: number; size?: number }) {
  return (
    <View style={{ flexDirection: "row", gap: 2 }} accessibilityLabel={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} size={size} color={C.star} fill={n <= Math.round(value) ? C.star : "transparent"} />
      ))}
    </View>
  );
}

// The seller's reviews from buyers (listings sell once, so reviews follow
// the seller from listing to listing).
function ReviewsBlock({ data }: { data: Reviews | null }) {
  if (!data) return <View style={[st.card, { paddingVertical: S.lg }]}><Small>Loading reviews…</Small></View>;
  if (!data.count) return (
    <View style={[st.card, { alignItems: "center", paddingVertical: S.md }]}>
      <EmptyArt kind="star" width={110} />
      <Text style={[st.dv, { textAlign: "center", marginTop: 4 }]}>No reviews yet</Text>
      <Small style={{ fontSize: 12.5, marginTop: 2, textAlign: "center" }}>Customers review the seller after they receive their order.</Small>
    </View>
  );
  return (
    <View style={st.card}>
      <View style={st.revHead}>
        <Text style={st.avg}>{data.average?.toFixed(1)}</Text>
        <View style={{ gap: 3 }}>
          <Stars value={data.average || 0} size={15} />
          <Small style={{ fontSize: 12 }}>{data.count} review{data.count === 1 ? "" : "s"} of this seller</Small>
        </View>
      </View>
      {data.reviews.map((r, i) => (
        <View key={r.id} style={[st.rev, i === data.reviews.length - 1 && { borderBottomWidth: 0 }]}>
          <View style={st.revTop}>
            <Text style={st.dv}>{r.name}</Text>
            <Small style={{ fontSize: 11.5 }}>{shortDate(r.created_at)}</Small>
          </View>
          <Stars value={r.stars} size={12} />
          {r.comment ? <Text style={st.revText}>{r.comment}</Text> : null}
        </View>
      ))}
    </View>
  );
}

const st = StyleSheet.create({
  overlay: { position: "absolute", left: S.gutter, right: S.gutter, flexDirection: "row", justifyContent: "space-between" },
  round: { width: 42, height: 42, borderRadius: 21, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  dots: { position: "absolute", bottom: 12, alignSelf: "center", flexDirection: "row", gap: 5 },
  pdot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.55)" },
  topRight: { flexDirection: "row", alignItems: "center", gap: S.sm },
  verified: { flexDirection: "row", gap: 5, alignItems: "center", backgroundColor: "#fff", borderRadius: R.pill, paddingHorizontal: 12, height: 34 },
  verifiedText: { fontFamily: F.bold, fontSize: 12.5, color: C.green },
  title: { fontFamily: F.heavy, fontSize: 22, lineHeight: 27, color: C.ink },
  priceRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6, marginTop: 6 },
  price: { fontFamily: F.heavy, fontSize: 20, color: C.green },
  tag: { backgroundColor: C.greenSoft, borderRadius: R.pill, paddingHorizontal: 9, paddingVertical: 2, marginLeft: 4 },
  tagText: { fontFamily: F.semibold, fontSize: 11.5, color: C.green },
  label: { fontFamily: F.semibold, fontSize: 14, color: C.ink },
  qtyRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: S.lg, backgroundColor: "#fff", borderRadius: R.lg, borderWidth: 1, borderColor: C.line, paddingVertical: 10, paddingHorizontal: S.md },
  section: { marginTop: S.xl },
  h: { fontFamily: F.bold, fontSize: 16, color: C.ink },
  card: { backgroundColor: "#fff", borderRadius: R.lg, borderWidth: 1, borderColor: C.line, paddingHorizontal: S.lg, marginTop: S.sm },
  detail: { flexDirection: "row", justifyContent: "space-between", gap: S.lg, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
  dk: { fontFamily: F.regular, fontSize: 13, color: C.muted },
  dv: { fontFamily: F.semibold, fontSize: 13.5, color: C.ink, flexShrink: 1, textAlign: "right" },
  about: { fontFamily: F.regular, fontSize: 13.5, lineHeight: 20, color: C.text, paddingVertical: S.md },
  revHead: { flexDirection: "row", alignItems: "center", gap: S.md, paddingVertical: S.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
  avg: { fontFamily: F.heavy, fontSize: 30, color: C.ink },
  rev: { paddingVertical: S.md, gap: 4, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
  revTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  revText: { fontFamily: F.regular, fontSize: 13, lineHeight: 19, color: C.text, marginTop: 2 },
  stepper: { flexDirection: "row", alignItems: "center", backgroundColor: C.fill, borderRadius: R.pill },
  stepBtn: { width: 38, height: 38, alignItems: "center", justifyContent: "center" },
  qty: { minWidth: 30, textAlign: "center", fontFamily: F.bold, fontSize: 15, color: C.ink },
  bar: { position: "absolute", left: 0, right: 0, bottom: 0, flexDirection: "row", gap: 10, alignItems: "center", paddingHorizontal: S.gutter, paddingTop: 12, backgroundColor: C.page, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border },
});
