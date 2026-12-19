// The opening animation: the logo pops in with ripples, "Frontier" rises
// letter by letter, MARKETPLACE opens out, a line fills, and it fades into
// the app. Tap anywhere to skip.
import { useEffect, useRef, useState } from "react";
import { Animated, Easing, Image, Pressable, StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { F } from "./theme";

const WORD = "Frontier".split("");

export default function Intro({ duration = 5000, onDone }: { duration?: number; onDone: () => void }) {
  const insets = useSafeAreaInsets();
  const short = duration < 4000;
  const [logo] = useState(() => new Animated.Value(0));
  const [ring1] = useState(() => new Animated.Value(0));
  const [ring2] = useState(() => new Animated.Value(0));
  const [letters] = useState(() => WORD.map(() => new Animated.Value(0)));
  const [sub] = useState(() => new Animated.Value(0));
  const [tag] = useState(() => new Animated.Value(0));
  const [line] = useState(() => new Animated.Value(0));
  const [out] = useState(() => new Animated.Value(1));
  const done = useRef(false);
  const finish = useRef(onDone);
  useEffect(() => { finish.current = onDone; }, [onDone]);

  const leave = () => {
    if (done.current) return;
    done.current = true;
    Animated.timing(out, { toValue: 0, duration: 320, easing: Easing.in(Easing.quad), useNativeDriver: true }).start(() => finish.current());
  };

  useEffect(() => {
    const k = short ? 0.55 : 1; // the short version, for later opens
    const ripple = (v: Animated.Value, delay: number) =>
      Animated.loop(Animated.sequence([
        Animated.delay(delay),
        Animated.timing(v, { toValue: 1, duration: 1800, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(v, { toValue: 0, duration: 0, useNativeDriver: true }),
      ]));
    const r1 = ripple(ring1, 300 * k);
    const r2 = ripple(ring2, 1200 * k);
    r1.start();
    r2.start();
    Animated.parallel([
      Animated.spring(logo, { toValue: 1, friction: 5, tension: 70, useNativeDriver: true }),
      Animated.stagger(70 * k, letters.map((v) => Animated.timing(v, { toValue: 1, duration: 420 * k, delay: 700 * k, easing: Easing.out(Easing.back(1.6)), useNativeDriver: true }))),
      Animated.timing(sub, { toValue: 1, duration: 700 * k, delay: 1500 * k, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(tag, { toValue: 1, duration: 600 * k, delay: 2100 * k, useNativeDriver: true }),
      Animated.timing(line, { toValue: 1, duration: duration - 400, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]).start();
    const t = setTimeout(leave, duration - 320);
    return () => { clearTimeout(t); r1.stop(); r2.stop(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const ring = (v: Animated.Value) => ({
    opacity: v.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 0.45, 0] }),
    transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.8, 2.6] }) }],
  });

  return (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity: out, zIndex: 50 }]}>
      <StatusBar style="light" />
      <Pressable style={{ flex: 1 }} onPress={leave} accessibilityRole="button" accessibilityLabel="Frontier Marketplace. Tap to continue">
        <LinearGradient colors={["#07170C", "#14532D", "#3F6212"]} locations={[0, 0.6, 1]} start={{ x: 0.2, y: 0 }} end={{ x: 0.8, y: 1 }} style={st.fill}>
          {/* soft light behind the logo */}
          <View style={st.glow} />
          <View style={st.center}>
            <View style={st.logoBox}>
              <Animated.View style={[st.ring, ring(ring1)]} />
              <Animated.View style={[st.ring, ring(ring2)]} />
              <Animated.View style={[st.logo, {
                opacity: logo.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 1, 1] }),
                transform: [
                  { scale: logo.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }) },
                  { rotate: logo.interpolate({ inputRange: [0, 1], outputRange: ["-25deg", "0deg"] }) },
                ],
              }]}>
                <Image source={require("../../assets/logo-mark.png")} style={{ width: 70, height: 70 }} />
              </Animated.View>
            </View>

            <View style={st.word} accessibilityElementsHidden>
              {WORD.map((ch, i) => (
                <Animated.Text key={i} style={[st.letter, {
                  opacity: letters[i],
                  transform: [{ translateY: letters[i].interpolate({ inputRange: [0, 1], outputRange: [28, 0] }) }],
                }]}>{ch}</Animated.Text>
              ))}
            </View>
            <Animated.Text style={[st.sub, {
              opacity: sub,
              letterSpacing: 2,
              transform: [{ scaleX: sub.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) }],
            }]}>M A R K E T P L A C E</Animated.Text>
            <Animated.Text style={[st.tag, { opacity: tag, transform: [{ translateY: tag.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }]}>
              Livestock · Feed · Farm supplies
            </Animated.Text>
          </View>

          <View style={[st.bottom, { paddingBottom: insets.bottom + 28 }]}>
            <View style={st.track}>
              <Animated.View style={[st.bar, { transform: [{ scaleX: line }] }]} />
            </View>
            <Text style={st.skip}>Tap to skip</Text>
          </View>
        </LinearGradient>
      </Pressable>
    </Animated.View>
  );
}

const st = StyleSheet.create({
  fill: { flex: 1, alignItems: "center", justifyContent: "center" },
  glow: { position: "absolute", width: 420, height: 420, borderRadius: 210, backgroundColor: "rgba(190,242,100,0.10)", top: "18%" },
  center: { alignItems: "center" },
  logoBox: { width: 120, height: 120, alignItems: "center", justifyContent: "center" },
  ring: { position: "absolute", width: 110, height: 110, borderRadius: 55, borderWidth: 2, borderColor: "#BEF264" },
  logo: { width: 110, height: 110, borderRadius: 55, backgroundColor: "#fff", alignItems: "center", justifyContent: "center", shadowColor: "#000", shadowOpacity: 0.3, shadowRadius: 20, shadowOffset: { width: 0, height: 8 }, elevation: 10 },
  word: { flexDirection: "row", marginTop: 30, overflow: "hidden", paddingBottom: 4 },
  letter: { fontFamily: F.heavy, fontSize: 46, color: "#fff", letterSpacing: -0.5 },
  sub: { fontFamily: F.bold, fontSize: 12.5, color: "#D9F99D", marginTop: 6 },
  tag: { fontFamily: F.medium, fontSize: 13.5, color: "rgba(255,255,255,0.7)", marginTop: 22 },
  bottom: { position: "absolute", left: 0, right: 0, bottom: 0, alignItems: "center", gap: 12 },
  track: { width: 140, height: 3, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.18)", overflow: "hidden" },
  bar: { width: "100%", height: "100%", backgroundColor: "#FDE047", transformOrigin: "left" },
  skip: { fontFamily: F.medium, fontSize: 12, color: "rgba(255,255,255,0.5)" },
});
