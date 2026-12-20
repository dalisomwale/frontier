// The app's building blocks, matching the design: big gradient titles,
// filled rounded inputs, gradient pill buttons, gold pill tabs, bordered
// option boxes, list rows with a round icon, small status badges and stat cards.
import React from "react";
import {
  ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView,
  StyleProp, StyleSheet, Text as RNText, TextInput, TextInputInstance, TextInputProps, TextStyle, View, ViewStyle,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Image } from "expo-image";
import { ChevronLeft, ChevronRight, Eye, EyeOff, X } from "lucide-react-native";
import { C, F, R, S, TONE, Tone } from "./theme";
import { Grad, GradientText, Wash } from "./Gradient";
import { EmptyArt, EmptyKind } from "./Illustrations";

export { Grad, GradientText, Wash };

// ------------------------------------------------------------------ text
type TP = { children?: React.ReactNode; style?: StyleProp<TextStyle>; numberOfLines?: number; selectable?: boolean };
// Headings: Bricolage Grotesque in the green gradient. center: for the
// centred screens (Payment received, Check your phone).
export const H1 = ({ children, style, numberOfLines, center }: TP & { center?: boolean }) => (
  <View style={center ? { alignItems: "center" } : undefined}>
    <GradientText header numberOfLines={numberOfLines} style={[st.h1, center && { textAlign: "center" }, style]}>{children}</GradientText>
  </View>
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
      {title ? <H1 style={{ marginTop: back || right ? S.md : S.xxl + S.xl }}>{title}</H1> : null}
      {subtitle ? <Small style={{ marginTop: 2 }}>{subtitle}</Small> : null}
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
      <Wash />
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

// A password with an eye button to show or hide what's typed.
export const PasswordField = React.forwardRef<TextInputInstance, FieldProps>(function PasswordField({ error, label, style, box, ...rest }, ref) {
  const [shown, setShown] = React.useState(false);
  return (
    <View style={[{ marginBottom: S.sm }, box]}>
      {label ? <Label style={{ marginBottom: 6 }}>{label}</Label> : null}
      <View>
        <TextInput
          ref={ref}
          placeholderTextColor={C.faint}
          accessibilityLabel={label || (rest.placeholder as string)}
          autoCapitalize="none"
          autoCorrect={false}
          {...rest}
          secureTextEntry={!shown}
          style={[st.input, { paddingRight: 52 }, error ? st.inputError : null, style]}
        />
        <Pressable
          onPress={() => setShown((v) => !v)}
          style={st.eye}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={shown ? "Hide password" : "Show password"}
        >
          {shown ? <EyeOff size={19} color={C.muted} /> : <Eye size={19} color={C.muted} />}
        </Pressable>
      </View>
      {error ? <Small style={st.error}>{error}</Small> : null}
    </View>
  );
});

// A Zambian phone number: +260 shown in front; 0977…, 977… or +260 977…
// all work (normalPhone turns them into 0977…).
export const normalPhone = (v: string) => {
  const d = v.replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("260")) return `0${d.slice(3)}`;
  if (d.length === 9) return `0${d}`;
  return d;
};
export const PhoneField = React.forwardRef<TextInputInstance, FieldProps>(function PhoneField({ error, label, style, box, ...rest }, ref) {
  return (
    <View style={[{ marginBottom: S.sm }, box]}>
      {label ? <Label style={{ marginBottom: 6 }}>{label}</Label> : null}
      <View style={[st.phone, error ? st.inputError : null]}>
        <View style={st.cc}><RNText style={st.ccText}>+260</RNText></View>
        <TextInput
          ref={ref}
          placeholderTextColor={C.faint}
          accessibilityLabel={label || (rest.placeholder as string) || "Phone number"}
          keyboardType="phone-pad"
          autoComplete="tel"
          textContentType="telephoneNumber"
          {...rest}
          style={[st.phoneInput, style]}
        />
      </View>
      {error ? <Small style={st.error}>{error}</Small> : null}
    </View>
  );
});

