// Get Started (first time the app opens): three slides with illustrations,
// swipe or tap Next; Skip goes straight on.
import { useRef, useState } from "react";
import { Animated, FlatList, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ArrowRight } from "lucide-react-native";
import { Grad } from "@/ui/Gradient";
import { Delivery, Earn, Herd } from "@/ui/Illustrations";
import { C, F, S } from "@/ui/theme";

const SLIDES = [
  { key: "buy", Art: Herd, kicker: "BUY", title: "Healthy livestock, from real farms", text: "Cattle, goats, pigs, poultry, feed and farm supplies from sellers across Zambia." },
  { key: "deliver", Art: Delivery, kicker: "DELIVER", title: "Delivered right to your door", text: "Book a trusted transporter at checkout and follow your delivery all the way." },
  { key: "sell", Art: Earn, kicker: "SELL", title: "Sell and earn, from your phone", text: "List what you have in minutes and reach customers everywhere. Get paid safely." },
];

export default function GetStarted({ onDone }: { onDone: () => void }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const list = useRef<FlatList>(null);
  const [index, setIndex] = useState(0);
  const [x] = useState(() => new Animated.Value(0));
  const last = index === SLIDES.length - 1;

  const go = (i: number) => {
    list.current?.scrollToOffset({ offset: i * width, animated: true });
    setIndex(i);
  };

  return (
    <View style={[st.page, { paddingTop: insets.top }]}>
      <StatusBar style="dark" />
      <View style={st.top}>
        <Text style={st.step}>{index + 1} / {SLIDES.length}</Text>
        {!last ? <Pressable onPress={onDone} hitSlop={10} accessibilityRole="button"><Text style={st.skip}>Skip</Text></Pressable> : <View />}
      </View>

      <Animated.FlatList
        ref={list}
        data={SLIDES}
        keyExtractor={(s) => s.key}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        bounces={false}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { x } } }], { useNativeDriver: true })}
        scrollEventThrottle={16}
        onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
        renderItem={({ item, index: i }) => {
          const range = [(i - 1) * width, i * width, (i + 1) * width];
          const art = {
            transform: [
              { translateX: x.interpolate({ inputRange: range, outputRange: [width * 0.3, 0, -width * 0.3], extrapolate: "clamp" }) },
              { scale: x.interpolate({ inputRange: range, outputRange: [0.8, 1, 0.8], extrapolate: "clamp" }) },
            ],
          };
          return (
            <View style={{ width, paddingHorizontal: S.gutter }}>
              <View style={st.stage}>
                <View style={st.disc} />
                <Animated.View style={art}><item.Art width={Math.min(width - 60, 330)} /></Animated.View>
              </View>
              <Text style={st.kicker}>{item.kicker}</Text>
              <Text style={st.title} accessibilityRole="header">{item.title}</Text>
              <Text style={st.text}>{item.text}</Text>
            </View>
          );
        }}
      />

      <View style={[st.bottom, { paddingBottom: insets.bottom + S.lg }]}>
        <View style={st.dots}>
          {SLIDES.map((s, i) => (
            <Animated.View key={s.key} style={[st.dot, {
              opacity: x.interpolate({ inputRange: [(i - 1) * width, i * width, (i + 1) * width], outputRange: [0.35, 1, 0.35], extrapolate: "clamp" }),
              transform: [{ scaleX: x.interpolate({ inputRange: [(i - 1) * width, i * width, (i + 1) * width], outputRange: [1, 3, 1], extrapolate: "clamp" }) }],
            }]} />
          ))}
        </View>
        <Pressable onPress={() => (last ? onDone() : go(index + 1))} accessibilityRole="button" accessibilityLabel={last ? "Get started" : "Next"}
          style={({ pressed }) => [pressed && { opacity: 0.9 }]}>
          <Grad name="button" style={[st.next, last && st.nextWide]}>
            {last ? <Text style={st.nextText}>Get started</Text> : null}
            <ArrowRight size={22} color="#fff" />
          </Grad>
        </Pressable>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.page },
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: S.gutter, height: 52 },
  step: { fontFamily: F.semibold, fontSize: 13, color: C.faint },
  skip: { fontFamily: F.semibold, fontSize: 15, color: C.green },
  stage: { alignItems: "center", justifyContent: "center", marginTop: S.lg, marginBottom: S.xl, minHeight: 280 },
  disc: { position: "absolute", width: 300, height: 300, borderRadius: 150, backgroundColor: C.wash },
  kicker: { fontFamily: F.bold, fontSize: 12, letterSpacing: 2, color: C.lime },
  title: { fontFamily: F.heavy, fontSize: 32, lineHeight: 36, color: C.ink, marginTop: 8, letterSpacing: -0.4 },
  text: { fontFamily: F.regular, fontSize: 16, lineHeight: 24, color: C.muted, marginTop: S.md },
  bottom: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: S.gutter },
  dots: { flexDirection: "row", gap: 14, paddingLeft: 6 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: C.green },
  next: { height: 60, minWidth: 60, borderRadius: 30, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 10, paddingHorizontal: 18 },
  nextWide: { paddingHorizontal: 26 },
  nextText: { fontFamily: F.bold, fontSize: 16, color: "#fff" },
});
