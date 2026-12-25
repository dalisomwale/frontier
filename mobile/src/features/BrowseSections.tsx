// Home's two browse sections. Category: tall tinted cards with a live count
// and a big illustration peeking off the corner; the chosen one turns into
// the green brand gradient. Suppliers: white brand cards that snap as you
// swipe, each with its logo, a Verified mark, how many products it has and
// an arrow into its page.
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { router } from "expo-router";
import { Image } from "expo-image";
import { ArrowUpRight, Check, ShieldCheck } from "lucide-react-native";
import { fileUrl } from "@/lib/api";
import type { Supplier } from "@/lib/suppliers";
import { KindArt } from "@/ui/Illustrations";
import { Grad } from "@/ui/kit";
import { C, F, S } from "@/ui/theme";

type KindKey = "livestock" | "feed" | "supplies" | "pets";

// Each kind's own soft colour, and the deeper one its illustration sits on.
const TINT: Record<KindKey, { bg: string; blob: string }> = {
  livestock: { bg: "#EEF6E6", blob: "#D9EDC4" },
  feed: { bg: "#FDF6E3", blob: "#F7E6B5" },
  supplies: { bg: "#EAF4F0", blob: "#CBE6DA" },
  pets: { bg: "#FBEFF3", blob: "#F4D3DE" },
};

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// "SHOP BY" above "Category": a small lime label over a heavy title.
export function SectionHead({ eyebrow, title, meta }: { eyebrow: string; title: string; meta?: string }) {
  return (
    <View style={st.head}>
      <View style={{ flexShrink: 1 }}>
        <Text style={st.eyebrow}>{eyebrow}</Text>
        <Text style={st.title} accessibilityRole="header">{title}</Text>
      </View>
      {meta ? <Text style={st.meta}>{meta}</Text> : null}
    </View>
  );
}

export function CategoryCards({ kinds, value, counts, onChange }: {
  kinds: [KindKey, string][]; value: KindKey; counts: Record<string, number>; onChange: (k: KindKey) => void;
}) {
  const { width } = useWindowDimensions();
  const gap = 12;
  const inner = Math.min(width, 640) - S.gutter * 2;
  // Up to three fill the row; four scroll, with the next one peeking in.
  const fits = kinds.length <= 3;
  const cardW = fits ? (inner - gap * (kinds.length - 1)) / kinds.length : Math.round(inner / 2.6);
  const cards = kinds.map(([k, label]) => {
    const on = k === value;
    const n = counts[k] || 0;
    const body = (
      <>
        <View style={{ flexShrink: 1 }}>
          <Text style={[st.catName, on && { color: "#fff" }]} numberOfLines={1}>{label}</Text>
          <Text style={[st.catCount, on && { color: "rgba(255,255,255,0.82)" }]} numberOfLines={1}>{`${n} listed`}</Text>
        </View>
        <View style={[st.catBlob, { backgroundColor: on ? "#fff" : TINT[k].blob }]} />
        <View style={st.catArt} pointerEvents="none"><KindArt kind={k} size={70} /></View>
        {on ? <Grad name="gold" style={st.catTick}><Check size={13} color={C.ink} strokeWidth={3} /></Grad> : null}
      </>
    );
    return (
      <Pressable key={k} onPress={() => onChange(k)} style={({ pressed }) => [{ width: cardW }, pressed && { transform: [{ scale: 0.97 }] }]}
        role="tab" aria-selected={on} accessibilityLabel={`${label}, ${n} listed`}>
        {on
          ? <Grad name="button" diagonal style={st.cat}>{body}</Grad>
          : <View style={[st.cat, { backgroundColor: TINT[k].bg }]}>{body}</View>}
      </Pressable>
    );
  });
  if (fits) return <View style={[st.row, { gap }]} role="tablist">{cards}</View>;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={cardW + gap} decelerationRate="fast"
      contentContainerStyle={{ gap, paddingRight: S.gutter * 2 }} style={st.bleed} role="tablist">
      {cards}
    </ScrollView>
  );
}

export function SupplierCards({ suppliers }: { suppliers: Supplier[] }) {
  const cardW = 168;
  const gap = 14;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={cardW + gap} decelerationRate="fast"
      contentContainerStyle={{ gap, paddingRight: S.gutter * 2, paddingVertical: 6 }} style={st.bleed}>
      {suppliers.map((x) => {
        const n = Number(x.product_count) || 0;
        return (
          <Pressable key={x.slug} onPress={() => router.push(`/shop/supplier/${x.slug}`)}
            style={({ pressed }) => [st.sup, { width: cardW }, pressed && { transform: [{ scale: 0.97 }], opacity: 0.95 }]}
            accessibilityRole="button" accessibilityLabel={`${x.name}: see their products`}>
            <View style={st.supPlate}>
              <Image source={{ uri: fileUrl(x.logo) }} style={st.supLogo} contentFit="contain" transition={150} accessibilityLabel="" />
            </View>
            <Text style={st.supName} numberOfLines={2}>{x.name}</Text>
            <View style={st.supFoot}>
              <View style={{ flexShrink: 1 }}>
                <View style={st.verified}>
                  <ShieldCheck size={13} color={C.lime} strokeWidth={2.4} />
                  <Text style={st.verifiedText}>Verified</Text>
                </View>
                <Text style={st.supCount} numberOfLines={1}>{n ? plural(n, "product") : "Coming soon"}</Text>
              </View>
              <Grad name="gold" style={st.supGo}><ArrowUpRight size={16} color={C.ink} strokeWidth={2.4} /></Grad>
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const st = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 12, marginBottom: S.md },
  eyebrow: { fontFamily: F.bold, fontSize: 10.5, letterSpacing: 2.2, color: C.lime, textTransform: "uppercase" },
  title: { fontFamily: F.heavy, fontSize: 22, lineHeight: 26, color: C.ink, marginTop: 2 },
  meta: { fontFamily: F.semibold, fontSize: 12, color: C.muted, marginBottom: 3 },
  row: { flexDirection: "row" },
  bleed: { marginHorizontal: -S.gutter, paddingLeft: S.gutter },

  cat: { height: 148, borderRadius: 24, padding: 14, overflow: "hidden" },
  catName: { fontFamily: F.heavy, fontSize: 16.5, lineHeight: 20, color: C.ink },
  catCount: { fontFamily: F.semibold, fontSize: 12, color: C.muted, marginTop: 2 },
  catBlob: { position: "absolute", right: -26, bottom: -30, width: 104, height: 104, borderRadius: 52 },
  catArt: { position: "absolute", right: 4, bottom: 2 },
  catTick: { position: "absolute", bottom: 14, left: 14, width: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center" },

  sup: { backgroundColor: C.card, borderRadius: 22, padding: 10, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border,
    shadowColor: "#0F1A12", shadowOpacity: 0.07, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  supPlate: { height: 92, borderRadius: 16, backgroundColor: "#F5F7F2", alignItems: "center", justifyContent: "center", padding: 12 },
  supLogo: { width: "100%", height: "100%" },
  supName: { fontFamily: F.bold, fontSize: 13.5, lineHeight: 17, color: C.ink, marginTop: 10, minHeight: 34, paddingHorizontal: 4 },
  supFoot: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", marginTop: 8, paddingHorizontal: 4, paddingBottom: 2 },
  verified: { flexDirection: "row", alignItems: "center", gap: 4 },
  verifiedText: { fontFamily: F.bold, fontSize: 11.5, color: C.lime },
  supCount: { fontFamily: F.medium, fontSize: 11.5, color: C.muted, marginTop: 2 },
  supGo: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
});