// A yes/no question over the screen (Alert doesn't show buttons on the web).
export function Confirm({ open, title, text, yes, no = "Cancel", danger, busy, onYes, onNo }: {
  open: boolean; title: string; text?: string; yes: string; no?: string; danger?: boolean; busy?: boolean; onYes: () => void; onNo: () => void;
}) {
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onNo}>
      <Pressable style={st.scrim} onPress={onNo} accessibilityLabel={no}>
        <Pressable style={st.dialog} onPress={() => null} accessibilityViewIsModal>
          <RNText style={st.dialogTitle} accessibilityRole="header">{title}</RNText>
          {text ? <Small style={{ textAlign: "center", marginTop: 6, lineHeight: 20 }}>{text}</Small> : null}
          <View style={{ flexDirection: "row", gap: S.sm, marginTop: S.xl }}>
            <Button title={no} variant="outline" onPress={onNo} style={{ flex: 1 }} />
            <Button title={yes} onPress={onYes} loading={busy} variant={danger ? "danger" : "primary"} style={{ flex: 1 }} />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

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
  const primary = variant === "primary";
  const look = primary ? null : variant === "outline" ? st.btnOutline : variant === "danger" ? st.btnDanger : st.btnGhost;
  const color = primary || variant === "danger" ? "#fff" : variant === "ghost" ? C.muted : C.ink;
  const inner = loading ? <ActivityIndicator color={color} /> : (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      {icon}
      <RNText style={[st.btnText, small && { fontSize: 13 }, { color }]}>{title}</RNText>
    </View>
  );
  return (
    <Pressable
      onPress={off ? undefined : onPress}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      style={({ pressed }) => [st.btnWrap, (pressed && !off) && { opacity: 0.88 }, off && { opacity: 0.55 }, style]}
    >
      {primary ? (
        <Grad name="button" style={[st.btn, small && st.btnSmall]}>{inner}</Grad>
      ) : (
        <View style={[st.btn, small && st.btnSmall, look]}>{inner}</View>
      )}
    </Pressable>
  );
}

export function IconButton({ onPress, label, children, filled, style }: { onPress?: () => void; label: string; children: React.ReactNode; filled?: boolean; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={6}
      style={({ pressed }) => [st.iconBtn, filled && { borderWidth: 0, overflow: "hidden" }, pressed && { opacity: 0.8 }, style]}>
      {filled ? <Grad name="button" diagonal style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]}>{children}</Grad> : children}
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
          <Pressable key={k} onPress={() => onChange(k)} accessibilityRole="tab" accessibilityState={{ selected: on }} style={st.chipWrap}>
            {on ? <Grad name="gold" style={StyleSheet.absoluteFill} /> : null}
            <View style={st.chip}><RNText style={[st.chipText, on && st.chipTextOn]}>{label}</RNText></View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

// Choices as words in a row, split by thin lines, with a green line under
// the chosen one (Delivery / Self collection, Airtel / MTN / Card).
export function UnderlineTabs<T extends string>({ options, value, onChange, label }: { options: [T, string, React.ReactNode?][]; value: T | null; onChange: (v: T) => void; label?: string }) {
  return (
    <View style={st.uTabs} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map(([k, text, icon], i) => {
        const on = k === value;
        return (
          <React.Fragment key={k}>
            {i > 0 ? <View style={st.uSep} /> : null}
            <Pressable onPress={() => onChange(k)} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={text} style={({ pressed }) => [st.uTab, pressed && { opacity: 0.7 }]}>
              <View style={st.uInner}>
                {icon || null}
                <RNText style={[st.uText, on && st.uTextOn]} numberOfLines={1}>{text}</RNText>
              </View>
              <View style={[st.uLine, on && st.uLineOn]} />
            </Pressable>
          </React.Fragment>
        );
      })}
    </View>
  );
}

