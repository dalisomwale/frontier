// The seller's screens, in the website seller portal's look: a picture
// banner at the top (the floating "Frontier Marketplace" bar with the
// seller's initials, the page title with its last word in gold, "Seller
// account"), a light page with white cards, gold pill buttons, and a path
// (My Listings / Boran Heifers) on inner pages.
import React, { useState } from "react";
import { ActivityIndicator, ImageBackground, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleProp, StyleSheet, Text, TextInput, TextInputProps, View, ViewStyle } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { Image } from "expo-image";
import { router } from "expo-router";
import { Check, ChevronDown, ChevronRight, Search, SlidersHorizontal } from "lucide-react-native";
import { useSession } from "@/lib/session";
import { GradientText } from "@/ui/Gradient";
import { F } from "@/ui/theme";

// The website's colours.
export const W = {
  page: "#F8FAF8",
  card: "#FFFFFF",
  border: "#E5E7EB",
  line: "#F0F1F3",
  ink: "#111827",
  text: "#374151",
  muted: "#6B7280",
  faint: "#9CA3AF",
  green: "#166534",
  greenDark: "#14532D",
  greenSoft: "#F0F7F1",
  greenTint: "#DCFCE7",
  teal: "#0F766E",
  amber: "#B45309",
  amberLine: "#D97706",
  slate: "#475569",
  red: "#DC2626",
  redSoft: "#FEF2F2",
  goldInk: "#10231A",
  gold: ["#EAD77A", "#B8D97A"] as const,
  accent: ["#FDE047", "#BEF264"] as const,
};

const HERO = require("../../../assets/hero/seller.webp");
const LOGO = require("../../../assets/logo-mark.png");

export const initials = (name?: string | null) =>
  String(name || "").trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() || "").join("") || "S";

// The page title with its last word in the gold accent ("My Listings").
function HeroTitle({ text }: { text: string }) {
  const words = text.trim().split(/\s+/);
  const last = words.pop() || "";
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end" }} accessibilityRole="header" accessibilityLabel={text}>
      {words.length ? <Text style={st.heroTitle}>{`${words.join(" ")} `}</Text> : null}
      <GradientText colors={W.accent} style={st.heroTitle}>{last}</GradientText>
    </View>
  );
}

function Hero({ title }: { title: string }) {
  const insets = useSafeAreaInsets();
  const { accounts } = useSession();
  const me = accounts.seller || {};
  return (
    <ImageBackground source={HERO} style={[st.hero, { paddingTop: insets.top + 8 }]} imageStyle={{ resizeMode: "cover" }}>
      <LinearGradient colors={["rgba(8,28,16,0.88)", "rgba(8,28,16,0.5)", "rgba(8,28,16,0.15)"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
      <LinearGradient colors={["rgba(8,28,16,0.55)", "rgba(8,28,16,0)"]} start={{ x: 0, y: 0 }} end={{ x: 0, y: 0.5 }} style={StyleSheet.absoluteFill} />
      <View style={st.topbar}>
        <View style={st.logo}><Image source={LOGO} style={{ width: 34, height: 34 }} contentFit="contain" accessibilityLabel="Frontier" /></View>
        <Text style={st.brand} numberOfLines={1}>Frontier Marketplace</Text>
        <Pressable onPress={() => router.navigate("/seller/profile")} style={st.avatar} accessibilityRole="button" accessibilityLabel="Your profile" hitSlop={6}>
          <Text style={st.avatarText}>{initials(me.name)}</Text>
        </Pressable>
      </View>
      <View style={st.heroCopy}>
        <HeroTitle text={title} />
        <Text style={st.heroSub}>Seller account</Text>
      </View>
    </ImageBackground>
  );
}

export type Crumb = { label: string; onPress?: () => void };

// The path on top of an inner page: My Listings / Boran Heifers.
export function Crumbs({ items }: { items: Crumb[] }) {
  return (
    <View style={st.crumbs} accessibilityRole="header">
      {items.map((c, i) => (
        <React.Fragment key={`${c.label}${i}`}>
          {i ? <Text style={st.crumbSep}>/</Text> : null}
          {c.onPress ? (
            <Pressable onPress={c.onPress} hitSlop={6} accessibilityRole="link"><Text style={st.crumbLink} numberOfLines={1}>{c.label}</Text></Pressable>
          ) : <Text style={st.crumbHere} numberOfLines={1}>{c.label}</Text>}
        </React.Fragment>
      ))}
    </View>
  );
}

type PageProps = {
  title: string;
  crumbs?: Crumb[];
  children: React.ReactNode;
  footer?: React.ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
  tabs?: boolean; // a tab screen (the bottom bar keeps the safe area)
};

export function SellerPage({ title, crumbs, children, footer, onRefresh, refreshing, tabs }: PageProps) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: W.page }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: footer ? 16 : tabs ? 24 : insets.bottom + 24 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={W.green} /> : undefined}
      >
        <Hero title={title} />
        <View style={st.body}>
          {crumbs?.length ? <Crumbs items={crumbs} /> : null}
          {children}
        </View>
      </ScrollView>
      {footer ? <View style={[st.footer, { paddingBottom: tabs ? 12 : Math.max(insets.bottom, 12) }]}>{footer}</View> : null}
    </KeyboardAvoidingView>
  );
}

