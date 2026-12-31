// A listing in a grid or a row (Home, related listings): photo, title,
// price and its pickup point (how far, once Near me is on).
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Image } from "expo-image";
import { MapPin, ShoppingCart } from "lucide-react-native";
import { fileUrl } from "@/lib/api";
import { useCart } from "@/lib/cart";
import { kwacha, unitLabel } from "@/lib/format";
import { ListingPickup, pickupText } from "@/lib/pickups";
import { C, F } from "./theme";

export type ListingItem = {
  id: number; title: string; price: number | null; price_unit: string; thumb_path: string | null; image_path: string | null;
  location: string | null; verification?: string | null; pickup?: ListingPickup | null;
};

export function ListingCard({ item, width, compact }: { item: ListingItem; width?: number; compact?: boolean }) {
  const where = pickupText(item);
  return (
    <Pressable
      style={width ? { width } : { flex: 1, maxWidth: "50%" }}
      onPress={() => router.push(`/shop/listing/${item.id}`)}
      accessibilityRole="button"
      accessibilityLabel={`${item.title}, ${item.price ? kwacha(item.price) : "price on request"}${where ? `, collect from ${where}` : ""}`}
    >
      <View style={[st.img, compact && { aspectRatio: 0.94 }]}>
        {item.thumb_path || item.image_path ? (
          <Image source={{ uri: fileUrl(item.image_path || item.thumb_path) }} placeholder={{ uri: fileUrl(item.thumb_path) }} style={{ flex: 1 }} contentFit="cover" transition={150} />
        ) : null}
      </View>
      <Text style={[st.title, compact && { fontSize: 13.5 }]} numberOfLines={1}>{item.title}</Text>
      <Text style={[st.price, compact && { fontSize: 13 }]} numberOfLines={1}>
        {item.price ? kwacha(item.price) : "Price on request"}
        {item.price && item.price_unit && item.price_unit !== "head" ? <Text style={st.unit}> / {unitLabel(item.price_unit)}</Text> : null}
      </Text>
      {where ? (
        <View style={st.where}>
          <MapPin size={12} color={C.faint} />
          <Text style={st.whereText} numberOfLines={1}>{where}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

// The cart: a plain trolley icon with the count on it.
export function CartButton({ light }: { light?: boolean }) {
  const { count } = useCart();
  return (
    <Pressable
      onPress={() => router.push("/shop/cart")}
      accessibilityRole="button"
      accessibilityLabel={`Cart, ${count} item${count === 1 ? "" : "s"}`}
      hitSlop={8}
      style={({ pressed }) => [st.cart, pressed && { opacity: 0.6 }]}
    >
      <ShoppingCart size={25} color={light ? "#fff" : C.ink} strokeWidth={2} />
      {count ? (
        <View style={st.count}><Text style={st.countText}>{count > 99 ? "99+" : count}</Text></View>
      ) : null}
    </Pressable>
  );
}

const st = StyleSheet.create({
  img: { aspectRatio: 0.865, borderRadius: 20, overflow: "hidden", backgroundColor: C.fill },
  title: { fontFamily: F.medium, fontSize: 14.5, color: C.ink, marginTop: 9 },
  price: { fontFamily: F.bold, fontSize: 14, color: C.green, marginTop: 2 },
  unit: { fontFamily: F.regular, color: C.muted, fontSize: 12 },
  where: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 3 },
  whereText: { flex: 1, fontFamily: F.regular, fontSize: 12, color: C.muted },
  cart: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  count: { position: "absolute", top: 2, right: 0, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, backgroundColor: C.dot, alignItems: "center", justifyContent: "center" },
  countText: { fontFamily: F.bold, fontSize: 10.5, color: "#fff" },
});
