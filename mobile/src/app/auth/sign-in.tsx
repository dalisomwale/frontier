// 01 Sign in: first tap who you are (customer, seller or driver; a
// transport company signs in as Driver too), then phone number and password
// (a company driver's first password is the code their company gave them).
import { useRef, useState } from "react";
import { TextInputInstance, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Image } from "expo-image";
import { ApiError, Role } from "@/lib/api";
import { useSession } from "@/lib/session";
import { ShoppingBasket, Store, Truck } from "lucide-react-native";
import { Button, ErrorNote, H1, Label, LinkText, normalPhone, Options, PasswordField, PhoneField, Screen, Small } from "@/ui/kit";
import { Spot } from "@/ui/Illustrations";
import { C, S } from "@/ui/theme";

type Who = "buyer" | "seller" | "transport";
const WHO: [Who, string, React.ReactNode][] = [
  ["buyer", "Customer", <ShoppingBasket key="b" size={24} color={C.green} />],
  ["seller", "Seller", <Store key="s" size={24} color={C.green} />],
  ["transport", "Driver", <Truck key="t" size={24} color={C.green} />],
];

const HOME = { buyer: "/shop", seller: "/seller", transport: "/transport", admin: "/admin" } as const;

export default function SignIn() {
  const { next } = useLocalSearchParams<{ next?: string }>();
  const { signIn } = useSession();
  const [who, setWho] = useState<Who>("buyer");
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
      const roles = await signIn(login.trim() ? normalPhone(login) : "", password, who as Role);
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
          <View style={{ flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 6, paddingVertical: 8 }}>
            <Small>New to Frontier?</Small>
            <LinkText title="Create an account" onPress={() => router.push({ pathname: "/auth/create-account", params: next ? { next } : {} })} />
          </View>
        </>
      }
    >
      <View style={{ alignItems: "center", marginTop: S.md }}>
        <Spot size={132} icon={<Image source={require("../../../assets/logo-mark.png")} style={{ width: 46, height: 46 }} accessibilityLabel="Frontier" />} />
      </View>
      <H1 style={{ marginTop: S.lg }}>You’re welcome</H1>
      <Small style={{ marginTop: 4, marginBottom: S.lg }}>Sign in with your phone number and password.</Small>
      {message ? <ErrorNote message={message} /> : null}
      <Label style={{ marginBottom: 8 }}>I am a</Label>
      <Options options={WHO} value={who} onChange={(v) => { setWho(v); setMessage(""); setErrors({}); }} />
      <View style={{ height: S.lg }} />
      <PhoneField
        placeholder="977 123 456"
        value={login}
        onChangeText={setLogin}
        returnKeyType="next"
        onSubmitEditing={() => pw.current?.focus()}
        error={errors.login || errors.phone}
      />
      <PasswordField
        ref={pw}
        placeholder="Password"
        value={password}
        onChangeText={setPassword}
        textContentType="password"
        autoComplete="password"
        returnKeyType="go"
        onSubmitEditing={submit}
        error={errors.password}
      />
      <View style={{ alignItems: "flex-end", marginTop: 4 }}>
        <LinkText title="Forgot password?" onPress={() => router.push("/auth/reset")} />
      </View>
    </Screen>
  );
}
