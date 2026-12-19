// A listing in a grid or a row (Home, related listings): photo with a
// Verified tick in its top-right corner, title, price and where it is.
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Image } from "expo-image";
import { BadgeCheck, MapPin, ShoppingCart } from "lucide-react-native";
import { fileUrl } from "@/lib/api";
import { useCart } from "@/lib/cart";
import { kwacha, unitLabel } from "@/lib/format";
import { C, F } from "./theme";

export type ListingItem = {
  id: number; title: string; price: number | null; price_unit: string; thumb_path: string | null; image_path: string | null;
  location: string | null; verification?: string | null;
};

export function ListingCard({ item, width, compact }: { item: ListingItem; width?: number; compact?: boolean }) {
  const verified = item.verification === "verified";
  return (
    <Pressable
      style={width ? { width } : { flex: 1, maxWidth: "50%" }}
      onPress={() => router.push(`/shop/listing/${item.id}`)}
      accessibilityRole="button"
      accessibilityLabel={`${item.title}, ${item.price ? kwacha(item.price) : "price on request"}${item.location ? `, ${item.location}` : ""}${verified ? ", verified" : ""}`}
    >
      <View style={[st.img, compact && { aspectRatio: 0.94 }]}>
        {item.thumb_path || item.image_path ? (
          <Image source={{ uri: fileUrl(item.image_path || item.thumb_path) }} placeholder={{ uri: fileUrl(item.thumb_path) }} style={{ flex: 1 }} contentFit="cover" transition={150} />
        ) : null}
        {verified ? (
          <View style={st.tick} accessibilityLabel="Verified by Frontier">
            <BadgeCheck size={17} color="#fff" fill={C.green} strokeWidth={2.2} />
          </View>
        ) : null}
      </View>
      <Text style={[st.title, compact && { fontSize: 13.5 }]} numberOfLines={1}>{item.title}</Text>
      <Text style={[st.price, compact && { fontSize: 13 }]} numberOfLines={1}>
        {item.price ? kwacha(item.price) : "Price on request"}
        {item.price && item.price_unit && item.price_unit !== "head" ? <Text style={st.unit}> / {unitLabel(item.price_unit)}</Text> : null}
      </Text>
      {item.location ? (
        <View style={st.where}>
          <MapPin size={12} color={C.faint} />
          <Text style={st.whereText} numberOfLines={1}>{item.location}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

// The cart, unmistakable: a trolley in a solid circle with the count on it.
export function CartButton({ light }: { light?: boolean }) {
  const { count } = useCart();
  return (
    <Pressable
      onPress={() => router.push("/shop/cart")}
      accessibilityRole="button"
      accessibilityLabel={`Cart, ${count} item${count === 1 ? "" : "s"}`}
      hitSlop={8}
      style={({ pressed }) => [st.cart, light && { backgroundColor: "#fff" }, pressed && { opacity: 0.85 }]}
    >
      <ShoppingCart size={21} color={light ? C.green : "#fff"} strokeWidth={2.2} />
      {count ? (
        <View style={st.count}><Text style={st.countText}>{count > 99 ? "99+" : count}</Text></View>
      ) : null}
    </Pressable>
  );
}

const st = StyleSheet.create({
  img: { aspectRatio: 0.865, borderRadius: 20, overflow: "hidden", backgroundColor: C.fill },
  tick: { position: "absolute", top: 8, right: 8, width: 30, height: 30, borderRadius: 15, backgroundColor: "#fff", alignItems: "center", justifyContent: "center", shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 2 },
  title: { fontFamily: F.medium, fontSize: 14.5, color: C.ink, marginTop: 9 },
  price: { fontFamily: F.bold, fontSize: 14, color: C.green, marginTop: 2 },
  unit: { fontFamily: F.regular, color: C.muted, fontSize: 12 },
  where: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 3 },
  whereText: { flex: 1, fontFamily: F.regular, fontSize: 12, color: C.muted },
  cart: { width: 46, height: 46, borderRadius: 23, backgroundColor: C.green, alignItems: "center", justifyContent: "center" },
  count: { position: "absolute", top: -4, right: -4, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, backgroundColor: C.dot, borderWidth: 2, borderColor: C.page, alignItems: "center", justifyContent: "center" },
  countText: { fontFamily: F.bold, fontSize: 10.5, color: "#fff" },
});
