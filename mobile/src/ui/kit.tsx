// The app's building blocks, matching the design: big bold titles, filled
// rounded inputs, pill buttons, pill tabs, bordered option boxes, list rows
// with a round icon, small status badges and stat cards.
import React from "react";
import {
  ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView,
  StyleProp, StyleSheet, Text as RNText, TextInput, TextInputInstance, TextInputProps, TextStyle, View, ViewStyle,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Image } from "expo-image";
import { ChevronLeft, ChevronRight, X } from "lucide-react-native";
import { C, F, R, S, TONE, Tone } from "./theme";

// ------------------------------------------------------------------ text
type TP = { children?: React.ReactNode; style?: StyleProp<TextStyle>; numberOfLines?: number; selectable?: boolean };
export const H1 = ({ children, style, numberOfLines }: TP) => (
  <RNText accessibilityRole="header" numberOfLines={numberOfLines} style={[st.h1, style]}>{children}</RNText>
);
export const H2 = ({ children, style }: TP) => <RNText accessibilityRole="header" style={[st.h2, style]}>{children}</RNText>;
export const Txt = ({ children, style, numberOfLines, selectable }: TP) => (
  <RNText numberOfLines={numberOfLines} selectable={selectable} style={[st.txt, style]}>{children}</RNText>
);
export const Small = ({ children, style, numberOfLines }: TP) => <RNText numberOfLines={numberOfLines} style={[st.small, style]}>{children}</RNText>;
export const Label = ({ children, style }: TP) => <RNText style={[st.label, style]}>{children}</RNText>;

// ---------------------------------------------------------------- screen
type ScreenProps = {
  children: React.ReactNode;
  title?: string;
  subtitle?: string;
  back?: "back" | "close" | false;
  onBack?: () => void;
  right?: React.ReactNode;
  footer?: React.ReactNode;
  scroll?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  padded?: boolean;
  tabs?: boolean; // a tab screen: no extra bottom safe area (the tab bar has it)
};

