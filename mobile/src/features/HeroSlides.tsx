// The Home hero: flyer slides for the chosen kind of goods. Each kind has a
// photo flyer or two, followed by the newest listings of that kind as
// "New on Frontier" flyers. Slides move on their own every few seconds and
// can be swiped; the dots show where you are.
import { useEffect, useRef, useState } from "react";
import { NativeScrollEvent, NativeSyntheticEvent, Pressable, ScrollView, ScrollViewInstance, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Image, ImageSource } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { ChevronRight, MapPin } from "lucide-react-native";
import { api, fileUrl } from "@/lib/api";
import { kwacha } from "@/lib/format";
import { C, F, R, S } from "@/ui/theme";
import type { Kind } from "@/app/shop/(tabs)/index";

type Flyer = { key: string; image: ImageSource | string; kicker: string; title: string; text?: string; price?: string; where?: string | null; listing?: number };

const PHOTOS = {
  herd: require("../../assets/hero/jersey-herd.webp"),
  heifer: require("../../assets/hero/jersey-heifer.webp"),
  pigs: require("../../assets/hero/pigs.webp"),
  poultry: require("../../assets/hero/poultry.webp"),
  feed: require("../../assets/hero/feed.webp"),
  pets: require("../../assets/hero/pets.webp"),
};

const BASE: Record<Kind, Flyer[]> = {
  livestock: [
    { key: "l1", image: PHOTOS.herd, kicker: "LIVESTOCK", title: "Healthy livestock, straight from the farm", text: "Cattle, goats, pigs and poultry from farmers across Zambia." },
    { key: "l2", image: PHOTOS.heifer, kicker: "LIVESTOCK", title: "Build your herd with confidence", text: "Browse by animal, purpose, breed and province." },
    { key: "l3", image: PHOTOS.poultry, kicker: "LIVESTOCK", title: "Pigs and poultry, ready to go", text: "Book delivery to your door at checkout." },
  ],
  feed: [
    { key: "f1", image: PHOTOS.feed, kicker: "FEED", title: "Feed that keeps your animals thriving", text: "Dairy, beef, pig, poultry and fish feed." },
  ],
  supplies: [
    { key: "s1", image: PHOTOS.feed, kicker: "FARM SUPPLIES", title: "Everything your farm needs", text: "Feed, manure, compost and equipment in one place." },
  ],
  pets: [
    { key: "p1", image: PHOTOS.pets, kicker: "PETS", title: "Find a new friend for the family", text: "Pets from sellers across Zambia." },
  ],
};

const EVERY_MS = 4500;

export default function HeroSlides({ kind, petsId }: { kind: Kind; petsId: number | null }) {
  const [width, setWidth] = useState(0);
  const [fresh, setFresh] = useState<Flyer[]>([]);
  const [at, setAt] = useState(0);
  const ref = useRef<ScrollViewInstance>(null);
  const touching = useRef(false);
  const atRef = useRef(0);
  const show = (i: number) => { atRef.current = i; setAt(i); };

  // The newest listings with photos, as flyers.
  useEffect(() => {
    let live = true;
    const sp = new URLSearchParams({ page: "1", limit: "6" });
    if (kind === "pets") { if (!petsId) return; sp.set("animal_id", String(petsId)); sp.set("kind", "livestock"); }
    else sp.set("kind", kind);
    api<any[]>(null, `/api/livestock?${sp}`).then(({ data }) => {
      if (!live) return;
      setFresh((data || []).filter((l) => l.image_path || l.thumb_path).slice(0, 3).map((l) => ({
        key: `n${l.id}`, image: fileUrl(l.image_path || l.thumb_path)!, kicker: "NEW ON FRONTIER", title: l.title,
        price: l.price ? kwacha(l.price) : "Price on request", where: l.location, listing: l.id,
      })));
    }).catch(() => null);
    return () => { live = false; };
  }, [kind, petsId]);

  const slides = [...BASE[kind], ...fresh];

  // Back to the first slide when the kind changes.
  useEffect(() => {
    ref.current?.scrollTo({ x: 0, animated: false });
    show(0); // eslint-disable-line react-hooks/set-state-in-effect
  }, [kind]);

  // Move on by itself, unless a finger is on it.
  useEffect(() => {
    if (!width || slides.length < 2) return;
    const t = setInterval(() => {
      if (touching.current) return;
      const next = (atRef.current + 1) % slides.length;
      ref.current?.scrollTo({ x: next * width, animated: true });
      show(next);
    }, EVERY_MS);
    return () => clearInterval(t);
  }, [width, slides.length]);

  const onEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (width) show(Math.round(e.nativeEvent.contentOffset.x / width));
  };

  return (
    <View style={st.wrap} onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}>
      {width ? (
        <ScrollView
          ref={ref}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={onEnd}
          onScrollEndDrag={onEnd}
          onTouchStart={() => { touching.current = true; }}
          onTouchEnd={() => { touching.current = false; }}
          scrollEventThrottle={32}
        >
          {slides.map((f) => <Slide key={f.key} f={f} width={width} />)}
        </ScrollView>
      ) : null}
      {slides.length > 1 ? (
        <View style={st.dots} pointerEvents="none">
          {slides.map((f, i) => <View key={f.key} style={[st.dot, i === at && st.dotOn]} />)}
        </View>
      ) : null}
    </View>
  );
}

