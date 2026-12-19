// The pop-up for a new notification while the app is open, like a phone's
// own notification banner: slides down from the top, tap to open it, swipe
// it up or sideways to clear it, and it goes by itself after a few seconds
// (the timer waits while a finger is on it). Also hands
// push notifications (arrived or tapped) to the right place, and registers
// this phone for push for each signed-in account.
import { useEffect, useRef, useState } from "react";
import { Animated, Easing, PanResponder, Pressable, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { dismissAlert, setPendingOpen, useAlert } from "@/lib/alerts";
import type { Role } from "@/lib/api";
import { PushData, registerPush, setupPush, unregisterPush } from "@/lib/push";
import { useSession } from "@/lib/session";
import { refreshUnread } from "@/lib/unread";
import { appLink } from "@/features/common";
import { C, F } from "@/ui/theme";

const ALERTS: Partial<Record<Role, string>> = { buyer: "/shop/notifications", seller: "/seller/notifications", transport: "/transport/notifications" };
const SHOW_MS = 5000;
const OUT_MS = 220;

// Where a notification opens: its own screen if the app has one, else Alerts.
export function openNotice(role: Role, link?: string | null) {
  const to = appLink(role, link) || ALERTS[role];
  if (to) router.push(to as any);
}

export default function AlertToast() {
  const alert = useAlert();
  const insets = useSafeAreaInsets();
  const { accounts, setActive } = useSession();
  const [y] = useState(() => new Animated.Value(-180));
  const [x] = useState(() => new Animated.Value(0));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gone = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopTimer = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; };
  const startTimer = () => { stopTimer(); timer.current = setTimeout(() => hide(), SHOW_MS); };

  useEffect(() => {
    if (!alert) return;
    if (gone.current) clearTimeout(gone.current);
    x.setValue(0);
    Animated.spring(y, { toValue: 0, friction: 8, tension: 60, useNativeDriver: true }).start();
    startTimer();
    return stopTimer;
  }, [alert?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  // Slide away (up, or off to the side after a swipe), then clear it. The
  // clear doesn't wait on the animation, so the pop-up never stays.
  function hide(side = 0) {
    stopTimer();
    if (side) Animated.timing(x, { toValue: side * 500, duration: OUT_MS, easing: Easing.in(Easing.quad), useNativeDriver: true }).start();
    else Animated.timing(y, { toValue: -180, duration: OUT_MS, easing: Easing.in(Easing.quad), useNativeDriver: true }).start();
    if (gone.current) clearTimeout(gone.current);
    gone.current = setTimeout(() => { dismissAlert(); y.setValue(-180); x.setValue(0); }, OUT_MS + 30);
  }

  // Swipe: up clears it, sideways throws it off; a small drag springs back.
  const [pan] = useState(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 6 || g.dy < -6,
    onPanResponderGrant: () => stopTimer(),
    onPanResponderMove: (_, g) => {
      if (Math.abs(g.dx) > Math.abs(g.dy)) x.setValue(g.dx);
      else y.setValue(Math.min(0, g.dy));
    },
    onPanResponderRelease: (_, g) => {
      if (g.dy < -30 || g.vy < -0.5) return hide();
      if (Math.abs(g.dx) > 90 || Math.abs(g.vx) > 0.6) return hide(g.dx > 0 ? 1 : -1);
      Animated.parallel([
        Animated.spring(x, { toValue: 0, useNativeDriver: true }),
        Animated.spring(y, { toValue: 0, useNativeDriver: true }),
      ]).start();
      startTimer();
    },
    onPanResponderTerminate: () => startTimer(),
  }));

  // Push: arrived while open -> check now (the pop-up comes from that);
  // tapped -> open it (after the app has started, if it was closed).
  const ready = useRef(false);
  const signedIn = useRef(accounts);
  useEffect(() => { signedIn.current = accounts; }, [accounts]);
  useEffect(() => setupPush(
    (d: PushData) => { if (d.role) refreshUnread(d.role); },
    (d: PushData) => {
      if (!d.role) return;
      if (!ready.current) return setPendingOpen({ role: d.role, link: d.link });
      if (signedIn.current[d.role]) setActive(d.role);
      openNotice(d.role, d.link);
    },
  ), [setActive]);
  useEffect(() => {
    const t = setTimeout(() => { ready.current = true; }, 1500);
    return () => clearTimeout(t);
  }, []);

  // This phone gets push for each account signed in on it, and stops on sign-out.
  const tokens = useRef<Partial<Record<Role, string>>>({});
  const asked = useRef<Set<Role>>(new Set());
  useEffect(() => {
    (["buyer", "seller", "transport"] as Role[]).forEach((r) => {
      if (accounts[r] && !asked.current.has(r)) {
        asked.current.add(r);
        registerPush(r).then((t) => { if (t) tokens.current[r] = t; });
      } else if (!accounts[r] && asked.current.has(r)) {
        asked.current.delete(r);
        const t = tokens.current[r];
        delete tokens.current[r];
        if (t) unregisterPush(r, t);
      }
    });
  }, [accounts]);

  if (!alert) return null;
  const opacity = x.interpolate({ inputRange: [-300, 0, 300], outputRange: [0, 1, 0], extrapolate: "clamp" });
  return (
    <Animated.View style={[st.wrap, { top: insets.top + 6, opacity, transform: [{ translateY: y }, { translateX: x }] }]} pointerEvents="box-none">
      <View {...pan.panHandlers} style={st.card}>
        <Pressable
          style={st.press}
          onPress={() => { hide(); if (accounts[alert.role]) setActive(alert.role); openNotice(alert.role, alert.link); }}
          onPressIn={stopTimer}
          onPressOut={startTimer}
          accessibilityRole="button"
          accessibilityLabel={`New notification: ${alert.title}. Open`}
          accessibilityHint="Swipe up to clear"
          accessibilityLiveRegion="polite"
          accessibilityActions={[{ name: "escape", label: "Clear" }]}
          onAccessibilityAction={() => hide()}
        >
          <View style={st.head}>
            <Image source={require("../../assets/icon.png")} style={st.app} accessibilityIgnoresInvertColors />
            <Text style={st.appName}>FRONTIER</Text>
            <Text style={st.when}>now</Text>
          </View>
          <Text style={st.title} numberOfLines={1}>{alert.title}</Text>
          {alert.body ? <Text style={st.body} numberOfLines={2}>{alert.body}</Text> : null}
        </Pressable>
        <View style={st.grip} />
      </View>
    </Animated.View>
  );
}

const st = StyleSheet.create({
  wrap: { position: "absolute", left: 10, right: 10, zIndex: 100, alignItems: "center" },
  card: { width: "100%", maxWidth: 480, backgroundColor: "#fff", borderRadius: 22, shadowColor: "#0F1A12", shadowOpacity: 0.2, shadowRadius: 20, shadowOffset: { width: 0, height: 8 }, elevation: 14, overflow: "hidden" },
  press: { paddingTop: 11, paddingBottom: 8, paddingHorizontal: 14 },
  head: { flexDirection: "row", alignItems: "center", gap: 7, marginBottom: 5 },
  app: { width: 18, height: 18, borderRadius: 5 },
  appName: { flex: 1, fontFamily: F.semibold, fontSize: 11.5, letterSpacing: 0.6, color: C.muted },
  when: { fontFamily: F.regular, fontSize: 11.5, color: C.muted },
  title: { fontFamily: F.bold, fontSize: 14.5, color: C.ink },
  body: { fontFamily: F.regular, fontSize: 13.5, lineHeight: 18, color: C.text, marginTop: 1 },
  grip: { alignSelf: "center", width: 36, height: 4, borderRadius: 2, backgroundColor: C.border, marginBottom: 6 },
});