export function WCard({ children, style, title, right, flush }: { children?: React.ReactNode; style?: StyleProp<ViewStyle>; title?: string; right?: React.ReactNode; flush?: boolean }) {
  return (
    <View style={[st.card, flush && { padding: 0 }, style]}>
      {title || right ? (
        <View style={[st.cardHead, flush && { paddingHorizontal: 16, paddingTop: 14 }]}>
          {title ? <Text style={st.cardTitle} accessibilityRole="header">{title}</Text> : <View />}
          {right}
        </View>
      ) : null}
      {children}
    </View>
  );
}

// A small grey heading inside a card ("DETAILS").
export const Kicker = ({ children, style }: { children: React.ReactNode; style?: any }) => <Text style={[st.kicker, style]}>{children}</Text>;

type Tone = "forest" | "teal" | "amber" | "slate";
const TONES: Record<Tone, { line: string; label: string; value: string }> = {
  forest: { line: W.green, label: W.green, value: W.greenDark },
  teal: { line: W.teal, label: W.teal, value: "#115E59" },
  amber: { line: W.amberLine, label: W.amber, value: "#78350F" },
  slate: { line: W.slate, label: W.slate, value: "#1F2937" },
};
export function StatCard({ label, value, tone, onPress, hint }: { label: string; value: string; tone: Tone; onPress?: () => void; hint?: string }) {
  const t = TONES[tone];
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? "button" : undefined} accessibilityLabel={`${label}: ${value}`}
      style={({ pressed }) => [st.stat, { borderColor: t.line }, pressed && { opacity: 0.85 }]}>
      <Text style={[st.statLabel, { color: t.label }]} numberOfLines={1}>{label}</Text>
      <Text style={[st.statValue, { color: t.value }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      {hint ? <Text style={st.statHint} numberOfLines={1}>{hint}</Text> : null}
    </Pressable>
  );
}

// The website's gold pill button (Add Listing, Save...).
export function GoldButton({ title, onPress, icon, loading, disabled, style, small }: { title: string; onPress?: () => void; icon?: React.ReactNode; loading?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle>; small?: boolean }) {
  const off = disabled || loading;
  return (
    <Pressable onPress={off ? undefined : onPress} accessibilityRole="button" accessibilityState={{ disabled: !!off, busy: !!loading }}
      style={({ pressed }) => [{ borderRadius: 999, overflow: "hidden" }, pressed && !off && { opacity: 0.88 }, off && { opacity: 0.55 }, style]}>
      <LinearGradient colors={W.gold} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[st.gold, small && st.goldSmall, title.length > 20 && { paddingHorizontal: 12 }]}>
        {loading ? <ActivityIndicator color={W.goldInk} /> : (
          <>
            {icon}
            <Text style={[st.goldText, (small || title.length > 20) && { fontSize: 13.5 }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{title}</Text>
          </>
        )}
      </LinearGradient>
    </Pressable>
  );
}

export function OutlineButton({ title, onPress, icon, style, danger }: { title: string; onPress?: () => void; icon?: React.ReactNode; style?: StyleProp<ViewStyle>; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [st.outline, danger && { borderColor: "#FECACA" }, pressed && { backgroundColor: "#F9FAFB" }, style]}>
      {icon}
      <Text style={[st.outlineText, danger && { color: W.red }]}>{title}</Text>
    </Pressable>
  );
}

