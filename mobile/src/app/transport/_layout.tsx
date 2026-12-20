import { Redirect, Stack } from "expo-router";
import FirstPassword from "@/features/transport/FirstPassword";
import { useSession } from "@/lib/session";
import { C } from "@/ui/theme";

export default function TransportLayout() {
  const { accounts } = useSession();
  const me = accounts.transport;
  if (!me) return <Redirect href="/auth/sign-in" />;
  // A driver who signed in with their company's code: their own password first.
  if (me.role === "driver" && me.driver?.must_change_password) return <FirstPassword />;
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.page } }} />;
}