function Slide({ f, width }: { f: Flyer; width: number }) {
  const body = (
    <View style={[st.slide, { width }]}>
      <Image source={f.image} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} accessibilityIgnoresInvertColors />
      <LinearGradient colors={["rgba(8,32,16,0.92)", "rgba(20,83,45,0.62)", "rgba(20,83,45,0.02)"]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} />
      <Text style={st.kicker}>{f.kicker}</Text>
      <Text style={st.title} numberOfLines={2}>{f.title}</Text>
      {f.text ? <Text style={st.text} numberOfLines={2}>{f.text}</Text> : null}
      {f.listing ? (
        <View style={st.offer}>
          <Text style={st.price}>{f.price}</Text>
          {f.where ? (
            <View style={st.where}>
              <MapPin size={12} color="#D9F99D" />
              <Text style={st.whereText} numberOfLines={1}>{f.where}</Text>
            </View>
          ) : null}
          <View style={st.cta}><Text style={st.ctaText}>View</Text><ChevronRight size={14} color={C.greenDark} /></View>
        </View>
      ) : null}
    </View>
  );
  if (!f.listing) return body;
  return (
    <Pressable onPress={() => router.push(`/shop/listing/${f.listing}`)} accessibilityRole="button" accessibilityLabel={`New on Frontier: ${f.title}, ${f.price}`}>
      {body}
    </Pressable>
  );
}

const st = StyleSheet.create({
  wrap: { marginTop: S.md, borderRadius: 22, overflow: "hidden", backgroundColor: C.greenDark, height: 158 },
  slide: { height: 158, paddingHorizontal: S.xl, paddingTop: S.lg, paddingBottom: 26, justifyContent: "center" },
  kicker: { fontFamily: F.bold, fontSize: 10, letterSpacing: 1.8, color: "#D9F99D" },
  title: { fontFamily: F.heavy, fontSize: 20, lineHeight: 24, color: "#fff", marginTop: 5, maxWidth: 240 },
  text: { fontFamily: F.regular, fontSize: 12.5, lineHeight: 17, color: "rgba(255,255,255,0.86)", marginTop: 5, maxWidth: 230 },
  offer: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 9 },
  price: { fontFamily: F.bold, fontSize: 15, color: "#fff" },
  where: { flexDirection: "row", alignItems: "center", gap: 3, maxWidth: 110 },
  whereText: { fontFamily: F.medium, fontSize: 12, color: "#D9F99D" },
  cta: { flexDirection: "row", alignItems: "center", gap: 2, backgroundColor: "#fff", borderRadius: R.pill, paddingLeft: 11, paddingRight: 7, height: 26 },
  ctaText: { fontFamily: F.bold, fontSize: 12, color: C.greenDark },
  dots: { position: "absolute", bottom: 10, left: S.xl, flexDirection: "row", gap: 5 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.45)" },
  dotOn: { width: 16, backgroundColor: "#fff" },
});
