// Seller 02 My listings: each with its state (Live, In review, Rejected,
// Hidden, Sold out); the green (+) adds one.
import { useCallback, useState } from "react";
import { Pressable, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { CirclePlus } from "lucide-react-native";
import { api, fileUrl } from "@/lib/api";
import { kwacha, unitLabel } from "@/lib/format";
import { Badge, Empty, ErrorNote, Grad, H1, Loading, Row, Screen } from "@/ui/kit";
import { S, Tone } from "@/ui/theme";

export function listingState(l: any): [string, Tone] {
  if (l.review_status === "pending") return ["In review", "warn"];
  if (l.review_status === "rejected") return ["Rejected", "bad"];
  if (l.review_status === "changes_requested") return ["Changes needed", "bad"];
  if (l.status === "published") return Number(l.quantity) > 0 ? ["Live", "good"] : ["Sold out", "warn"];
  return ["Hidden", "off"];
}

export default function SellerListings() {
  const [items, setItems] = useState<any[] | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setError("");
    try { setItems((await api<any[]>("seller", "/api/seller/listings")).data); } catch (e: any) { setError(e.message); }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  return (
    <Screen tabs onRefresh={load}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: S.xl, marginBottom: S.md }}>
        <H1>Listings</H1>
        <Pressable onPress={() => router.push("/seller/listing/new")} accessibilityRole="button" accessibilityLabel="New listing">
          <Grad name="button" diagonal style={{ width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center" }}>
            <CirclePlus size={22} color="#fff" />
          </Grad>
        </Pressable>
      </View>
      {error ? <ErrorNote message={error} onRetry={load} /> : null}
      {!items ? <Loading /> : !items.length ? <Empty art="box" title="No listings yet" text="Add your first animals or supplies with the (+) button." /> : items.map((l, i) => {
        const [label, tone] = listingState(l);
        return (
          <Row key={l.id} image={fileUrl(l.thumb_path) || ""} title={l.title}
            subtitle={`${l.price ? kwacha(l.price) : "Price on request"}${l.price_unit && l.price_unit !== "head" ? ` / ${unitLabel(l.price_unit)}` : ""} · ${l.quantity} ${l.animal_kind === "livestock" ? "head" : "available"}`}
            right={<Badge label={label} tone={tone} />} last={i === items.length - 1} onPress={() => router.push(`/seller/listing/${l.id}`)} />
        );
      })}
    </Screen>
  );
}
