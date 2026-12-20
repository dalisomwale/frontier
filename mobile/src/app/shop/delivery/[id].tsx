// 16 Follow your delivery: the route on a map, when it arrives, who is
// bringing it (call them), and the delivery code to give the driver.
import { useCallback, useRef, useState } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ChevronLeft, Phone, Truck } from "lucide-react-native";
import { api } from "@/lib/api";
import { ErrorNote, Grad, H1, Loading, Small } from "@/ui/kit";
import RouteMap from "@/ui/RouteMap";
import { C, F, R, S } from "@/ui/theme";

const time = (iso?: string | null) => (iso ? new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "");

export default function FollowDelivery() {
  const { id, title } = useLocalSearchParams<{ id: string; title?: string }>();
  const insets = useSafeAreaInsets();
  const [d, setD] = useState<any>(null);
  const [error, setError] = useState("");

  const loaded = useRef(false);
  const load = useCallback(async () => {
    try {
      setD((await api("buyer", `/api/buyer/deliveries/${id}`)).data);
      loaded.current = true;
      setError("");
    } catch (e: any) {
    // A refresh that fails keeps what's shown; only a first load shows the error.
      if (!loaded.current) setError(e.message);
    }
  }, [id]);

  // A fresh position and arrival time every 20 seconds while it's open.
  useFocusEffect(useCallback(() => {
    load();
    const t = setInterval(load, 20000);
    return () => clearInterval(t);
  }, [load]));

  const live = d?.tracking?.live;
  const headline = !d ? "" : live?.target === "destination" ? `Arriving ${time(live.eta)}`
    : live?.target === "pickup" ? "Going to collect" : d.status_label;
  const who = d?.driver?.name || d?.provider?.contact_person || "";
  const phone = d?.driver?.phone || d?.provider?.phone || "";
  const code: string | null = d?.handover_code || null;
  const line = live?.geometry || d?.tracking?.route || null;
  const back = () => (router.canGoBack() ? router.back() : router.replace("/shop/orders"));

  return (
    <View style={{ flex: 1, backgroundColor: C.page }}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + S.xxl }}>
        <View>
          <RouteMap
            from={!live && line && line.length ? { lat: line[0][0], lng: line[0][1] } : null}
            to={d?.destination?.lat ? d.destination : null}
            route={line}
            me={d?.tracking?.last}
            live={Boolean(live)}
            vehicle={d?.vehicle?.art}
            height={380}
          />
          <Pressable onPress={back} style={[st.round, { top: insets.top + 8 }]} accessibilityRole="button" accessibilityLabel="Back">
            <ChevronLeft size={22} color={C.ink} />
          </Pressable>
        </View>
        <View style={{ paddingHorizontal: S.gutter, paddingTop: S.xl }}>
          {error && !d ? <ErrorNote message={error} onRetry={load} /> : null}
          {!d ? <Loading /> : (
            <>
              <H1 style={{ fontSize: 30, lineHeight: 36 }}>{headline}</H1>
              {title ? <Small style={{ marginTop: 2 }}>{title}</Small> : null}

              {d.provider ? (
                <View style={st.who}>
                  <View style={st.icon}><Truck size={20} color={C.green} /></View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={st.name} numberOfLines={1}>{d.provider.name}</Text>
                    <Small numberOfLines={1}>{[who, d.vehicle?.registration].filter(Boolean).join(" · ")}</Small>
                  </View>
                  {phone ? (
                    <Pressable onPress={() => Linking.openURL(`tel:${phone}`)} accessibilityRole="button" accessibilityLabel={`Call ${who || d.provider.name}`} style={st.callWrap}>
                      <Grad name="button" diagonal style={st.call}><Phone size={19} color="#fff" /></Grad>
                    </Pressable>
                  ) : null}
                </View>
              ) : <Small style={{ marginTop: S.lg }}>Frontier is finding a transport provider.</Small>}

              {code ? (
                <View style={st.code}>
                  <View style={{ flex: 1 }}>
                    <Small style={{ color: C.text }}>Your delivery code</Small>
                    <Small style={{ color: C.text }}>Give it to the driver</Small>
                  </View>
                  <Text style={st.codeText} accessibilityLabel={`Delivery code ${code.split("").join(" ")}`}>{code}</Text>
                </View>
              ) : null}
              {live && !live.live ? <Small style={{ marginTop: S.md }}>Last known position. It updates when the driver’s phone is online.</Small> : null}
            </>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  round: { position: "absolute", left: S.gutter - 4, width: 44, height: 44, borderRadius: 22, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  who: { flexDirection: "row", alignItems: "center", gap: 14, marginTop: S.xl },
  icon: { width: 46, height: 46, borderRadius: 23, backgroundColor: C.fill, alignItems: "center", justifyContent: "center" },
  name: { fontFamily: F.semibold, fontSize: 15, color: C.ink },
  callWrap: { borderRadius: 24, overflow: "hidden" },
  call: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  code: { flexDirection: "row", alignItems: "center", marginTop: S.xl, backgroundColor: "#fff", borderWidth: 1, borderColor: C.border, borderRadius: R.lg, paddingHorizontal: 18, paddingVertical: 16 },
  codeText: { fontFamily: F.heavy, fontSize: 30, letterSpacing: 6, color: C.ink },
});
