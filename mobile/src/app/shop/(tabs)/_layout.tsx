import { Tabs } from "expo-router";
import { Bell, Box, CirclePlus, House, User } from "lucide-react-native";
import { useSession } from "@/lib/session";
import { useUnread } from "@/lib/unread";
import TabBar from "@/ui/TabBar";

export default function ShopTabs() {
  const { accounts } = useSession();
  const buyer = Boolean(accounts.buyer);
  const unread = useUnread("buyer", buyer);
  // Signed in: Home, My orders, Alerts, Profile (selling is under Profile).
  // A guest: Home, Sell, Profile (sign in or create an account).
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(p) => <TabBar {...p} />}>
      <Tabs.Screen name="index" options={{ title: "Home", tabBarIcon: ({ color, size }) => <House color={color} size={size} /> }} />
      <Tabs.Screen name="sell" options={{ title: "Sell on Frontier", tabBarLabel: "Sell", href: buyer ? null : undefined, tabBarIcon: ({ color, size }) => <CirclePlus color={color} size={size} /> }} />
      <Tabs.Screen name="orders" options={{ title: "My orders", href: buyer ? undefined : null, tabBarIcon: ({ color, size }) => <Box color={color} size={size} /> }} />
      <Tabs.Screen name="notifications" options={{ title: "Notifications", tabBarLabel: "Alerts", href: buyer ? undefined : null, tabBarBadge: unread || undefined, tabBarIcon: ({ color, size }) => <Bell color={color} size={size} /> }} />
      <Tabs.Screen name="account" options={{ title: "Profile", tabBarIcon: ({ color, size }) => <User color={color} size={size} /> }} />
    </Tabs>
  );
}
