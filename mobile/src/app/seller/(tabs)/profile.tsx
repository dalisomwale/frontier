// Seller Profile (as on the website): the seller's initials, name and
// business, "Approved seller", when they joined, a 3-dot menu (Edit
// details, Change password), Your Details, then Shop Now, help, other
// accounts and Sign out.
import { useState } from "react";
import { Linking, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { EllipsisVertical, ExternalLink, FileText, Lock, Pencil } from "lucide-react-native";
import { useSession } from "@/lib/session";
import { SignOutButton, SwitchAccounts } from "@/features/common";
import { F } from "@/ui/theme";
import { Fact, initials, SellerPage, W, WCard } from "@/features/seller/kit";

const STATUS: Record<string, { label: string; bg: string; fg: string }> = {
  approved: { label: "Approved seller", bg: "#ECFCCB", fg: "#3F6212" },
  pending: { label: "Being checked", bg: "#FEF3C7", fg: "#92400E" },
  rejected: { label: "Not approved", bg: "#FEE2E2", fg: "#991B1B" },
};

export default function SellerProfile() {
  const { accounts } = useSession();
  const me = accounts.seller || {};
  const [menu, setMenu] = useState(false);
  const status = STATUS[me.account_status] || STATUS.approved;
  const since = me.created_at ? new Date(me.created_at).toLocaleDateString("en-GB", { month: "long", year: "numeric" }) : "";
  const go = (path: any) => { setMenu(false); router.push(path); };

  return (
    <SellerPage tabs title="Profile">
      <WCard>
        <Pressable onPress={() => setMenu(true)} style={st.dots} accessibilityRole="button" accessibilityLabel="Profile options" hitSlop={6}>
          <EllipsisVertical size={20} color="#4B5563" />
        </Pressable>
        <View style={{ alignItems: "center", paddingTop: 6, paddingBottom: 18 }}>
          <View style={st.avatar}><Text style={st.avatarText}>{initials(me.name)}</Text></View>
          <Text style={st.name}>{me.name}</Text>
          {me.business_name ? <Text style={st.business}>{me.business_name}</Text> : null}
          <View style={[st.badge, { backgroundColor: status.bg }]}><Text style={[st.badgeText, { color: status.fg }]}>{status.label}</Text></View>
          {since ? <Text style={st.since}>Member since {since}</Text> : null}
        </View>
        <View style={{ borderTopWidth: 1, borderTopColor: W.line, paddingTop: 16 }}>
          <Text style={st.section}>Your Details</Text>
          <Fact label="WhatsApp Number" value={me.phone} />
          <Fact label="Email" value={me.email} />
          <Fact label="Province" value={me.province} />
          <Fact label="Town / farm location" value={me.address} last />
        </View>
      </WCard>

      <WCard style={{ marginTop: 14, paddingVertical: 4 }}>
        <Pressable onPress={() => Linking.openURL("https://marketplace.frontierfc.co.zm/")} style={st.link} accessibilityRole="link">
          <ExternalLink size={19} color={W.text} /><Text style={st.linkText}>Shop Now</Text>
        </Pressable>
        <Pressable onPress={() => router.push("/seller/help")} style={[st.link, { borderTopWidth: 1, borderTopColor: W.line }]} accessibilityRole="button">
          <FileText size={19} color={W.text} /><Text style={st.linkText}>Help and policies</Text>
        </Pressable>
      </WCard>
      <SwitchAccounts current="seller" />
      <SignOutButton role="seller" then="/" />

      <Modal visible={menu} transparent animationType="slide" onRequestClose={() => setMenu(false)}>
        <Pressable style={st.scrim} onPress={() => setMenu(false)} accessibilityLabel="Close" />
        <SafeAreaView edges={["bottom"]} style={st.sheet}>
          <View style={st.grip} />
          <Pressable onPress={() => go("/seller/details")} style={st.menuItem} accessibilityRole="button"><Pencil size={18} color="#4D7C0F" /><Text style={st.menuText}>Edit details</Text></Pressable>
          <Pressable onPress={() => go("/seller/password")} style={st.menuItem} accessibilityRole="button"><Lock size={18} color="#4D7C0F" /><Text style={st.menuText}>Change password</Text></Pressable>
        </SafeAreaView>
      </Modal>
    </SellerPage>
  );
}

const st = StyleSheet.create({
  dots: { position: "absolute", top: 10, right: 10, width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", zIndex: 2 },
  avatar: { width: 76, height: 76, borderRadius: 38, backgroundColor: W.green, alignItems: "center", justifyContent: "center" },
  avatarText: { fontFamily: F.bold, fontSize: 24, color: "#fff" },
  name: { fontFamily: F.bold, fontSize: 19, color: W.ink, marginTop: 14 },
  business: { fontFamily: F.regular, fontSize: 15, color: W.text, marginTop: 3 },
  badge: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4, marginTop: 12 },
  badgeText: { fontFamily: F.bold, fontSize: 12 },
  since: { fontFamily: F.regular, fontSize: 12.5, color: W.muted, marginTop: 8 },
  section: { fontFamily: F.bold, fontSize: 16, color: W.ink, marginBottom: 4 },
  link: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14 },
  linkText: { fontFamily: F.semibold, fontSize: 15, color: W.ink },
  scrim: { flex: 1, backgroundColor: "rgba(16,24,16,0.35)" },
  sheet: { backgroundColor: "#fff", borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingTop: 10, paddingBottom: 8 },
  grip: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: "#D1D5DB", marginBottom: 8 },
  menuItem: { flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 22, paddingVertical: 15 },
  menuText: { fontFamily: F.medium, fontSize: 15.5, color: W.text },
});
