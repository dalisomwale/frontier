// 03 Listing: photos, the key facts, price; ask about it, add to cart, or
// buy now (straight to checkout with just this listing).
import { useEffect, useState } from "react";
import { Dimensions, FlatList, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { BadgeCheck, ChevronLeft, Heart, MessageSquare, Minus, Plus, ShoppingBag } from "lucide-react-native";
import { api, ApiError, fileUrl } from "@/lib/api";
import { useCart } from "@/lib/cart";
import { kwacha, unitLabel } from "@/lib/format";
import { useSaved } from "@/lib/saved";
import { Button, ErrorNote, H1, IconButton, Loading, Small, Txt } from "@/ui/kit";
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
  const width = Dimensions.get("window").width;

  useEffect(() => {
    api(null, `/api/livestock/${id}`).then(({ data }) => setL(data)).catch((e: ApiError) => setError(e.status === 404 ? "This listing is no longer available." : e.message));
  }, [id]);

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
    l.age_months ? `${l.age_months} months` : null,
    l.quantity ? `${l.quantity} ${l.animal_kind === "livestock" ? "head" : unitLabel(l.price_unit) || "available"}` : null,
    l.location,
  ].filter(Boolean).join(" · ");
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
        <View style={{ width, height: width * 0.82, backgroundColor: C.fill }}>
          {photos.length ? (
            <FlatList
              data={photos}
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              keyExtractor={(p, i) => `${p.image_path}${i}`}
              onMomentumScrollEnd={(e) => setPhoto(Math.round(e.nativeEvent.contentOffset.x / width))}
              renderItem={({ item }) => (
                <Image source={{ uri: fileUrl(item.image_path) }} placeholder={{ uri: fileUrl(item.thumb_path) }} style={{ width, height: width * 0.82 }} contentFit="cover" transition={150} accessibilityLabel={l.title} />
              )}
            />
          ) : null}
          <View style={[st.overlay, { top: insets.top + 8 }]}>
            <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/shop"))} style={st.round} accessibilityRole="button" accessibilityLabel="Back">
              <ChevronLeft size={22} color={C.ink} />
            </Pressable>
            <Pressable onPress={() => saved.toggle(Number(id))} style={st.round} accessibilityRole="button" accessibilityLabel={saved.has(Number(id)) ? "Remove from saved" : "Save"}>
              <Heart size={19} color={saved.has(Number(id)) ? C.orange : C.ink} fill={saved.has(Number(id)) ? C.orange : "transparent"} />
            </Pressable>
          </View>
          {photos.length > 1 ? (
            <View style={st.dots}>{photos.map((_, i) => <View key={i} style={[st.pdot, i === photo && { backgroundColor: "#fff", width: 16 }]} />)}</View>
          ) : null}
        </View>

        <View style={{ paddingHorizontal: S.gutter, paddingTop: S.xl }}>
          <H1>{l.title}</H1>
          {facts ? <Small style={{ marginTop: 6 }}>{facts}</Small> : null}
          <View style={{ flexDirection: "row", alignItems: "baseline", gap: 6, marginTop: S.md }}>
            <Text style={st.price}>{l.price ? kwacha(l.price) : "Price on request"}</Text>
            {l.price ? <Small>/ {lot ? "the whole lot" : unitLabel(l.price_unit)}</Small> : null}
            {l.price_negotiable ? <Small>· negotiable</Small> : null}
          </View>
          {l.verification === "verified" ? (
            <View style={st.verified}><BadgeCheck size={15} color={C.green} /><Text style={st.verifiedText}>Checked by Frontier</Text></View>
          ) : null}

          {canQty ? (
            <View style={st.qtyRow}>
              <Txt style={{ fontFamily: F.semibold }}>How many</Txt>
              <View style={st.stepper}>
                <Pressable onPress={() => setQty((q) => Math.max(1, q - 1))} accessibilityLabel="Fewer" style={st.stepBtn}><Minus size={16} color={C.ink} /></Pressable>
                <Text style={st.qty} accessibilityLabel={`${qty}`}>{qty}</Text>
                <Pressable onPress={() => setQty((q) => Math.min(max, q + 1))} accessibilityLabel="More" style={st.stepBtn}><Plus size={16} color={C.ink} /></Pressable>
              </View>
            </View>
          ) : null}

          {details.length ? (
            <View style={{ marginTop: S.xl }}>
              {details.map(([k, v]) => (
                <View key={k} style={st.detail}><Small>{k}</Small><Txt style={{ fontFamily: F.semibold }}>{v}</Txt></View>
              ))}
            </View>
          ) : null}
          {l.description ? <Txt style={{ marginTop: S.xl }}>{l.description}</Txt> : null}
          {added ? <Small style={{ marginTop: S.lg, color: C.green }}>Added to your cart.</Small> : null}
        </View>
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
  round: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  dots: { position: "absolute", bottom: 12, alignSelf: "center", flexDirection: "row", gap: 5 },
  pdot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.55)" },
  price: { fontFamily: F.heavy, fontSize: 24, color: C.green },
  verified: { flexDirection: "row", gap: 6, alignItems: "center", marginTop: S.md, alignSelf: "flex-start", backgroundColor: C.greenSoft, borderRadius: R.pill, paddingHorizontal: 10, paddingVertical: 5 },
  verifiedText: { fontFamily: F.bold, fontSize: 12.5, color: C.green },
  qtyRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: S.xl },
  stepper: { flexDirection: "row", alignItems: "center", backgroundColor: C.fill, borderRadius: R.pill },
  stepBtn: { width: 42, height: 42, alignItems: "center", justifyContent: "center" },
  qty: { minWidth: 32, textAlign: "center", fontFamily: F.bold, fontSize: 16, color: C.ink },
  detail: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  bar: { position: "absolute", left: 0, right: 0, bottom: 0, flexDirection: "row", gap: 10, alignItems: "center", paddingHorizontal: S.gutter, paddingTop: 12, backgroundColor: C.page, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
});
