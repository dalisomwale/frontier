import { Redirect, Stack } from "expo-router";
import { useSession } from "@/lib/session";
import { C } from "@/ui/theme";

export default function AdminLayout() {
  const { accounts } = useSession();
  if (!accounts.admin) return <Redirect href="/auth/team" />;
  return <Stack screenOptions={{ headerShown: false, animation: "none", contentStyle: { backgroundColor: C.side } }} />;
}
