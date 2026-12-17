import { Tabs } from "expo-router";
import { Bell, Box, LayoutGrid, List, MessageSquare, User } from "lucide-react-native";
import { useSession } from "@/lib/session";
import { useUnread } from "@/lib/unread";
import TabBar from "@/ui/TabBar";

export default function SellerTabs() {
  const { accounts } = useSession();
  const unread = useUnread("seller", Boolean(accounts.seller));
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(p) => <TabBar {...p} />}>
      <Tabs.Screen name="index" options={{ title: "Dashboard", tabBarIcon: ({ color, size }) => <LayoutGrid color={color} size={size} /> }} />
      <Tabs.Screen name="listings" options={{ title: "Listings", tabBarIcon: ({ color, size }) => <List color={color} size={size} /> }} />
      <Tabs.Screen name="orders" options={{ title: "Orders", tabBarIcon: ({ color, size }) => <Box color={color} size={size} /> }} />
      <Tabs.Screen name="messages" options={{ title: "Messages", tabBarIcon: ({ color, size }) => <MessageSquare color={color} size={size} /> }} />
      <Tabs.Screen name="notifications" options={{ title: "Alerts", tabBarBadge: unread || undefined, tabBarIcon: ({ color, size }) => <Bell color={color} size={size} /> }} />
      <Tabs.Screen name="profile" options={{ title: "Profile", tabBarIcon: ({ color, size }) => <User color={color} size={size} /> }} />
    </Tabs>
  );
}
