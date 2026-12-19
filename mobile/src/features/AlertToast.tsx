// The pop-up for a new notification while the app is open: slides down from
// the top, tap to open it, closes by itself after a few seconds. Also hands
// push notifications (arrived or tapped) to the right place, and registers
// this phone for push for each signed-in account.
import { useEffect, useRef, useState } from "react";
import { Animated, Easing, Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Bell, X } from "lucide-react-native";
import { dismissAlert, setPendingOpen, useAlert } from "@/lib/alerts";
import type { Role } from "@/lib/api";
import { PushData, registerPush, setupPush, unregisterPush } from "@/lib/push";
import { useSession } from "@/lib/session";
import { refreshUnread } from "@/lib/unread";
import { appLink } from "@/features/common";
import { C, F, S } from "@/ui/theme";

const ALERTS: Partial<Record<Role, string>> = { buyer: "/shop/notifications", seller: "/seller/notifications", transport: "/transport/notifications" };
const SHOW_MS = 6000;

// Where a notification opens: its own screen if the app has one, else Alerts.
export function openNotice(role: Role, link?: string | null) {
  const to = appLink(role, link) || ALERTS[role];
  if (to) router.push(to as any);
}

export default function AlertToast() {
  const alert = useAlert();
  const insets = useSafeAreaInsets();
  const { accounts, setActive } = useSession();
  const [y] = useState(() => new Animated.Value(-160));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!alert) return;
    Animated.spring(y, { toValue: 0, friction: 8, tension: 60, useNativeDriver: true }).start();
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(hide, SHOW_MS);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [alert?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  function hide() {
    Animated.timing(y, { toValue: -160, duration: 220, easing: Easing.in(Easing.quad), useNativeDriver: true }).start(() => dismissAlert());
  }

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
  return (
    <Animated.View style={[st.wrap, { top: insets.top + 8, transform: [{ translateY: y }] }]} pointerEvents="box-none">
      <Pressable
        style={st.card}
        onPress={() => { hide(); if (accounts[alert.role]) setActive(alert.role); openNotice(alert.role, alert.link); }}
        accessibilityRole="button"
        accessibilityLabel={`New notification: ${alert.title}. Open`}
        accessibilityLiveRegion="polite"
      >
        <View style={st.icon}><Bell size={18} color="#fff" /></View>
        <View style={{ flex: 1 }}>
          <Text style={st.title} numberOfLines={1}>{alert.title}</Text>
          {alert.body ? <Text style={st.body} numberOfLines={2}>{alert.body}</Text> : null}
        </View>
        <Pressable onPress={hide} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close" style={st.close}>
          <X size={16} color={C.muted} />
        </Pressable>
      </Pressable>
    </Animated.View>
  );
}

const st = StyleSheet.create({
  wrap: { position: "absolute", left: S.md, right: S.md, zIndex: 100, alignItems: "center" },
  card: { width: "100%", maxWidth: 480, flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: "#fff", borderRadius: 20, paddingVertical: 12, paddingLeft: 12, paddingRight: 8, borderWidth: 1, borderColor: C.line, shadowColor: "#0F1A12", shadowOpacity: 0.18, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 12 },
  icon: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.green, alignItems: "center", justifyContent: "center" },
  title: { fontFamily: F.bold, fontSize: 14.5, color: C.ink },
  body: { fontFamily: F.regular, fontSize: 13, lineHeight: 18, color: C.muted, marginTop: 1 },
  close: { width: 32, height: 32, alignItems: "center", justifyContent: "center" },
});
