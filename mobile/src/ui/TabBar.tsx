// The design's bottom bar: each icon with its name underneath, the active
// one dark on a gold pill, with a dot for anything new. The name is the
// tab's tabBarLabel (a short one) or else its title.
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { Tabs } from "expo-router";
import { C, F } from "./theme";
import { Grad } from "./Gradient";

// Expo Router 58: the bar gets navigateToTab and an event emitter (no navigation prop).
type BottomTabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>["tabBar"]>>[0];

export type TabIcon = (p: { color: string; size: number }) => React.ReactNode;

export default function TabBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  return (
    <View style={[st.bar, { paddingBottom: Math.max(insets.bottom, 10) }]}>
      {state.routes.map((route: any, i: number) => {
        const { options } = descriptors[route.key];
        // Hidden tabs: Expo Router turns href: null into display "none".
        if ((options as any).href === null || (options as any).tabBarItemStyle?.display === "none") return null;
        const focused = state.index === i;
        const color = focused ? C.ink : C.faint;
        const dot = (options as any).tabBarBadge;
        const label = typeof options.tabBarLabel === "string" ? options.tabBarLabel : options.title || route.name;
        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={label}
            onPress={() => {
              const e: any = (emitter as any).emit({ type: "tabPress", target: route.key, canPreventDefault: true });
              if (!focused && !e?.defaultPrevented) navigateToTab(route.key);
            }}
            style={st.tab}
            hitSlop={4}
          >
            <View style={st.pill}>
              {focused ? <Grad name="gold" style={st.pillBg} /> : null}
              <View>
                {options.tabBarIcon?.({ focused, color, size: 22 })}
                {dot ? <View style={st.dot} /> : null}
              </View>
            </View>
            <Text numberOfLines={1} allowFontScaling={false} style={[st.label, { color, fontFamily: focused ? F.semibold : F.medium }]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const st = StyleSheet.create({
  bar: { flexDirection: "row", backgroundColor: C.page, borderTopWidth: 1, borderTopColor: C.line, paddingTop: 8 },
  tab: { flex: 1, alignItems: "center", justifyContent: "flex-start", minHeight: 52 },
  pill: { width: 56, height: 32, alignItems: "center", justifyContent: "center" },
  pillBg: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, borderRadius: 16 },
  label: { fontSize: 11.5, marginTop: 4, paddingHorizontal: 2 },
  dot: { position: "absolute", top: -2, right: -4, width: 8, height: 8, borderRadius: 4, backgroundColor: C.dot, borderWidth: 1.5, borderColor: C.page },
});
