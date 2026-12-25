// Home's banner and its two browse sections. Banner: a deep green card with
// the headline ("farm needs" in gold), how many listings are live, and the
// livestock and feed drawings on discs at the side. Category: tall tinted cards with a live count
// and a big illustration peeking off the corner; the chosen one turns into
// the green brand gradient. Suppliers: white cards, two in a row, each the
// supplier's logo and name, opening its page.
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { router } from "expo-router";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Check } from "lucide-react-native";
import { fileUrl } from "@/lib/api";
import type { Supplier } from "@/lib/suppliers";
import { KindArt } from "@/ui/Illustrations";
import { Grad, GradientText } from "@/ui/kit";
import { C, F, G, S } from "@/ui/theme";

type KindKey = "livestock" | "feed" | "supplies" | "pets";

// Each kind's own soft colour, and the deeper one its illustration sits on.
const TINT: Record<KindKey, { bg: string; blob: string }> = {
  livestock: { bg: "#EEF6E6", blob: "#D9EDC4" },
  feed: { bg: "#FDF6E3", blob: "#F7E6B5" },
  supplies: { bg: "#EAF4F0", blob: "#CBE6DA" },
  pets: { bg: "#FBEFF3", blob: "#F4D3DE" },
};

export function HomeBanner({ live }: { live: number }) {
  return (
    <LinearGradient colors={["#0E3B20", "#166534", "#3F7A12"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={st.banner}>
      <View style={[st.bannerGlow, { width: 190, height: 190, borderRadius: 95, right: -60, top: -70, backgroundColor: "rgba(190,242,100,0.14)" }]} />
      <View style={[st.bannerGlow, { width: 130, height: 130, borderRadius: 65, right: 40, bottom: -80, backgroundColor: "rgba(253,224,71,0.12)" }]} />
      <View style={st.bannerText}>
        {live > 0 ? (
          <View style={st.livePill}>
            <View style={st.liveDot} />
            <Text style={st.liveText}>{`${live} listing${live === 1 ? "" : "s"} live`}</Text>
          </View>
        ) : null}
        <Text style={st.bannerTitle} accessibilityRole="header">Find what your</Text>
        <GradientText colors={G.gold} style={st.bannerTitle}>farm needs</GradientText>
        <Text style={st.bannerSub}>Livestock, feed and supplies from farmers across Zambia.</Text>
      </View>
      <View style={st.bannerArt} pointerEvents="none">
        <View style={st.discBig}><KindArt kind="livestock" size={66} /></View>
        <Grad name="gold" diagonal style={st.discSmall}><KindArt kind="feed" size={38} /></Grad>
      </View>
    </LinearGradient>
  );
}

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

// Two in a row: each card is the supplier's logo on a soft panel and its name.
export function SupplierCards({ suppliers }: { suppliers: Supplier[] }) {
  return (
    <View style={st.supGrid}>
      {suppliers.map((x) => (
        <Pressable key={x.slug} onPress={() => router.push(`/shop/supplier/${x.slug}`)}
          style={({ pressed }) => [st.sup, pressed && { transform: [{ scale: 0.97 }], opacity: 0.95 }]}
          accessibilityRole="button" accessibilityLabel={`${x.name}: see their products`}>
          <View style={st.supPlate}>
            <Image source={{ uri: fileUrl(x.logo) }} style={st.supLogo} contentFit="contain" transition={150} accessibilityLabel="" />
          </View>
          <Text style={st.supName} numberOfLines={2}>{x.name}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const st = StyleSheet.create({
  banner: { borderRadius: 26, padding: 18, paddingRight: 0, minHeight: 168, overflow: "hidden", flexDirection: "row", alignItems: "center" },
  bannerGlow: { position: "absolute" },
  bannerText: { flex: 1, paddingRight: 8 },
  livePill: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", backgroundColor: "rgba(255,255,255,0.12)", borderRadius: 999, paddingHorizontal: 10, height: 24, marginBottom: 10 },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: "#BEF264" },
  liveText: { fontFamily: F.semibold, fontSize: 11.5, color: "#fff" },
  bannerTitle: { fontFamily: F.heavy, fontSize: 25, lineHeight: 28, color: "#fff", letterSpacing: -0.3 },
  bannerSub: { fontFamily: F.regular, fontSize: 12.5, lineHeight: 17, color: "rgba(255,255,255,0.78)", marginTop: 8 },
  bannerArt: { width: 118, height: 132, marginRight: 6 },
  discBig: { position: "absolute", right: 8, top: 10, width: 92, height: 92, borderRadius: 46, backgroundColor: "#fff", alignItems: "center", justifyContent: "center",
    shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 10, shadowOffset: { width: 0, height: 5 }, elevation: 5 },
  discSmall: { position: "absolute", left: 4, bottom: 4, width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center", borderWidth: 3, borderColor: "#fff" },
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

  supGrid: { flexDirection: "row", flexWrap: "wrap", gap: 14 },
  sup: { width: "47.5%", flexGrow: 1, backgroundColor: C.card, borderRadius: 22, padding: 10, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border,
    shadowColor: "#0F1A12", shadowOpacity: 0.07, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  supPlate: { height: 96, borderRadius: 16, backgroundColor: "#F5F7F2", alignItems: "center", justifyContent: "center", padding: 12 },
  supLogo: { width: "100%", height: "100%" },
  supName: { fontFamily: F.bold, fontSize: 13.5, lineHeight: 17, color: C.ink, marginTop: 10, marginBottom: 4, minHeight: 34, paddingHorizontal: 4, textAlign: "center" },
});