// Bordered boxes in a row (Deliver / Collect, Airtel / MTN / Card, Missing / Injured / Other).
// An option can carry an icon: it shows above the words, in a taller box.
export function Options<T extends string>({ options, value, onChange }: { options: [T, string, React.ReactNode?][]; value: T | null; onChange: (v: T) => void }) {
  return (
    <View style={{ flexDirection: "row", gap: 8 }}>
      {options.map(([k, label, icon]) => {
        const on = k === value;
        return (
          <Pressable key={k} onPress={() => onChange(k)} accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ selected: on }}
            style={[st.option, icon ? st.optionTall : null, on && st.optionOn]}>
            {on ? <Grad name="gold" style={StyleSheet.absoluteFill} /> : null}
            {icon ? <View style={{ marginBottom: 6 }}>{icon}</View> : null}
            <RNText style={[st.optionText, on && { color: C.greenDark }]} numberOfLines={2}>{label}</RNText>
          </Pressable>
        );
      })}
    </View>
  );
}

// − 3 + : a number changed with two big buttons (how many were handed over).
export function Stepper({ value, onChange, min = 0, max, label }: { value: number; onChange: (v: number) => void; min?: number; max?: number; label: string }) {
  const down = value > min;
  const up = max == null || value < max;
  return (
    <View style={st.stepper} accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ now: value, min, max }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(e) => (e.nativeEvent.actionName === "increment" ? up && onChange(value + 1) : down && onChange(value - 1))}>
      <Pressable onPress={() => down && onChange(value - 1)} style={[st.stepBtn, !down && { opacity: 0.35 }]} accessibilityRole="button" accessibilityLabel={`One less ${label}`} hitSlop={6}>
        <RNText style={st.stepSign}>−</RNText>
      </Pressable>
      <RNText style={st.stepValue}>{value}</RNText>
      <Pressable onPress={() => up && onChange(value + 1)} style={[st.stepBtn, !up && { opacity: 0.35 }]} accessibilityRole="button" accessibilityLabel={`One more ${label}`} hitSlop={6}>
        <RNText style={st.stepSign}>+</RNText>
      </Pressable>
    </View>
  );
}

// A short code typed into big separate boxes (the customer's delivery code).
export function CodeBoxes({ value, onChange, length = 4, error, label }: { value: string; onChange: (v: string) => void; length?: number; error?: string; label: string }) {
  const input = React.useRef<TextInputInstance>(null);
  return (
    <View>
      <Pressable onPress={() => input.current?.focus()} style={{ flexDirection: "row", gap: 10, justifyContent: "center" }} accessible={false}>
        {Array.from({ length }, (_, i) => (
          <View key={i} style={[st.codeBox, value.length === i && st.codeBoxOn, error ? st.inputError : null]}>
            <RNText style={st.codeDigit}>{value[i] || ""}</RNText>
          </View>
        ))}
      </Pressable>
      <TextInput ref={input} value={value} onChangeText={(t) => onChange(t.replace(/\D/g, "").slice(0, length))} keyboardType="number-pad"
        maxLength={length} accessibilityLabel={label} style={st.codeHidden} caretHidden autoComplete="one-time-code" textContentType="oneTimeCode" />
      {error ? <Small style={[st.error, { textAlign: "center" }]}>{error}</Small> : null}
    </View>
  );
}

// Where a job is: a row of round icons with a word under each; done ones
// green, the current one gold.
export function StepBar({ steps, current }: { steps: { label: string; icon: (color: string) => React.ReactNode }[]; current: number }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-start" }} accessibilityRole="progressbar"
      accessibilityLabel={`Step ${Math.min(current + 1, steps.length)} of ${steps.length}: ${steps[Math.min(current, steps.length - 1)].label}`}>
      {steps.map((s, i) => {
        const done = i < current;
        const now = i === current;
        return (
          <React.Fragment key={s.label}>
            {i ? <View style={[st.stepLine, (done || now) && { backgroundColor: C.green }]} /> : null}
            <View style={{ alignItems: "center", width: 64 }}>
              {now ? (
                <Grad name="gold" diagonal style={st.stepDot}>{s.icon(C.greenDark)}</Grad>
              ) : (
                <View style={[st.stepDot, { backgroundColor: done ? C.green : C.fill }]}>{s.icon(done ? "#fff" : C.faint)}</View>
              )}
              <RNText style={[st.stepLabel, (done || now) && { color: C.ink }]} numberOfLines={1}>{s.label}</RNText>
            </View>
          </React.Fragment>
        );
      })}
    </View>
  );
}

