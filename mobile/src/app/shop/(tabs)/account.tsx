// 11 Account: name and email, Your details, Change password, Notifications,
// Help and policies, Sign out. Not signed in: sign in or create an account.
import { router } from "expo-router";
import { View } from "react-native";
import { Bell, FileText, Heart, Lock, Mail, User } from "lucide-react-native";
import { useSession } from "@/lib/session";
import { SwitchAccounts } from "@/features/common";
import { Button, H1, LinkText, Row, Screen, Small } from "@/ui/kit";
import { C, S } from "@/ui/theme";

export default function Account() {
  const { accounts, signOut } = useSession();
  const me = accounts.buyer;

  if (!me) return (
    <Screen tabs title="Account" subtitle="Sign in to buy, follow your orders and confirm deliveries.">
      <View style={{ gap: S.sm, marginTop: S.lg }}>
        <Button title="Sign in" onPress={() => router.push("/auth/sign-in")} />
        <Button title="Create account" variant="outline" onPress={() => router.push("/auth/create-account")} />
      </View>
      <View style={{ marginTop: S.xl }}>
        <Row icon={<Heart size={18} color={C.green} />} title="Saved" chevron onPress={() => router.push("/shop/saved")} />
        <Row icon={<FileText size={18} color={C.green} />} title="Help and policies" chevron last onPress={() => router.push("/shop/help")} />
      </View>
      <SwitchAccounts current="buyer" />
    </Screen>
  );

  return (
    <Screen tabs>
      <H1 style={{ marginTop: S.xxl + S.xl }}>{me.full_name}</H1>
      <Small style={{ marginTop: 2, marginBottom: S.lg }}>{me.email}</Small>
      {me.verified === false ? <Row icon={<Mail size={18} color={C.orange} />} title="Confirm your email" subtitle="Tap to send the link again" chevron onPress={() => router.push("/shop/confirm-email")} /> : null}
      <Row icon={<User size={18} color={C.green} />} title="Your details" chevron onPress={() => router.push("/shop/details")} />
      <Row icon={<Lock size={18} color={C.green} />} title="Change password" chevron onPress={() => router.push("/shop/password")} />
      <Row icon={<Bell size={18} color={C.green} />} title="Notifications" chevron onPress={() => router.push("/shop/notifications")} />
      <Row icon={<Heart size={18} color={C.green} />} title="Saved" chevron onPress={() => router.push("/shop/saved")} />
      <Row icon={<FileText size={18} color={C.green} />} title="Help and policies" chevron last onPress={() => router.push("/shop/help")} />
      <SwitchAccounts current="buyer" />
      <View style={{ marginTop: S.xl, alignItems: "flex-start" }}>
        <LinkText title="Sign out" tone="orange" onPress={async () => { await signOut("buyer"); router.replace("/shop"); }} />
      </View>
    </Screen>
  );
}
