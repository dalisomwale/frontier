// 01 Sign in: one screen for buyers, sellers and transporters (drivers sign
// in with their phone number and code).
import { useRef, useState } from "react";
import { TextInput, TextInputInstance, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Image } from "expo-image";
import { ApiError } from "@/lib/api";
import { useSession } from "@/lib/session";
import { Button, ErrorNote, Field, H1, LinkText, Screen } from "@/ui/kit";
import { S } from "@/ui/theme";

const HOME = { buyer: "/shop", seller: "/seller", transport: "/transport", admin: "/admin" } as const;

export default function SignIn() {
  const { next } = useLocalSearchParams<{ next?: string }>();
  const { signIn } = useSession();
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const pw = useRef<TextInputInstance>(null);

  async function submit() {
    setBusy(true);
    setErrors({});
    setMessage("");
    try {
      const roles = await signIn(login, password);
      // Back to what they were doing (checkout, an order), or their home.
      if (next && roles.includes("buyer")) router.replace(next as any);
      else router.replace(HOME[(["transport", "seller", "buyer"] as const).find((r) => roles.includes(r)) || "buyer"]);
    } catch (e) {
      const err = e as ApiError;
      setErrors(err.errors || {});
      if (!err.errors || !Object.keys(err.errors).length) setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen
      back={router.canGoBack() ? "back" : false}
      footer={
        <>
          <Button title="Sign in" onPress={submit} loading={busy} />
          <View style={{ alignItems: "center", paddingVertical: 6 }}>
            <LinkText title="Create account" onPress={() => router.push({ pathname: "/auth/create-account", params: next ? { next } : {} })} />
          </View>
        </>
      }
    >
      <Image source={require("../../../assets/logo-mark.png")} style={{ width: 52, height: 52, borderRadius: 26, marginTop: S.xl }} accessibilityLabel="Frontier" />
      <H1 style={{ marginTop: S.lg, marginBottom: S.xl }}>Welcome back</H1>
      {message ? <ErrorNote message={message} /> : null}
      <Field
        placeholder="Email or phone"
        value={login}
        onChangeText={setLogin}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        textContentType="username"
        autoComplete="username"
        returnKeyType="next"
        onSubmitEditing={() => pw.current?.focus()}
        error={errors.login || errors.email || errors.phone}
      />
      <Field
        ref={pw}
        placeholder="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        textContentType="password"
        autoComplete="password"
        returnKeyType="go"
        onSubmitEditing={submit}
        error={errors.password}
      />
      <View style={{ alignItems: "flex-end", marginTop: 4 }}>
        <LinkText title="Forgot password?" onPress={() => router.push({ pathname: "/auth/reset", params: login.includes("@") ? { email: login.trim() } : {} })} />
      </View>
      <View style={{ alignItems: "center", marginTop: 48 }}>
        <LinkText title="Frontier team sign in" tone="muted" onPress={() => router.push("/auth/team")} />
      </View>
    </Screen>
  );
}
