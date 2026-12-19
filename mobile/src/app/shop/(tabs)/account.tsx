// 11 Profile: who they are (with a pencil to edit), Change password, Help
// and policies, Sign out (after a check). Not signed in: sign in or join.
import { router } from "expo-router";
import { View } from "react-native";
import { FileText, Lock, Mail, Store } from "lucide-react-native";
import { useSession } from "@/lib/session";
import { ProfileCard, SignOutButton, SwitchAccounts } from "@/features/common";
import { Button, Row, Screen } from "@/ui/kit";
import { C, S } from "@/ui/theme";

export default function Account() {
  const { accounts } = useSession();
  const me = accounts.buyer;

  if (!me) return (
    <Screen tabs title="Profile" subtitle="Sign in to buy, follow your orders and get alerts about them.">
      <View style={{ gap: S.sm, marginTop: S.lg }}>
        <Button title="Sign in" onPress={() => router.push("/auth/sign-in")} />
        <Button title="Create account" variant="outline" onPress={() => router.push("/auth/create-account")} />
      </View>
      <View style={{ marginTop: S.xl }}>
        <Row icon={<FileText size={18} color={C.green} />} title="Help and policies" chevron last onPress={() => router.push("/shop/help")} />
      </View>
      <SwitchAccounts current="buyer" />
    </Screen>
  );

  return (
    <Screen tabs>
      <ProfileCard name={me.full_name} phone={me.phone} email={me.email} location={me.location} onEdit={() => router.push("/shop/details")} />
      {me.verified === false ? <Row icon={<Mail size={18} color={C.orange} />} title="Confirm your email" subtitle="Tap to send the link again" chevron onPress={() => router.push("/shop/confirm-email")} /> : null}
      <Row icon={<Lock size={18} color={C.green} />} title="Change password" chevron onPress={() => router.push("/shop/password")} />
      {!accounts.seller || !accounts.transport ? (
        <Row icon={<Store size={18} color={C.green} />} title="Sell or deliver with Frontier" subtitle="Open a seller or transport account" chevron onPress={() => router.push("/shop/sell")} />
      ) : null}
      <Row icon={<FileText size={18} color={C.green} />} title="Help and policies" chevron last onPress={() => router.push("/shop/help")} />
      <SwitchAccounts current="buyer" />
      <SignOutButton role="buyer" then="/" />
    </Screen>
  );
}
