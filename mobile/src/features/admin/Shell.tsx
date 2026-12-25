// The admin console frame (design: tablet layout). Wide screens: the dark
// sidebar with the sections beside the page, the chosen one in gold. Phones:
// a menu button opens the same list. The bell lists what's waiting.
import { useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Image } from "expo-image";
import * as WebBrowser from "expo-web-browser";
import { LinearGradient } from "expo-linear-gradient";
import { Bell, Box, ChartColumn, CreditCard, ExternalLink, LayoutGrid, List, Lock, LogOut, Menu, MessageSquare, Search, Send, ShieldCheck, Star, Store, Tag, Truck, Users, Wallet, X } from "lucide-react-native";
import { api, API_URL } from "@/lib/api";
import { useSession } from "@/lib/session";
import { Grad, H1, Small, Wash } from "@/ui/kit";
import { C, F, R, S } from "@/ui/theme";

export const SECTIONS = [
  { key: "dashboard", href: "/admin", label: "Dashboard", Icon: LayoutGrid },
  { key: "listings", href: "/admin/listings", label: "Listings", Icon: Tag },
  { key: "orders", href: "/admin/orders", label: "Orders", Icon: Box },
  { key: "transactions", href: "/admin/transactions", label: "Transactions", Icon: CreditCard },
  { key: "inquiries", href: "/admin/inquiries", label: "Inquiries", Icon: MessageSquare },
  { key: "sellers", href: "/admin/sellers", label: "Sellers", Icon: Store },
  { key: "customers", href: "/admin/customers", label: "Customers", Icon: Users },
  { key: "deliveries", href: "/admin/deliveries", label: "Deliveries", Icon: Truck },
  { key: "providers", href: "/admin/providers", label: "Providers", Icon: Truck },
  { key: "pricing", href: "/admin/pricing", label: "Pricing", Icon: Tag },
  { key: "payouts", href: "/admin/payouts", label: "Payouts", Icon: Wallet },
  { key: "categories", href: "/admin/categories", label: "Categories", Icon: List },
  { key: "suppliers", href: "/admin/suppliers", label: "Suppliers", Icon: ShieldCheck },
  { key: "analytics", href: "/admin/analytics", label: "Analytics", Icon: ChartColumn },
  { key: "feedback", href: "/admin/feedback", label: "Feedback", Icon: Star },
  { key: "newsletter", href: "/admin/newsletter", label: "Newsletter", Icon: Send },
  { key: "admins", href: "/admin/admins", label: "Admin users", Icon: Lock },
] as const;

// What's waiting, from the dashboard counts (the bell's list).
const WAITING: [string, string, string][] = [
  ["new_orders", "New orders", "/admin/orders"],
  ["pending_listings", "Listings to review", "/admin/listings"],
  ["pending_sellers", "Sellers waiting for approval", "/admin/sellers"],
  ["new_inquiries", "New inquiries", "/admin/inquiries"],
  ["failed_emails", "Inquiry emails that failed", "/admin/inquiries"],
];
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
  const [bell, setBell] = useState(false);
  const [waiting, setWaiting] = useState<[string, number, string][]>([]);
  const { signOut, accounts } = useSession();
  const go = (href: string) => { setMenu(false); setBell(false); router.replace(href as any); };

  useEffect(() => {
    api("admin", "/api/admin/dashboard").then(({ data }) => {
      setWaiting(WAITING.map(([k, label, href]) => [label, Number(data.stats?.[k]) || 0, href] as [string, number, string]).filter(([, n]) => n > 0));
    }).catch(() => null);
  }, []);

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
              {on ? <Grad name="gold" style={StyleSheet.absoluteFill} /> : null}
              <Icon size={17} color={on ? C.ink : "#A9B8AC"} />
              <Text style={[st.itemText, on && { color: C.ink, fontFamily: F.semibold }]}>{label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <View style={st.foot}>
        <Small style={{ color: "#A9B8AC", flex: 1 }} numberOfLines={1}>{accounts.admin?.name}</Small>
        <Pressable onPress={() => openWebAdmin()} accessibilityRole="link" accessibilityLabel="Open the web admin" hitSlop={8}>
          <ExternalLink size={17} color="#A9B8AC" />
        </Pressable>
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
      <View style={{ flex: 1 }}><H1 style={{ fontSize: wide ? 30 : 26 }} numberOfLines={1}>{title}</H1></View>
      <Pressable onPress={() => setBell((b) => !b)} accessibilityRole="button" accessibilityLabel={waiting.length ? `${waiting.length} things waiting` : "Nothing waiting"} style={st.bell}>
        <Bell size={18} color={C.ink} />
        {waiting.length ? <View style={st.bellDot} /> : null}
      </Pressable>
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
        {wide ? <LinearGradient colors={[C.side, C.sideEnd]} style={st.side}>{nav}</LinearGradient> : null}
        <View style={[st.main, wide && st.mainWide]}>
          <Wash />
          <View style={{ paddingHorizontal: wide ? S.xxl : S.gutter, paddingTop: wide ? S.xxl : S.md, zIndex: 2 }}>
            {head}
            {bell ? (
              <View style={[st.pop, { right: wide ? S.xxl : S.gutter }]}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                  <Text style={st.popTitle}>Waiting for you</Text>
                  <Pressable onPress={() => setBell(false)} accessibilityRole="button" accessibilityLabel="Close" hitSlop={8}><X size={16} color={C.muted} /></Pressable>
                </View>
                {!waiting.length ? <Small>Nothing right now.</Small> : waiting.map(([label, n, href]) => (
                  <Pressable key={label} onPress={() => go(href)} accessibilityRole="link" style={st.popRow}>
                    <Text style={st.popText}>{label}</Text>
                    <Text style={st.popCount}>{n}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>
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
  item: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12, height: 38, borderRadius: 12, overflow: "hidden" },
  itemOn: {},
  itemText: { fontFamily: F.medium, fontSize: 14, color: "#C7D2C9" },
  foot: { flexDirection: "row", alignItems: "center", gap: 14, padding: 18, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "#25402F" },
  main: { flex: 1, backgroundColor: C.page },
  mainWide: { borderTopLeftRadius: 22, borderBottomLeftRadius: 22, overflow: "hidden" },
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  bell: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.fill, alignItems: "center", justifyContent: "center" },
  bellDot: { position: "absolute", top: 9, right: 10, width: 7, height: 7, borderRadius: 4, backgroundColor: C.dot },
  pop: { position: "absolute", top: "100%", marginTop: 8, width: 320, backgroundColor: C.card, borderRadius: R.lg, padding: 16, shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 20, shadowOffset: { width: 0, height: 8 }, elevation: 8 },
  popTitle: { fontFamily: F.semibold, fontSize: 15, color: C.ink },
  popRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 10, paddingHorizontal: 10, borderRadius: 12, backgroundColor: "#F3F8EE", marginTop: 6 },
  popText: { fontFamily: F.medium, fontSize: 13.5, color: C.ink },
  popCount: { fontFamily: F.bold, fontSize: 13.5, color: C.green },
  menuBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.fill, alignItems: "center", justifyContent: "center" },
  search: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: C.fill, borderRadius: R.pill, paddingHorizontal: 14, height: 40, width: 240 },
  searchInput: { flex: 1, fontFamily: F.regular, fontSize: 14, color: C.ink, height: "100%" },
});