export function Screen({ children, title, subtitle, back = false, onBack, right, footer, scroll = true, refreshing, onRefresh, padded = true, tabs = false }: ScreenProps) {
  const goBack = onBack || (() => (router.canGoBack() ? router.back() : router.replace("/")));
  const head = (back || right || title) ? (
    <View style={{ paddingHorizontal: S.gutter }}>
      {(back || right) ? (
        <View style={st.topRow}>
          {back ? (
            <Pressable onPress={goBack} hitSlop={12} accessibilityRole="button" accessibilityLabel={back === "close" ? "Close" : "Back"} style={st.iconHit}>
              {back === "close" ? <X size={22} color={C.ink} /> : <ChevronLeft size={24} color={C.ink} />}
            </Pressable>
          ) : <View />}
          {right || <View />}
        </View>
      ) : null}
      {title ? <H1 style={{ marginTop: back || right ? S.sm : S.xl }}>{title}</H1> : null}
      {subtitle ? <Small style={{ marginTop: 4 }}>{subtitle}</Small> : null}
    </View>
  ) : null;
  const body = scroll ? (
    <ScrollView
      contentContainerStyle={[{ paddingBottom: S.xxl }, padded && { paddingHorizontal: S.gutter }]}
      keyboardShouldPersistTaps="handled"
      refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={C.green} /> : undefined}
    >
      {children}
    </ScrollView>
  ) : <View style={[{ flex: 1 }, padded && { paddingHorizontal: S.gutter }]}>{children}</View>;
  return (
    <SafeAreaView style={st.screen} edges={tabs ? ["top"] : ["top", "bottom"]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        {head}
        <View style={{ flex: 1, marginTop: title ? S.lg : 0 }}>{body}</View>
        {footer ? <View style={st.footer}>{footer}</View> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// ----------------------------------------------------------------- input
type FieldProps = TextInputProps & { error?: string; label?: string; style?: StyleProp<TextStyle>; box?: StyleProp<ViewStyle> };
export const Field = React.forwardRef<TextInputInstance, FieldProps>(function Field({ error, label, style, box, multiline, ...rest }, ref) {
  return (
    <View style={[{ marginBottom: S.sm }, box]}>
      {label ? <Label style={{ marginBottom: 6 }}>{label}</Label> : null}
      <TextInput
        ref={ref}
        placeholderTextColor={C.faint}
        multiline={multiline}
        accessibilityLabel={label || (rest.placeholder as string)}
        style={[st.input, multiline && { minHeight: 96, paddingTop: 14, textAlignVertical: "top" }, error ? st.inputError : null, style]}
        {...rest}
      />
      {error ? <Small style={st.error}>{error}</Small> : null}
    </View>
  );
});

// ---------------------------------------------------------------- button
type BtnProps = {
  title: string;
  onPress?: () => void;
  variant?: "primary" | "outline" | "ghost" | "danger";
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  small?: boolean;
  icon?: React.ReactNode;
};
export function Button({ title, onPress, variant = "primary", loading, disabled, style, small, icon }: BtnProps) {
  const off = disabled || loading;
  const look = variant === "primary" ? st.btnPrimary : variant === "outline" ? st.btnOutline : st.btnGhost;
  const color = variant === "primary" ? "#fff" : variant === "danger" ? C.orange : variant === "ghost" ? C.green : C.ink;
  return (
    <Pressable
      onPress={off ? undefined : onPress}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      style={({ pressed }) => [st.btn, small && st.btnSmall, look, (pressed && !off) && { opacity: 0.85 }, off && { opacity: 0.55 }, style]}
    >
      {loading ? <ActivityIndicator color={color} /> : (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          {icon}
          <RNText style={[st.btnText, small && { fontSize: 13 }, { color }]}>{title}</RNText>
        </View>
      )}
    </Pressable>
  );
}

export function IconButton({ onPress, label, children, filled, style }: { onPress?: () => void; label: string; children: React.ReactNode; filled?: boolean; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={6}
      style={({ pressed }) => [st.iconBtn, filled && { backgroundColor: C.green, borderColor: C.green }, pressed && { opacity: 0.8 }, style]}>
      {children}
    </Pressable>
  );
}

export function LinkText({ title, onPress, tone = "green", style }: { title: string; onPress?: () => void; tone?: "green" | "orange" | "muted"; style?: StyleProp<TextStyle> }) {
  const color = tone === "orange" ? C.orange : tone === "muted" ? C.muted : C.green;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" hitSlop={8}>
      <RNText style={[{ fontFamily: F.bold, fontSize: 13.5, color }, style]}>{title}</RNText>
    </Pressable>
  );
}

// ------------------------------------------------------------- pill tabs
export function Chips<T extends string>({ options, value, onChange, style }: { options: [T, string][]; value: T; onChange: (v: T) => void; style?: StyleProp<ViewStyle> }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={[{ flexGrow: 0 }, style]} contentContainerStyle={{ gap: 6 }}>
      {options.map(([k, label]) => {
        const on = k === value;
        return (
          <Pressable key={k} onPress={() => onChange(k)} accessibilityRole="tab" accessibilityState={{ selected: on }} style={[st.chip, on && st.chipOn]}>
            <RNText style={[st.chipText, on && { color: "#fff" }]}>{label}</RNText>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

// Bordered boxes in a row (Deliver / Collect, Airtel / MTN / Card, Missing / Injured / Other).
export function Options<T extends string>({ options, value, onChange }: { options: [T, string][]; value: T | null; onChange: (v: T) => void }) {
  return (
    <View style={{ flexDirection: "row", gap: 8 }}>
      {options.map(([k, label]) => {
        const on = k === value;
        return (
          <Pressable key={k} onPress={() => onChange(k)} accessibilityRole="radio" accessibilityState={{ selected: on }} style={[st.option, on && st.optionOn]}>
            <RNText style={[st.optionText, on && { color: C.green, fontFamily: F.bold }]}>{label}</RNText>
          </Pressable>
        );
      })}
    </View>
  );
}

// ---------------------------------------------------------------- rows
type RowProps = {
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;       // shown in a round tint circle
  image?: string;               // a thumbnail instead of an icon
  right?: React.ReactNode;
  chevron?: boolean;
  onPress?: () => void;
  last?: boolean;
  danger?: boolean;
};
export function Row({ title, subtitle, icon, image, right, chevron, onPress, last, danger }: RowProps) {
  const inner = (
    <View style={[st.row, !last && st.rowLine]}>
      {image !== undefined ? <Thumb uri={image} size={46} /> : icon ? <View style={st.rowIcon}>{icon}</View> : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <RNText numberOfLines={1} style={[st.rowTitle, danger && { color: C.orange }]}>{title}</RNText>
        {subtitle ? <Small numberOfLines={2}>{subtitle}</Small> : null}
      </View>
      {right}
      {chevron ? <ChevronRight size={18} color={C.muted} /> : null}
    </View>
  );
  return onPress ? (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => pressed && { opacity: 0.7 }}>{inner}</Pressable>
  ) : inner;
}

export function Thumb({ uri, size = 46, radius = 12, style }: { uri?: string; size?: number; radius?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ width: size, height: size, borderRadius: radius, overflow: "hidden", backgroundColor: C.fill }, style]}>
      {uri ? <Image source={{ uri }} style={{ width: "100%", height: "100%" }} contentFit="cover" transition={150} /> : null}
    </View>
  );
}

export function Badge({ label, tone = "off" }: { label: string; tone?: Tone }) {
  const t = TONE[tone];
  return (
    <View style={[st.badge, { backgroundColor: t.bg }]}>
      <RNText style={[st.badgeText, { color: t.fg }]}>{label}</RNText>
    </View>
  );
}

export function Stat({ label, value, style }: { label: string; value: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[st.stat, style]}>
      <Small>{label}</Small>
      <RNText style={st.statValue} numberOfLines={1} adjustsFontSizeToFit>{value}</RNText>
    </View>
  );
}

export function Section({ title, right, children, style }: { title: string; right?: React.ReactNode; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ marginTop: S.xl }, style]}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: S.sm }}>
        <H2>{title}</H2>
        {right}
      </View>
      {children}
    </View>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[st.card, style]}>{children}</View>;
}