// A small grey chip with an icon: "2 head of cattle", "45 km", "Medium truck".
export function Chip({ icon, text }: { icon?: React.ReactNode; text: string }) {
  return (
    <View style={st.infoChip}>
      {icon}
      <RNText style={st.infoChipText} numberOfLines={1}>{text}</RNText>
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
  subLines?: number;
};
export function Row({ title, subtitle, icon, image, right, chevron, onPress, last, danger, subLines = 2 }: RowProps) {
  const inner = (
    <View style={[st.row, !last && st.rowLine]}>
      {image !== undefined ? <Thumb uri={image} size={46} /> : icon ? <View style={st.rowIcon}>{icon}</View> : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <RNText numberOfLines={1} style={[st.rowTitle, danger && { color: C.orange }]}>{title}</RNText>
        {subtitle ? <Small numberOfLines={subLines} style={{ marginTop: 1 }}>{subtitle}</Small> : null}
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

// dark: the first, highlighted card ("You earn", "Sales this month").
// onPress: the card opens what it counts (a small arrow shows it can).
export function Stat({ label, value, style, dark, onPress }: { label: string; value: string; style?: StyleProp<ViewStyle>; dark?: boolean; onPress?: () => void }) {
  const body = (
    <>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
        <RNText style={[st.statLabel, { flex: 1 }, dark && { color: "rgba(255,255,255,0.85)" }]} numberOfLines={1}>{label}</RNText>
        {onPress ? <ChevronRight size={15} color={dark ? "#fff" : C.faint} /> : null}
      </View>
      <RNText style={[st.statValue, dark && { color: "#fff" }]} numberOfLines={1} adjustsFontSizeToFit>{value}</RNText>
    </>
  );
  const card = dark ? (
    <Grad name="button" diagonal style={[st.stat, { backgroundColor: undefined }, !onPress && style]}>{body}</Grad>
  ) : <View style={[st.stat, !onPress && style]}>{body}</View>;
  return onPress ? (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${label}: ${value}`} style={({ pressed }) => [{ flex: 1 }, pressed && { opacity: 0.85 }, style]}>{card}</Pressable>
  ) : card;
}

// The big round icon on "Check your phone", "Confirm your email",
// "We're reviewing you" (gold), "Payment received" / "Delivered" (green)
// and "Unsubscribe?" (grey).
export function HeroIcon({ children, tone = "gold", size = 98 }: { children: React.ReactNode; tone?: "gold" | "green" | "grey" | "red"; size?: number }) {
  const box = { width: size, height: size, borderRadius: size / 2, alignItems: "center" as const, justifyContent: "center" as const, overflow: "hidden" as const };
  if (tone === "gold" || tone === "green") {
    return <Grad name={tone === "gold" ? "gold" : "button"} diagonal style={[box, { alignSelf: "center" }]}>{children}</Grad>;
  }
  return <View style={[box, { alignSelf: "center", backgroundColor: tone === "red" ? C.redSoft : C.fill }]}>{children}</View>;
}

// On / off switch, green gradient when on.
export function Toggle({ value, onChange, label, disabled }: { value: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <Pressable
      onPress={disabled ? undefined : () => onChange(!value)}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled: !!disabled }}
      hitSlop={8}
      style={[st.track, !value && { backgroundColor: C.trackOff }, disabled && { opacity: 0.5 }]}
    >
      {value ? <Grad name="button" style={StyleSheet.absoluteFill} /> : null}
      <View style={[st.knob, value ? { right: 3 } : { left: 3 }]} />
    </Pressable>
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

// An empty screen: a cartoon picture, what's missing, and what to do.
export function Empty({ title, text, action, art = "box", small }: { title: string; text?: string; action?: React.ReactNode; art?: EmptyKind | null; small?: boolean }) {
  return (
    <View style={{ paddingVertical: small ? S.lg : 36, alignItems: "center", paddingHorizontal: S.xl }}>
      {art ? <View style={{ marginBottom: S.md }}><EmptyArt kind={art} width={small ? 110 : 150} /></View> : null}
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
  uTabs: { flexDirection: "row", alignItems: "center", borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
  uTab: { flex: 1, alignItems: "center", paddingTop: 10 },
  uInner: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 26, paddingHorizontal: 4 },
  uText: { fontFamily: F.medium, fontSize: 14, color: C.muted },
  uTextOn: { fontFamily: F.bold, color: C.ink },
  uLine: { height: 3, borderRadius: 2, alignSelf: "stretch", marginHorizontal: 14, marginTop: 9, backgroundColor: "transparent" },
  uLineOn: { backgroundColor: C.green },
  uSep: { width: StyleSheet.hairlineWidth, height: 22, backgroundColor: C.faint },
  screen: { flex: 1, backgroundColor: C.page },
  topRow: { height: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: S.sm },
  iconHit: { width: 36, height: 36, alignItems: "flex-start", justifyContent: "center" },
  footer: { paddingHorizontal: S.gutter, paddingTop: S.md, paddingBottom: S.md, gap: S.sm, backgroundColor: C.page },
  h1: { fontFamily: F.heavy, fontSize: 36, lineHeight: 42, color: C.greenDark, letterSpacing: -0.2 },
  h2: { fontFamily: F.heavy, fontSize: 20, color: C.ink, letterSpacing: -0.1 },
  txt: { fontFamily: F.regular, fontSize: 15, lineHeight: 21, color: C.text },
  small: { fontFamily: F.regular, fontSize: 13, lineHeight: 18, color: C.muted },
  label: { fontFamily: F.semibold, fontSize: 12.5, color: C.muted },
  input: { backgroundColor: C.fill, borderRadius: R.md, paddingHorizontal: 16, minHeight: 54, fontFamily: F.regular, fontSize: 15, color: C.ink, borderWidth: 1, borderColor: "transparent" },
  inputError: { borderColor: "#F2B8B5", backgroundColor: "#FBF1F0" },
  phone: { flexDirection: "row", alignItems: "center", backgroundColor: C.fill, borderRadius: R.md, minHeight: 54, borderWidth: 1, borderColor: "transparent", paddingLeft: 6 },
  cc: { backgroundColor: "#fff", borderRadius: 10, paddingHorizontal: 10, height: 40, justifyContent: "center" },
  ccText: { fontFamily: F.semibold, fontSize: 14.5, color: C.ink },
  phoneInput: { flex: 1, paddingHorizontal: 12, minHeight: 52, fontFamily: F.regular, fontSize: 15, color: C.ink },
  eye: { position: "absolute", right: 6, top: 0, bottom: 0, width: 44, alignItems: "center", justifyContent: "center" },
  scrim: { flex: 1, backgroundColor: "rgba(15,26,18,0.45)", alignItems: "center", justifyContent: "center", padding: S.gutter },
  dialog: { width: "100%", maxWidth: 360, backgroundColor: "#fff", borderRadius: 24, padding: S.xl, paddingTop: S.xxl },
  dialogTitle: { fontFamily: F.heavy, fontSize: 20, color: C.ink, textAlign: "center" },
  error: { color: C.redText, marginTop: 4 },
  btnWrap: { borderRadius: R.pill, overflow: "hidden" },
  btn: { minHeight: 56, borderRadius: R.pill, alignItems: "center", justifyContent: "center", paddingHorizontal: 22 },
  btnSmall: { minHeight: 40, paddingHorizontal: 16 },
  btnOutline: { backgroundColor: C.fill },
  btnGhost: { backgroundColor: "transparent", minHeight: 40 },
  btnDanger: { backgroundColor: C.orange },
  btnText: { fontFamily: F.bold, fontSize: 15 },
  iconBtn: { width: 56, height: 56, borderRadius: 28, backgroundColor: C.fill, alignItems: "center", justifyContent: "center" },
  chipWrap: { borderRadius: R.pill, overflow: "hidden" },
  chip: { height: 36, paddingHorizontal: 14, justifyContent: "center" },
  chipText: { fontFamily: F.semibold, fontSize: 14, color: C.greyText },
  chipTextOn: { color: C.ink },
  option: { flex: 1, minHeight: 52, borderRadius: 14, backgroundColor: C.fill, alignItems: "center", justifyContent: "center", paddingHorizontal: 8, overflow: "hidden" },
  optionOn: { borderWidth: 0 },
  optionText: { fontFamily: F.semibold, fontSize: 14.5, color: C.ink, textAlign: "center" },
  optionTall: { minHeight: 84, paddingVertical: 12 },
  stepper: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: C.fill, borderRadius: R.pill, padding: 5 },
  stepBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  stepSign: { fontFamily: F.bold, fontSize: 24, color: C.green, lineHeight: 28 },
  stepValue: { minWidth: 40, textAlign: "center", fontFamily: F.heavy, fontSize: 22, color: C.ink },
  codeBox: { width: 60, height: 68, borderRadius: 16, backgroundColor: C.fill, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "transparent" },
  codeBoxOn: { borderColor: C.green, backgroundColor: "#fff" },
  codeDigit: { fontFamily: F.heavy, fontSize: 30, color: C.ink },
  codeHidden: { position: "absolute", width: 1, height: 1, opacity: 0 },
  stepLine: { flex: 1, height: 3, borderRadius: 2, backgroundColor: C.fill, marginTop: 21 },
  stepDot: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  stepLabel: { marginTop: 6, fontFamily: F.semibold, fontSize: 12, color: C.faint },
  infoChip: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: C.fill, borderRadius: R.pill, paddingHorizontal: 11, paddingVertical: 7, maxWidth: "100%" },
  infoChipText: { fontFamily: F.semibold, fontSize: 13, color: C.text },
  row: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 16 },
  rowLine: { borderBottomWidth: 1, borderBottomColor: C.line },
  rowIcon: { width: 46, height: 46, borderRadius: 23, backgroundColor: C.tint, alignItems: "center", justifyContent: "center" },
  rowTitle: { fontFamily: F.semibold, fontSize: 15, color: C.ink },
  badge: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: R.pill },
  badgeText: { fontFamily: F.bold, fontSize: 11.5 },
  stat: { flex: 1, backgroundColor: C.fill, borderRadius: R.lg, paddingHorizontal: 16, paddingVertical: 16, gap: 4, overflow: "hidden" },
  statLabel: { fontFamily: F.medium, fontSize: 12.5, color: C.muted },
  statValue: { fontFamily: F.heavy, fontSize: 24, color: C.ink, letterSpacing: -0.2 },
  track: { width: 46, height: 28, borderRadius: 14, overflow: "hidden", justifyContent: "center" },
  knob: { position: "absolute", width: 22, height: 22, borderRadius: 11, backgroundColor: "#fff", shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 2, shadowOffset: { width: 0, height: 1 }, elevation: 2 },
  card: { backgroundColor: C.card, borderRadius: R.lg, borderWidth: 1, borderColor: C.line, padding: S.lg },
  note: { flexDirection: "row", alignItems: "center", gap: S.sm, backgroundColor: C.redSoft, borderRadius: R.md, padding: S.md, marginVertical: S.sm },
});
