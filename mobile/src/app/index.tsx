// The app's first page. Signed in: straight to that account's part of the
// app. Not signed in: the launcher (the herd photo, what Frontier is, and
// the ways in: browse, sign in, sell, drive).
import { useEffect, useState } from "react";
import { Animated, Easing, Image as RNImage, Pressable, StyleSheet, Text, View } from "react-native";
import { Redirect, router } from "expo-router";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ArrowRight } from "lucide-react-native";
import { useSession } from "@/lib/session";
import { Button } from "@/ui/kit";
import { C, F, S } from "@/ui/theme";

const HOME = { buyer: "/shop", seller: "/seller", transport: "/transport", admin: "/admin" } as const;

export default function Start() {
  const { accounts, active } = useSession();
  const signedIn = (Object.keys(HOME) as (keyof typeof HOME)[]).filter((r) => accounts[r]);
  if (signedIn.length) return <Redirect href={HOME[accounts[active] ? active : signedIn[0]]} />;
  return <Launcher />;
}

function Launcher() {
  const insets = useSafeAreaInsets();
  // The photo settles in slowly; the words and buttons rise in after it.
  const [zoom] = useState(() => new Animated.Value(1.08));
  const [rise] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(zoom, { toValue: 1, duration: 6000, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
    Animated.timing(rise, { toValue: 1, duration: 700, delay: 150, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [zoom, rise]);
  const up = { opacity: rise, transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }] };

  return (
    <View style={st.page}>
      <StatusBar style="light" />
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ scale: zoom }] }]}>
        <Image source={require("../../assets/herd.webp")} style={StyleSheet.absoluteFill} contentFit="cover" accessible={false} />
      </Animated.View>
      <LinearGradient colors={["rgba(8,20,10,0.55)", "rgba(8,20,10,0)", "rgba(8,20,10,0.55)", "rgba(8,20,10,0.94)"]} locations={[0, 0.28, 0.55, 1]} style={StyleSheet.absoluteFill} />

      <View style={[st.brand, { paddingTop: insets.top + S.lg }]}>
        <View style={st.logo}><RNImage source={require("../../assets/logo-mark.png")} style={{ width: 30, height: 30 }} accessibilityIgnoresInvertColors /></View>
        <Text style={st.brandText}>Frontier Marketplace</Text>
      </View>

      <Animated.View style={[st.bottom, { paddingBottom: insets.bottom + S.lg }, up]}>
        <Text style={st.title} accessibilityRole="header">Livestock and farm supplies, delivered.</Text>
        <Text style={st.sub}>Buy from farmers across Zambia, with transport to your door.</Text>

        <Button title="Browse the marketplace" onPress={() => router.replace("/shop")} />
        <Pressable onPress={() => router.push({ pathname: "/auth/sign-in", params: { next: "/" } })} accessibilityRole="button" style={st.signIn}>
          <Text style={st.signInText}>Sign in</Text>
        </Pressable>

        <View style={st.ways}>
          <Way title="Sell on Frontier" onPress={() => router.push({ pathname: "/auth/create-account", params: { as: "seller" } })} />
          <View style={st.divider} />
          <Way title="Drive with Frontier" onPress={() => router.push({ pathname: "/auth/create-account", params: { as: "transport" } })} />
        </View>
      </Animated.View>
    </View>
  );
}

function Way({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={st.way} hitSlop={8}>
      <Text style={st.wayText}>{title}</Text>
      <ArrowRight size={15} color="#fff" />
    </Pressable>
  );
}

const st = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#0B1A0E", overflow: "hidden" },
  brand: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: S.gutter },
  logo: { width: 42, height: 42, borderRadius: 21, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  brandText: { fontFamily: F.bold, fontSize: 16, color: "#fff" },
  bottom: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: S.gutter },
  title: { fontFamily: F.heavy, fontSize: 40, lineHeight: 44, color: "#fff", letterSpacing: -0.5 },
  sub: { fontFamily: F.regular, fontSize: 16, lineHeight: 23, color: "rgba(255,255,255,0.82)", marginTop: S.md, marginBottom: S.xl },
  signIn: { height: 56, borderRadius: 999, backgroundColor: "#fff", alignItems: "center", justifyContent: "center", marginTop: S.md },
  signInText: { fontFamily: F.bold, fontSize: 16, color: C.ink },
  ways: { flexDirection: "row", alignItems: "center", justifyContent: "center", marginTop: S.xl, gap: S.lg },
  way: { flexDirection: "row", alignItems: "center", gap: 6 },
  wayText: { fontFamily: F.semibold, fontSize: 14, color: "#fff" },
  divider: { width: 1, height: 16, backgroundColor: "rgba(255,255,255,0.35)" },
});