// A status pill with a dot (Live, In review, Changes needed...).
export type PillTone = "good" | "warn" | "bad" | "off";
const PILL: Record<PillTone, { bg: string; fg: string; dot: string }> = {
  good: { bg: "#DCFCE7", fg: "#166534", dot: "#16A34A" },
  warn: { bg: "#FEF3C7", fg: "#92400E", dot: "#D97706" },
  bad: { bg: "#FEE2E2", fg: "#991B1B", dot: "#DC2626" },
  off: { bg: "#F3F4F6", fg: "#4B5563", dot: "#9CA3AF" },
};
export function Pill({ label, tone, style }: { label: string; tone: PillTone; style?: StyleProp<ViewStyle> }) {
  const p = PILL[tone];
  return (
    <View style={[st.pill, { backgroundColor: p.bg }, style]}>
      <View style={[st.pillDot, { backgroundColor: p.dot }]} />
      <Text style={[st.pillText, { color: p.fg }]}>{label}</Text>
    </View>
  );
}

// The search box with the filter button beside it (inside a card).
export function SearchBar({ value, onChangeText, placeholder, onFilter, filtered }: { value: string; onChangeText: (v: string) => void; placeholder: string; onFilter?: () => void; filtered?: boolean }) {
  return (
    <View style={st.searchRow}>
      <View style={st.search}>
        <Search size={18} color={W.faint} />
        <TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={W.faint} style={st.searchInput} returnKeyType="search" accessibilityLabel={placeholder} />
      </View>
      {onFilter ? (
        <Pressable onPress={onFilter} style={[st.filterBtn, filtered && { borderColor: W.green, backgroundColor: W.greenSoft }]} accessibilityRole="button" accessibilityLabel={filtered ? "Filters (on)" : "Filters"}>
          <SlidersHorizontal size={18} color={filtered ? W.green : W.text} />
        </Pressable>
      ) : null}
    </View>
  );
}

// A label and its value on one line, with a thin line under it (Details).
export function Fact({ label, value, last }: { label: string; value?: string | number | null; last?: boolean }) {
  if (value === null || value === undefined || value === "") return null;
  return (
    <View style={[st.fact, last && { borderBottomWidth: 0 }]}>
      <Text style={st.factLabel}>{label}</Text>
      <Text style={st.factValue} numberOfLines={2}>{String(value)}</Text>
    </View>
  );
}

