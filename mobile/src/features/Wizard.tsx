// The frame of each sign-up step: back, a progress bar ("3 of 6"), an
// illustration, one question, and Continue at the bottom. Each step slides
// in as it opens, so sign-up feels like the Get Started slides.
import React, { useEffect, useState } from "react";
import { Animated, Easing, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { ChevronLeft } from "lucide-react-native";
import { Button } from "@/ui/kit";
import { Wash } from "@/ui/Gradient";
import { C, F, R, S } from "@/ui/theme";

type Props = {
  step: number; // 1-based; 0 hides the progress (choosing an account type)
  total: number;
  onBack?: () => void;
  art?: React.ReactNode;
  title: string;
  text?: string;
  action: string;
  onAction: () => void;
  busy?: boolean;
  disabled?: boolean;
  below?: React.ReactNode;
  children?: React.ReactNode;
};

export default function Wizard({ step, total, onBack, art, title, text, action, onAction, busy, disabled, below, children }: Props) {
  const back = onBack || (() => (router.canGoBack() ? router.back() : router.replace("/")));
  const [bar] = useState(() => new Animated.Value(step / Math.max(total, 1)));
  useEffect(() => {
    Animated.timing(bar, { toValue: step / Math.max(total, 1), duration: 380, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [bar, step, total]);

  return (
    <SafeAreaView style={st.page} edges={["top", "bottom"]}>
      <Wash />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={st.top}>
          <Pressable onPress={back} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back" style={st.back}>
            <ChevronLeft size={24} color={C.ink} />
          </Pressable>
          {step > 0 ? (
            <>
              <View style={st.track} accessibilityLabel={`Step ${step} of ${total}`}>
                <Animated.View style={[st.fill, { transform: [{ scaleX: bar }] }]} />
              </View>
              <Text style={st.count}>{step}/{total}</Text>
            </>
          ) : <View style={{ flex: 1 }} />}
        </View>
        <ScrollView contentContainerStyle={st.body} keyboardShouldPersistTaps="handled">
          <Rise key={`${step}:${title}`}>
            {art ? <View style={st.art}>{art}</View> : null}
            <Text style={st.title} accessibilityRole="header">{title}</Text>
            {text ? <Text style={st.text}>{text}</Text> : null}
            <View style={{ marginTop: S.xl }}>{children}</View>
          </Rise>
        </ScrollView>
        <View style={st.footer}>
          <Button title={action} onPress={onAction} loading={busy} disabled={disabled} />
          {below}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// Slides each step in from the right as it opens.
function Rise({ children }: { children: React.ReactNode }) {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: 360, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [v]);
  return (
    <Animated.View style={{ opacity: v, transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [36, 0] }) }] }}>
      {children}
    </Animated.View>
  );
}

// A big choice card (account type, company or owner-driver).
export function ChoiceCard({ title, text, icon, on, onPress }: { title: string; text: string; icon: React.ReactNode; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ selected: on }} style={[st.choice, on && st.choiceOn]}>
      <View style={[st.choiceIcon, on && { backgroundColor: "#fff" }]}>{icon}</View>
      <View style={{ flex: 1 }}>
        <Text style={st.choiceTitle}>{title}</Text>
        <Text style={st.choiceText}>{text}</Text>
      </View>
      <View style={[st.radio, on && st.radioOn]}>{on ? <View style={st.radioDot} /> : null}</View>
    </Pressable>
  );
}

const st = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.page },
  top: { flexDirection: "row", alignItems: "center", gap: S.md, paddingHorizontal: S.lg, height: 52 },
  back: { width: 40, height: 40, alignItems: "center", justifyContent: "center", marginLeft: -6 },
  track: { flex: 1, height: 6, borderRadius: 3, backgroundColor: C.fill, overflow: "hidden" },
  fill: { width: "100%", height: "100%", borderRadius: 3, backgroundColor: C.green, transformOrigin: "left" },
  count: { fontFamily: F.semibold, fontSize: 13, color: C.muted, minWidth: 30, textAlign: "right" },
  body: { paddingHorizontal: S.gutter, paddingBottom: S.xxl },
  art: { alignItems: "center", marginTop: S.md, marginBottom: S.lg },
  title: { fontFamily: F.heavy, fontSize: 28, lineHeight: 33, color: C.ink, letterSpacing: -0.3 },
  text: { fontFamily: F.regular, fontSize: 15, lineHeight: 22, color: C.muted, marginTop: S.sm },
  footer: { paddingHorizontal: S.gutter, paddingTop: S.sm, paddingBottom: S.md, gap: 4 },
  choice: { flexDirection: "row", alignItems: "center", gap: S.md, backgroundColor: "#fff", borderWidth: 1.5, borderColor: C.border, borderRadius: R.lg + 4, padding: S.lg, marginBottom: S.md },
  choiceOn: { borderColor: C.green, backgroundColor: "#F3FAEC" },
  choiceIcon: { width: 54, height: 54, borderRadius: 27, backgroundColor: C.fill, alignItems: "center", justifyContent: "center" },
  choiceTitle: { fontFamily: F.bold, fontSize: 16.5, color: C.ink },
  choiceText: { fontFamily: F.regular, fontSize: 13.5, lineHeight: 19, color: C.muted, marginTop: 2 },
  radio: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: C.border, alignItems: "center", justifyContent: "center" },
  radioOn: { borderColor: C.green },
  radioDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: C.green },
});
