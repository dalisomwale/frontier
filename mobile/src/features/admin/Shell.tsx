// The admin console frame (design: tablet layout). Wide screens: the dark
// sidebar with the ten sections beside the page. Phones: a menu button
// opens the same list.
import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Image } from "expo-image";
import * as WebBrowser from "expo-web-browser";
import { Box, ChartColumn, LayoutGrid, List, LogOut, Menu, MessageSquare, Search, Store, Tag, Truck, Users, Wallet, X, ExternalLink } from "lucide-react-native";
import { API_URL } from "@/lib/api";
import { useSession } from "@/lib/session";
import { H1, Small } from "@/ui/kit";
import { C, F, R, S } from "@/ui/theme";

export const SECTIONS = [
  { key: "dashboard", href: "/admin", label: "Dashboard", Icon: LayoutGrid },
  { key: "listings", href: "/admin/listings", label: "Listings", Icon: Tag },
  { key: "orders", href: "/admin/orders", label: "Orders", Icon: Box },
  { key: "inquiries", href: "/admin/inquiries", label: "Inquiries", Icon: MessageSquare },
  { key: "sellers", href: "/admin/sellers", label: "Sellers", Icon: Store },
  { key: "customers", href: "/admin/customers", label: "Customers", Icon: Users },
  { key: "transport", href: "/admin/transport", label: "Transport", Icon: Truck },
  { key: "payouts", href: "/admin/payouts", label: "Payouts", Icon: Wallet },
  { key: "categories", href: "/admin/categories", label: "Categories", Icon: List },
  { key: "analytics", href: "/admin/analytics", label: "Analytics", Icon: ChartColumn },
] as const;
export type SectionKey = (typeof SECTIONS)[number]["key"];

export const useWide = () => useWindowDimensions().width >= 760;
export const openWebAdmin = (path = "/admin/") => WebBrowser.openBrowserAsync(`${API_URL}${path}`).catch(() => null);

type Props = {
  active: SectionKey;
  title: string;
  children: React.ReactNode;
  search?: { value: string; onChange: (v: string) => void; placeholder?: string };
  action?: React.ReactNode;
  scroll?: boolean;
};

export default function Shell({ active, title, children, search, action, scroll = true }: Props) {
  const wide = useWide();
  const [menu, setMenu] = useState(false);
  const { signOut, accounts } = useSession();
  const go = (href: string) => { setMenu(false); router.replace(href as any); };

  const nav = (
    <View style={{ flex: 1 }}>
      <View style={st.brand}>
        <Image source={require("../../../assets/logo-mark.png")} style={{ width: 34, height: 34, borderRadius: 17 }} accessibilityLabel="" />
        <Text style={st.brandText}>Frontier</Text>
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 12, gap: 2 }}>
        {SECTIONS.map(({ key, href, label, Icon }) => {
          const on = key === active;
          return (
            <Pressable key={key} onPress={() => go(href)} accessibilityRole="link" accessibilityState={{ selected: on }} style={[st.item, on && st.itemOn]}>
              <Icon size={17} color={on ? "#fff" : "#A9B8AC"} />
              <Text style={[st.itemText, on && { color: "#fff", fontFamily: F.bold }]}>{label}</Text>
            </Pressable>
          );
        })}
        <Pressable onPress={() => openWebAdmin()} accessibilityRole="link" style={[st.item, { marginTop: 12 }]}>
          <ExternalLink size={17} color="#A9B8AC" />
          <Text style={st.itemText}>Full web admin</Text>
        </Pressable>
      </ScrollView>
      <View style={st.foot}>
        <Small style={{ color: "#A9B8AC" }} numberOfLines={1}>{accounts.admin?.name}</Small>
        <Pressable onPress={async () => { await signOut("admin"); router.replace("/"); }} accessibilityRole="button" accessibilityLabel="Sign out" hitSlop={8}>
          <LogOut size={17} color="#A9B8AC" />
        </Pressable>
      </View>
    </View>
  );

  const head = (
    <View style={[st.head, !wide && { flexWrap: "wrap" }]}>
      {!wide ? (
        <Pressable onPress={() => setMenu(true)} accessibilityRole="button" accessibilityLabel="Menu" style={st.menuBtn}><Menu size={20} color={C.ink} /></Pressable>
      ) : null}
      <H1 style={{ flex: 1, fontSize: wide ? 30 : 26 }} numberOfLines={1}>{title}</H1>
      {search ? (
        <View style={[st.search, !wide && { width: "100%", order: 3 } as any]}>
          <Search size={15} color={C.muted} />
          <TextInput value={search.value} onChangeText={search.onChange} placeholder={search.placeholder || "Search"} placeholderTextColor={C.faint} style={st.searchInput} accessibilityLabel="Search" />
        </View>
      ) : null}
      {action}
    </View>
  );

  const body = scroll
    ? <ScrollView contentContainerStyle={{ padding: wide ? S.xxl : S.gutter, paddingTop: S.md, gap: S.md }} keyboardShouldPersistTaps="handled">{children}</ScrollView>
    : <View style={{ flex: 1, padding: wide ? S.xxl : S.gutter, paddingTop: S.md }}>{children}</View>;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: wide ? C.side : C.page }} edges={["top", "bottom"]}>
      <View style={{ flex: 1, flexDirection: "row" }}>
        {wide ? <View style={st.side}>{nav}</View> : null}
        <View style={[st.main, wide && st.mainWide]}>
          <View style={{ paddingHorizontal: wide ? S.xxl : S.gutter, paddingTop: wide ? S.xxl : S.md }}>{head}</View>
          {body}
        </View>
      </View>
      <Modal visible={menu} animationType="fade" transparent onRequestClose={() => setMenu(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: C.side }}>
          <Pressable onPress={() => setMenu(false)} accessibilityRole="button" accessibilityLabel="Close menu" style={{ alignSelf: "flex-end", padding: 16 }}><X size={22} color="#fff" /></Pressable>
          {nav}
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  side: { width: 220, backgroundColor: C.side, paddingTop: 18 },
  brand: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 20, marginBottom: 22 },
  brandText: { fontFamily: F.bold, fontSize: 16, color: "#fff" },
  item: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12, height: 42, borderRadius: 10 },
  itemOn: { backgroundColor: C.sideActive },
  itemText: { fontFamily: F.medium, fontSize: 14, color: "#C7D2C9" },
  foot: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 18, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "#25402F" },
  main: { flex: 1, backgroundColor: C.page },
  mainWide: { borderTopLeftRadius: 22, borderBottomLeftRadius: 22, overflow: "hidden" },
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  menuBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.fill, alignItems: "center", justifyContent: "center" },
  search: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: C.fill, borderRadius: R.pill, paddingHorizontal: 14, height: 40, width: 240 },
  searchInput: { flex: 1, fontFamily: F.regular, fontSize: 14, color: C.ink, height: "100%" },
});
