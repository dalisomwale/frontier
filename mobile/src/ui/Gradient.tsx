// The design's gradients: Grad paints a box (buttons, gold chips, "You earn"
// cards), GradientText paints heading text, Wash is the soft green at the
// top of every screen.
import React from "react";
import { Platform, StyleProp, StyleSheet, Text, TextStyle, View, ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import MaskedViewBase from "@react-native-masked-view/masked-view";
import { G } from "./theme";

// Its class typings predate React 19.
const MaskedView = MaskedViewBase as unknown as React.ComponentType<any>;

export type GradName = keyof typeof G;

export function Grad({ name, style, children, vertical, diagonal }: {
  name: GradName; style?: StyleProp<ViewStyle>; children?: React.ReactNode; vertical?: boolean; diagonal?: boolean;
}) {
  const end = vertical ? { x: 0, y: 1 } : diagonal ? { x: 1, y: 1 } : { x: 1, y: 0.35 };
  return (
    <LinearGradient colors={G[name] as unknown as [string, string]} start={{ x: 0, y: 0 }} end={end} style={style}>
      {children}
    </LinearGradient>
  );
}

// Fills the space behind a screen's top area; content sits on top.
export function Wash({ height = 440 }: { height?: number }) {
  return (
    <LinearGradient
      pointerEvents="none"
      colors={G.wash as unknown as [string, string]}
      start={{ x: 0, y: 0 }}
      end={{ x: 0, y: 1 }}
      style={[StyleSheet.absoluteFill, { height, bottom: undefined }]}
    />
  );
}

type GTProps = { children: React.ReactNode; style?: StyleProp<TextStyle>; numberOfLines?: number; colors?: readonly string[]; header?: boolean };

export function GradientText({ children, style, numberOfLines, colors = G.title, header }: GTProps) {
  const role = header ? ("header" as const) : undefined;
  if (Platform.OS === "web") {
    const css = {
      backgroundImage: `linear-gradient(90deg, ${colors.join(", ")})`,
      backgroundClip: "text",
      WebkitBackgroundClip: "text",
      color: "transparent",
      WebkitTextFillColor: "transparent",
    } as unknown as TextStyle;
    return (
      <View style={{ alignSelf: "flex-start", maxWidth: "100%" }}>
        <Text accessibilityRole={role} numberOfLines={numberOfLines} style={[style, css]}>{children}</Text>
      </View>
    );
  }
  return (
    <MaskedView
      style={{ alignSelf: "flex-start", maxWidth: "100%" }}
      maskElement={<Text numberOfLines={numberOfLines} style={[style, { color: "#000" }]}>{children}</Text>}
    >
      <LinearGradient colors={colors as unknown as [string, string]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
        <Text accessibilityRole={role} numberOfLines={numberOfLines} style={[style, { opacity: 0 }]}>{children}</Text>
      </LinearGradient>
    </MaskedView>
  );
}
