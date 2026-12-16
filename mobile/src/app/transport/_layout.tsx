import { Redirect, Stack } from "expo-router";
import { useSession } from "@/lib/session";
import { C } from "@/ui/theme";

export default function TransportLayout() {
  const { accounts } = useSession();
  if (!accounts.transport) return <Redirect href="/auth/sign-in" />;
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.page } }} />;
}