// Filter chips with counts (All 3, Orders 0...).
export function CountChips<T extends string>({ options, value, onChange }: { options: [T, string, number?][]; value: T; onChange: (v: T) => void }) {
  return (
    <View style={st.chips}>
      {options.map(([v, label, n]) => {
        const on = v === value;
        return (
          <Pressable key={v} onPress={() => onChange(v)} accessibilityRole="tab" accessibilityState={{ selected: on }} style={[st.chip, on && st.chipOn]}>
            <Text style={[st.chipText, on && { color: "#fff" }]}>{label}</Text>
            {n !== undefined ? <Text style={[st.chipCount, on && { color: "rgba(255,255,255,0.8)" }]}>{n}</Text> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

// A small dropdown (Last 30 days ▾): opens a sheet with the choices.
export function DropPill<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  const [open, setOpen] = useState(false);
  const current = options.find(([v]) => v === value);
  return (
    <>
      <Pressable onPress={() => setOpen(true)} style={st.drop} accessibilityRole="button" accessibilityLabel={`${label}: ${current?.[1] || ""}`}>
        <Text style={st.dropText}>{current?.[1]}</Text>
        <ChevronDown size={16} color={W.text} />
      </Pressable>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable style={st.scrim} onPress={() => setOpen(false)} accessibilityLabel="Close" />
        <SafeAreaView edges={["bottom"]} style={st.sheet}>
          <View style={st.grip} />
          <Text style={st.sheetTitle}>{label}</Text>
          {options.map(([v, l]) => (
            <Pressable key={v} onPress={() => { setOpen(false); onChange(v); }} accessibilityRole="radio" accessibilityState={{ selected: v === value }} style={({ pressed }) => [st.sheetItem, pressed && { backgroundColor: W.greenSoft }]}>
              <Text style={[st.sheetItemText, v === value && { color: W.green, fontFamily: F.bold }]}>{l}</Text>
              {v === value ? <Check size={18} color={W.green} /> : null}
            </Pressable>
          ))}
        </SafeAreaView>
      </Modal>
    </>
  );
}

// A sheet of choices from the bottom (the filter button's list), with counts.
export function OptionSheet({ open, title, options, value, onPick, onClose }: { open: boolean; title: string; options: [string, string, number?][]; value: string; onPick: (v: string) => void; onClose: () => void }) {
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={st.scrim} onPress={onClose} accessibilityLabel="Close" />
      <SafeAreaView edges={["bottom"]} style={st.sheet}>
        <View style={st.grip} />
        <Text style={st.sheetTitle}>{title}</Text>
        <ScrollView style={{ maxHeight: 460 }}>
          {options.map(([v, l, n]) => (
            <Pressable key={v || "all"} onPress={() => { onClose(); onPick(v); }} accessibilityRole="radio" accessibilityState={{ selected: v === value }}
              style={({ pressed }) => [st.sheetItem, pressed && { backgroundColor: W.greenSoft }]}>
              <Text style={[st.sheetItemText, v === value && { color: W.green, fontFamily: F.bold }]}>{l}{n !== undefined ? <Text style={{ color: W.faint, fontFamily: F.medium }}>{`  ${n}`}</Text> : null}</Text>
              {v === value ? <Check size={18} color={W.green} /> : null}
            </Pressable>
          ))}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

// A row in a list card: thumbnail, title with a pill or line under it, chevron.
export function ListRow({ thumb, title, sub, pill, right, onPress, last, unread }: { thumb?: string | null | false; title: string; sub?: string; pill?: React.ReactNode; right?: React.ReactNode; onPress?: () => void; last?: boolean; unread?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [st.row, !last && st.rowLine, unread && { backgroundColor: "#F6FBF4" }, pressed && { backgroundColor: W.greenSoft }]}>
      {thumb === false ? null : <View style={st.rowThumb}>{thumb ? <Image source={{ uri: thumb }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}</View>}
      <View style={{ flex: 1, minWidth: 0, gap: 5 }}>
        <Text style={[st.rowTitle, unread && { fontFamily: F.bold }]} numberOfLines={1}>{title}</Text>
        {sub ? <Text style={st.rowSub} numberOfLines={1}>{sub}</Text> : null}
        {pill}
      </View>
      {right}
      <ChevronRight size={18} color={W.faint} />
    </Pressable>
  );
}

export function EmptyCard({ art, title, text, action }: { art?: React.ReactNode; title: string; text?: string; action?: React.ReactNode }) {
  return (
    <View style={st.empty}>
      {art}
      <Text style={st.emptyTitle}>{title}</Text>
      {text ? <Text style={st.emptyText}>{text}</Text> : null}
      {action ? <View style={{ marginTop: 14 }}>{action}</View> : null}
    </View>
  );
}

// The website's form fields: a label with a red star when required, a white
// box with a grey border (red when wrong), help or the error under it.
export function WLabel({ label, required, right }: { label: string; required?: boolean; right?: React.ReactNode }) {
  return (
    <View style={st.wLabelRow}>
      <Text style={st.wLabel}>{label}{required ? <Text style={{ color: W.red }}> *</Text> : null}</Text>
      {right}
    </View>
  );
}
export const webBox = (error?: string): StyleProp<ViewStyle> => [st.wBox, error ? st.wBoxError : null];
export function WNote({ help, error }: { help?: string; error?: string }) {
  if (error) return <Text style={st.wError}>{error}</Text>;
  return help ? <Text style={st.wHelp}>{help}</Text> : null;
}
export function WField({ label, required, error, help, prefix, box, multiline, style, ...rest }: TextInputProps & { label: string; required?: boolean; error?: string; help?: string; prefix?: string; box?: StyleProp<ViewStyle> }) {
  return (
    <View style={[st.wField, box]}>
      <WLabel label={label} required={required} />
      <View style={[st.wBox, multiline && { minHeight: 96, alignItems: "flex-start", paddingVertical: 10 }, error ? st.wBoxError : null]}>
        {prefix ? <Text style={st.wPrefix}>{prefix}</Text> : null}
        <TextInput placeholderTextColor={W.faint} accessibilityLabel={label} multiline={multiline}
          style={[st.wInput, multiline && { textAlignVertical: "top", minHeight: 76 }, style]} {...rest} />
      </View>
      <WNote help={help} error={error} />
    </View>
  );
}

export const st = StyleSheet.create({
  hero: { minHeight: 200, paddingHorizontal: 12, paddingBottom: 26, justifyContent: "space-between", backgroundColor: "#14532D", overflow: "hidden" },
  topbar: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "rgba(10,26,15,0.72)", borderRadius: 999, paddingLeft: 6, paddingRight: 8, paddingVertical: 6, borderWidth: 1, borderColor: "rgba(255,255,255,0.14)" },
  logo: { width: 44, height: 44, borderRadius: 22, backgroundColor: "#fff", alignItems: "center", justifyContent: "center", overflow: "hidden" },
  brand: { flex: 1, fontFamily: F.bold, fontSize: 16, color: "#fff" },
  avatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: "#E8F5E9", alignItems: "center", justifyContent: "center" },
  avatarText: { fontFamily: F.bold, fontSize: 13.5, color: W.green },
  heroCopy: { paddingHorizontal: 4, marginTop: 44 },
  heroTitle: { fontFamily: F.bold, fontSize: 26, lineHeight: 32, color: "#fff", letterSpacing: -0.2 },
  heroSub: { fontFamily: F.semibold, fontSize: 13.5, color: "rgba(255,255,255,0.85)", marginTop: 4 },
  body: { paddingHorizontal: 16, paddingTop: 18 },
  footer: { paddingHorizontal: 16, paddingTop: 10, backgroundColor: W.page, borderTopWidth: 1, borderTopColor: W.border, gap: 8 },
  crumbs: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 14 },
  crumbSep: { color: W.faint, fontFamily: F.medium, fontSize: 14 },
  crumbLink: { color: W.green, fontFamily: F.semibold, fontSize: 14 },
  crumbHere: { color: W.ink, fontFamily: F.bold, fontSize: 14, flexShrink: 1 },
  card: { backgroundColor: W.card, borderRadius: 16, borderWidth: 1, borderColor: W.border, padding: 16 },
  cardHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12, gap: 10 },
  cardTitle: { fontFamily: F.bold, fontSize: 16, color: W.ink, flexShrink: 1 },
  kicker: { fontFamily: F.bold, fontSize: 12, letterSpacing: 0.6, color: W.muted, textTransform: "uppercase", marginBottom: 8 },
  stat: { flex: 1, minWidth: 0, backgroundColor: W.card, borderRadius: 14, borderWidth: 1, paddingHorizontal: 16, paddingVertical: 14 },
  statLabel: { fontFamily: F.semibold, fontSize: 12.5 },
  statValue: { fontFamily: F.heavy, fontSize: 24, marginTop: 6, letterSpacing: -0.3 },
  statHint: { fontFamily: F.medium, fontSize: 11.5, color: W.faint, marginTop: 4 },
  gold: { height: 46, paddingHorizontal: 20, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  goldSmall: { height: 40, paddingHorizontal: 16 },
  goldText: { fontFamily: F.bold, fontSize: 15, color: W.goldInk },
  outline: { height: 46, paddingHorizontal: 18, borderRadius: 999, borderWidth: 1, borderColor: "#D1D5DB", backgroundColor: "#fff", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  outlineText: { fontFamily: F.semibold, fontSize: 15, color: W.text },
  pill: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  pillDot: { width: 6, height: 6, borderRadius: 3 },
  pillText: { fontFamily: F.bold, fontSize: 12 },
  searchRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  search: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, height: 44, borderRadius: 10, borderWidth: 1, borderColor: "#D1D5DB", paddingHorizontal: 12, backgroundColor: "#fff" },
  searchInput: { flex: 1, fontFamily: F.regular, fontSize: 14.5, color: W.ink, paddingVertical: 0 },
  filterBtn: { width: 44, height: 44, borderRadius: 10, borderWidth: 1, borderColor: "#D1D5DB", alignItems: "center", justifyContent: "center", backgroundColor: "#fff" },
  fact: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: W.line },
  factLabel: { fontFamily: F.regular, fontSize: 14.5, color: W.muted },
  factValue: { flexShrink: 1, textAlign: "right", fontFamily: F.semibold, fontSize: 14.5, color: W.ink },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 999, borderWidth: 1, borderColor: W.border, paddingHorizontal: 13, paddingVertical: 8, backgroundColor: "#fff" },
  chipOn: { backgroundColor: W.green, borderColor: W.green },
  chipText: { fontFamily: F.semibold, fontSize: 13.5, color: W.text },
  chipCount: { fontFamily: F.medium, fontSize: 13, color: W.faint },
  drop: { flexDirection: "row", alignItems: "center", gap: 8, height: 40, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: "#D1D5DB", backgroundColor: "#fff" },
  dropText: { fontFamily: F.semibold, fontSize: 14, color: W.ink },
  scrim: { flex: 1, backgroundColor: "rgba(16,24,16,0.35)" },
  sheet: { backgroundColor: "#fff", borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingTop: 10, paddingBottom: 8 },
  grip: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: "#D1D5DB", marginBottom: 10 },
  sheetTitle: { fontFamily: F.bold, fontSize: 16, color: W.ink, paddingHorizontal: 20, marginBottom: 4 },
  sheetItem: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingVertical: 14 },
  sheetItemText: { fontFamily: F.medium, fontSize: 15, color: W.ink },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  rowLine: { borderBottomWidth: 1, borderBottomColor: W.line },
  rowThumb: { width: 48, height: 48, borderRadius: 10, overflow: "hidden", backgroundColor: "#ECF3EA" },
  rowTitle: { fontFamily: F.semibold, fontSize: 15, color: W.ink },
  rowSub: { fontFamily: F.regular, fontSize: 13, color: W.muted },
  empty: { alignItems: "center", paddingVertical: 36, paddingHorizontal: 20 },
  emptyTitle: { fontFamily: F.bold, fontSize: 16, color: W.ink, marginTop: 10, textAlign: "center" },
  wField: { marginBottom: 14 },
  wLabelRow: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", marginBottom: 6 },
  wLabel: { fontFamily: F.semibold, fontSize: 14, color: W.text },
  wBox: { minHeight: 46, borderRadius: 10, borderWidth: 1, borderColor: "#D1D5DB", backgroundColor: "#fff", paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 8 },
  wBoxError: { borderColor: "#F87171", backgroundColor: "#FFFBFB" },
  wPrefix: { fontFamily: F.semibold, fontSize: 15, color: W.muted },
  wInput: { flex: 1, fontFamily: F.regular, fontSize: 15, color: W.ink, paddingVertical: 10 },
  wHelp: { fontFamily: F.regular, fontSize: 12.5, color: W.muted, marginTop: 5 },
  wError: { fontFamily: F.semibold, fontSize: 12.5, color: W.red, marginTop: 5 },
  emptyText: { fontFamily: F.regular, fontSize: 14, color: W.muted, marginTop: 6, textAlign: "center", lineHeight: 20 },
});
