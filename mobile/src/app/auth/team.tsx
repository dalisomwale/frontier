// Admin 01 Admin sign in (the Frontier team; admin accounts are separate).
// Tablets: the herd photo beside the form. Phones: the form alone.
import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { ChevronLeft } from "lucide-react-native";
import { ApiError } from "@/lib/api";
import { useSession } from "@/lib/session";
import { Button, ErrorNote, Field, PasswordField, H1, Wash } from "@/ui/kit";
import { C, F, S } from "@/ui/theme";

export default function TeamSignIn() {
  const { signInAdmin } = useSession();
  const { width } = useWindowDimensions();
  const wide = width >= 760;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function submit() {
    setBusy(true);
    setMessage("");
    try {
      await signInAdmin(email, password);
      router.replace("/admin");
    } catch (e) {
      setMessage((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  const form = (
    <View style={{ width: "100%", maxWidth: 340, alignSelf: "center" }}>
      <Image source={require("../../../assets/logo-mark.png")} style={st.logo} accessibilityLabel="Frontier" />
      <H1 style={{ marginTop: S.xl, marginBottom: S.lg }}>Admin sign in</H1>
      {message ? <ErrorNote message={message} /> : null}
      <Field placeholder="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
      <PasswordField placeholder="Password" value={password} onChangeText={setPassword} autoComplete="password" onSubmitEditing={submit} />
      <Button title="Sign in" onPress={submit} loading={busy} style={{ marginTop: S.md }} />
    </View>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.page }} edges={["top", "bottom"]}>
      <View style={{ flex: 1, flexDirection: "row" }}>
        {wide ? (
          <View style={{ flex: 1.55, overflow: "hidden" }}>
            <Image source={require("../../../assets/herd.webp")} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityLabel="Jersey cattle on a Zambian farm" />
            <LinearGradient colors={["rgba(0,0,0,0)", "rgba(8,24,12,0.75)"]} start={{ x: 0, y: 0.45 }} end={{ x: 0, y: 1 }} style={StyleSheet.absoluteFill} />
            <Text style={st.brand}>Frontier{"\n"}Marketplace</Text>
          </View>
        ) : null}
        <View style={{ flex: 1 }}>
          <Wash />
          {router.canGoBack() ? (
            <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Back" hitSlop={10} style={{ padding: S.gutter, paddingBottom: 0 }}>
              <ChevronLeft size={24} color={C.ink} />
            </Pressable>
          ) : null}
          <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, justifyContent: "center", paddingHorizontal: S.gutter }}>
            {form}
          </KeyboardAvoidingView>
        </View>
      </View>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  logo: { width: 52, height: 52, borderRadius: 26, backgroundColor: "#fff" },
  brand: { position: "absolute", left: 40, bottom: 40, fontFamily: F.heavy, fontSize: 38, lineHeight: 42, color: "#fff" },
});
