// One of the seller's listings on its own page (as on the website): the path
// My Listings / its name, its status with View, Edit and Delete as icons,
// the photos, then the details and description.
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { Image } from "expo-image";
import { Eye, Pencil, Trash2 } from "lucide-react-native";
import { api, fileUrl } from "@/lib/api";
import { kwacha, shortDate, unitLabel } from "@/lib/format";
import { loadSellerPoints, pointLabel, SellerPoint } from "@/lib/pickups";
import { Confirm, ErrorNote, Loading, Note } from "@/ui/kit";
import { F } from "@/ui/theme";
import { Fact, Kicker, Pill, SellerPage, W, WCard } from "@/features/seller/kit";
import { listingState, pillTone } from "../(tabs)/listings";

const HELP: Record<string, string> = {
  "In review": "Being checked by our team.",
  "Changes needed": "Please edit and save it to send it again.",
  Live: "On the website.",
  "Sold out": "On the website, with none left.",
  Hidden: "Not on the website.",
};
const PER: Record<string, string> = { head: "per head", lot: "for the whole lot", item: "per item", bale: "per bale", tonne: "per tonne", load: "per load", bag: "per bag", kg: "per kg" };

export default function SellerListing() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { width } = useWindowDimensions();
  const [l, setL] = useState<any>(null);
  const [points, setPoints] = useState<SellerPoint[]>([]);
  const [photo, setPhoto] = useState(0);
  const [error, setError] = useState("");
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);

  useFocusEffect(useCallback(() => {
    api("seller", `/api/seller/listings/${id}`).then(({ data }) => setL(data)).catch((e) => setError(e.message));
    loadSellerPoints().then(setPoints).catch(() => null);
  }, [id]));

  async function remove() {
    setBusy(true);
    try {
      await api("seller", `/api/seller/listings/${id}`, { method: "DELETE" });
      setAsking(false);
      router.back();
    } catch (e: any) {
      setError(e.message);
      setAsking(false);
    } finally {
      setBusy(false);
    }
  }

  const crumbs = [{ label: "My Listings", onPress: () => (router.canGoBack() ? router.back() : router.replace("/seller/listings")) }, { label: l?.title || "Listing" }];
  if (!l) return <SellerPage title="My Listings" crumbs={crumbs}>{error ? <ErrorNote message={error} /> : <Loading />}</SellerPage>;

  const [label, tone] = listingState(l);
  const live = label === "Live" || label === "Sold out";
  const approved = l.review_status === "approved";
  const photos: any[] = l.images || [];
  const main = photos[photo] || photos[0];
  const point = points.find((p) => (l.pickup_id ? p.id === l.pickup_id : p.main));
  const livestock = l.animal_kind === "livestock" || !l.animal_kind;
  const qty = l.quantity ? `${l.quantity} ${livestock ? "head" : unitLabel(l.price_unit) || "available"}` : null;
  const weight = l.weight_min ? `${Math.round(l.weight_min)}${l.weight_max ? ` – ${Math.round(l.weight_max)}` : "+"} kg` : null;
  const facts: [string, string | null][] = [
    ["Price", Number(l.price) > 0 ? `${kwacha(l.price)} ${PER[l.price_unit] || ""}`.trim() : "Price on request"],
    ["Quantity", qty],
    ["Category", l.animal_name],
    [livestock ? "Production Purpose" : "Kind", l.category_name],
    ["Breed", l.breed_name],
    ["Type", l.livestock_type],
    ["Age", l.age_months ? `${l.age_months} months` : null],
    [livestock ? "Weight per animal" : "Weight", weight],
    ["Condition", l.item_condition ? (l.item_condition === "new" ? "New" : "Used") : null],
    ["Pickup point", point && (point.set || !point.main) ? pointLabel(point) : l.location],
    ["Inquiries", l.inquiry_count != null ? String(l.inquiry_count) : null],
    ["Added", shortDate(l.created_at)],
  ];
  const shownFacts = facts.filter(([, v]) => v);

  return (
    <SellerPage title={l.title} crumbs={crumbs}>
      <View style={st.head}>
        <View style={{ flex: 1, gap: 6 }}>
          <Pill label={label} tone={pillTone(tone)} />
          <Text style={st.help}>{HELP[label]}</Text>
        </View>
        <View style={st.actions}>
          {live ? (
            <Pressable onPress={() => router.push(`/shop/listing/${l.id}`)} style={st.icon} accessibilityRole="button" accessibilityLabel="View on the marketplace" hitSlop={4}>
              <Eye size={20} color="#4B5563" />
            </Pressable>
          ) : null}
          {approved || label === "Changes needed" || label === "In review" ? (
            <Pressable onPress={() => router.push(`/seller/listing/${l.id}`)} style={st.icon} accessibilityRole="button" accessibilityLabel="Edit" hitSlop={4}>
              <Pencil size={19} color={W.green} />
            </Pressable>
          ) : null}
          <Pressable onPress={() => setAsking(true)} style={st.icon} accessibilityRole="button" accessibilityLabel="Delete" hitSlop={4}>
            <Trash2 size={19} color={W.red} />
          </Pressable>
        </View>
      </View>
      {error ? <ErrorNote message={error} /> : null}
      {label === "Changes needed" && l.review_note ? <Note tone="warn">{l.review_note}</Note> : null}

      <WCard style={{ padding: 10, marginTop: 4 }}>
        <View style={[st.main, { height: Math.round((width - 52) * 0.75) }]}>
          {main ? <Image source={{ uri: fileUrl(main.image_path || main.thumb_path) }} placeholder={{ uri: fileUrl(main.thumb_path) }} style={StyleSheet.absoluteFill} contentFit="cover" transition={120} accessibilityLabel={l.title} /> : null}
        </View>
        {photos.length > 1 ? (
          <View style={st.thumbs}>
            {photos.map((p, i) => (
              <Pressable key={p.id ?? i} onPress={() => setPhoto(i)} style={[st.thumb, i === photo && st.thumbOn]} accessibilityRole="button" accessibilityLabel={`Photo ${i + 1}`}>
                <Image source={{ uri: fileUrl(p.thumb_path || p.image_path) }} style={StyleSheet.absoluteFill} contentFit="cover" />
              </Pressable>
            ))}
          </View>
        ) : null}
      </WCard>

      <WCard style={{ marginTop: 14 }}>
        <Kicker>Details</Kicker>
        {shownFacts.map(([k, v], i) => <Fact key={k} label={k} value={v} last={i === shownFacts.length - 1} />)}
        {l.description ? (
          <View style={{ borderTopWidth: 1, borderTopColor: W.line, marginTop: 4, paddingTop: 14 }}>
            <Kicker>Description</Kicker>
            <Text style={st.desc}>{l.description}</Text>
          </View>
        ) : null}
      </WCard>

      <Confirm open={asking} title={`Delete ${l.title}?`} text="It will be removed from the marketplace." yes="Delete" danger busy={busy} onYes={remove} onNo={() => setAsking(false)} />
    </SellerPage>
  );
}

const st = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "flex-start", gap: 10, marginBottom: 12 },
  help: { fontFamily: F.regular, fontSize: 14, color: W.muted },
  actions: { flexDirection: "row", gap: 2 },
  icon: { width: 38, height: 38, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  main: { borderRadius: 12, overflow: "hidden", backgroundColor: "#ECF3EA" },
  thumbs: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  thumb: { width: 56, height: 56, borderRadius: 10, overflow: "hidden", borderWidth: 2, borderColor: "transparent", backgroundColor: "#ECF3EA" },
  thumbOn: { borderColor: W.green },
  desc: { fontFamily: F.regular, fontSize: 14.5, color: W.ink, lineHeight: 21 },
});
