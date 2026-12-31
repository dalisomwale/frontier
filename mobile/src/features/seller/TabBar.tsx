// The seller's bottom bar, as on the website's phone view: seven tabs, each
// an icon with its short name, the active one green; a red count on Alerts
// (and Messages, Orders) when something is new.
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { Tabs } from "expo-router";
import { F } from "@/ui/theme";
import { W } from "./kit";

type BottomTabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>["tabBar"]>>[0];

export default function SellerTabBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  return (
    <View style={[st.bar, { paddingBottom: Math.max(insets.bottom, 6) }]}>
      {state.routes.map((route: any, i: number) => {
        const { options } = descriptors[route.key];
        if ((options as any).href === null) return null;
        const focused = state.index === i;
        const color = focused ? W.green : "#4B5563";
        const badge = (options as any).tabBarBadge;
        const label = typeof options.tabBarLabel === "string" ? options.tabBarLabel : options.title || route.name;
        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={badge ? `${label}, ${badge} new` : label}
            onPress={() => {
              const e: any = (emitter as any).emit({ type: "tabPress", target: route.key, canPreventDefault: true });
              if (!focused && !e?.defaultPrevented) navigateToTab(route.key);
            }}
            style={st.tab}
          >
            <View>
              {options.tabBarIcon?.({ focused, color, size: 21 })}
              {badge ? <View style={st.badge}><Text style={st.badgeText}>{Number(badge) > 99 ? "99+" : badge}</Text></View> : null}
            </View>
            <Text numberOfLines={1} allowFontScaling={false} adjustsFontSizeToFit style={[st.label, { color, fontFamily: focused ? F.semibold : F.medium }]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const st = StyleSheet.create({
  bar: { flexDirection: "row", backgroundColor: "#fff", borderTopWidth: 1, borderTopColor: W.border, paddingTop: 8 },
  tab: { flex: 1, alignItems: "center", justifyContent: "flex-start", minHeight: 48, paddingHorizontal: 1 },
  label: { fontSize: 10.5, letterSpacing: -0.1, marginTop: 4 },
  badge: { position: "absolute", top: -6, right: -9, minWidth: 17, height: 17, borderRadius: 9, paddingHorizontal: 4, backgroundColor: "#EF4444", alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: "#fff" },
  badgeText: { fontFamily: F.bold, fontSize: 9.5, color: "#fff" },
});
