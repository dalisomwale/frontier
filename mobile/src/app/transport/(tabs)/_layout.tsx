import { Tabs } from "expo-router";
import { Bell, Car, Inbox, Truck, User, Wallet } from "lucide-react-native";
import { useSession } from "@/lib/session";
import { useUnread } from "@/lib/unread";
import TabBar from "@/ui/TabBar";

export default function TransportTabs() {
  const { accounts } = useSession();
  // A company's driver: their requests, deliveries and vehicle; no money or company settings.
  const driver = accounts.transport?.role === "driver";
  const unread = useUnread("transport", Boolean(accounts.transport));
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(p) => <TabBar {...p} />}>
      <Tabs.Screen name="index" options={{ title: "Requests", tabBarIcon: ({ color, size }) => <Inbox color={color} size={size} /> }} />
      <Tabs.Screen name="deliveries" options={{ title: "Deliveries", tabBarIcon: ({ color, size }) => <Truck color={color} size={size} /> }} />
      <Tabs.Screen name="earnings" options={{ title: "Earnings", href: driver ? null : undefined, tabBarIcon: ({ color, size }) => <Wallet color={color} size={size} /> }} />
      <Tabs.Screen name="vehicle" options={{ title: "Vehicle", href: driver ? undefined : null, tabBarIcon: ({ color, size }) => <Car color={color} size={size} /> }} />
      <Tabs.Screen name="notifications" options={{ title: "Alerts", tabBarBadge: unread || undefined, tabBarIcon: ({ color, size }) => <Bell color={color} size={size} /> }} />
      <Tabs.Screen name="account" options={{ title: "Profile", tabBarIcon: ({ color, size }) => <User color={color} size={size} /> }} />
    </Tabs>
  );
}