// ------------------------------------------------------- states
export function Loading({ style }: { style?: StyleProp<ViewStyle> }) {
  return <View style={[{ paddingVertical: 48, alignItems: "center" }, style]}><ActivityIndicator color={C.green} /></View>;
}

export function Empty({ title, text, action }: { title: string; text?: string; action?: React.ReactNode }) {
  return (
    <View style={{ paddingVertical: 48, alignItems: "center", paddingHorizontal: S.xl }}>
      <H2 style={{ textAlign: "center" }}>{title}</H2>
      {text ? <Small style={{ textAlign: "center", marginTop: 6 }}>{text}</Small> : null}
      {action ? <View style={{ marginTop: S.lg, alignSelf: "stretch" }}>{action}</View> : null}
    </View>
  );
}

export function ErrorNote({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View style={st.note}>
      <Txt style={{ color: C.redText, flex: 1 }}>{message}</Txt>
      {onRetry ? <LinkText title="Try again" onPress={onRetry} /> : null}
    </View>
  );
}

export function Note({ children, tone = "info" }: { children: React.ReactNode; tone?: Tone }) {
  return (
    <View style={[st.note, { backgroundColor: TONE[tone].bg }]}>
      <Txt style={{ color: TONE[tone].fg, flex: 1 }}>{children}</Txt>
    </View>
  );
}

export function useBottomInset() {
  return useSafeAreaInsets().bottom;
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.page },
  topRow: { height: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: S.sm },
  iconHit: { width: 36, height: 36, alignItems: "flex-start", justifyContent: "center" },
  footer: { paddingHorizontal: S.gutter, paddingTop: S.md, paddingBottom: S.md, gap: S.sm, backgroundColor: C.page },
  h1: { fontFamily: F.heavy, fontSize: 30, lineHeight: 36, color: C.ink, letterSpacing: -0.6 },
  h2: { fontFamily: F.bold, fontSize: 17, color: C.ink },
  txt: { fontFamily: F.regular, fontSize: 15, lineHeight: 21, color: C.text },
  small: { fontFamily: F.regular, fontSize: 13, lineHeight: 18, color: C.muted },
  label: { fontFamily: F.medium, fontSize: 12.5, color: C.muted },
  input: { backgroundColor: C.fill, borderRadius: R.md, paddingHorizontal: 16, minHeight: 50, fontFamily: F.regular, fontSize: 15, color: C.ink, borderWidth: 1, borderColor: "transparent" },
  inputError: { borderColor: "#F2B8B5", backgroundColor: "#FBF1F0" },
  error: { color: C.redText, marginTop: 4 },
  btn: { minHeight: 50, borderRadius: R.pill, alignItems: "center", justifyContent: "center", paddingHorizontal: 22 },
  btnSmall: { minHeight: 38, paddingHorizontal: 16 },
  btnPrimary: { backgroundColor: C.green },
  btnOutline: { backgroundColor: "#fff", borderWidth: 1, borderColor: "#D9DDD5" },
  btnGhost: { backgroundColor: "transparent", minHeight: 40 },
  btnText: { fontFamily: F.bold, fontSize: 15 },
  iconBtn: { width: 48, height: 48, borderRadius: 24, borderWidth: 1, borderColor: "#D9DDD5", backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  chip: { height: 34, paddingHorizontal: 14, borderRadius: R.pill, justifyContent: "center" },
  chipOn: { backgroundColor: C.green },
  chipText: { fontFamily: F.semibold, fontSize: 13.5, color: C.text },
  option: { flex: 1, minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: "#D9DDD5", backgroundColor: "#fff", alignItems: "center", justifyContent: "center", paddingHorizontal: 8 },
  optionOn: { borderColor: C.green, borderWidth: 1.5 },
  optionText: { fontFamily: F.semibold, fontSize: 14, color: C.text },
  row: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 14 },
  rowLine: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  rowIcon: { width: 42, height: 42, borderRadius: 21, backgroundColor: C.tint, alignItems: "center", justifyContent: "center" },
  rowTitle: { fontFamily: F.bold, fontSize: 15, color: C.ink },
  badge: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: R.pill },
  badgeText: { fontFamily: F.bold, fontSize: 11.5 },
  stat: { flex: 1, backgroundColor: C.fill, borderRadius: R.lg, paddingHorizontal: 14, paddingVertical: 14, gap: 4 },
  statValue: { fontFamily: F.heavy, fontSize: 22, color: C.ink, letterSpacing: -0.3 },
  card: { backgroundColor: C.card, borderRadius: R.lg, borderWidth: 1, borderColor: C.line, padding: S.lg },
  note: { flexDirection: "row", alignItems: "center", gap: S.sm, backgroundColor: C.redSoft, borderRadius: R.md, padding: S.md, marginVertical: S.sm },
});
