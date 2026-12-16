import { Tabs } from "expo-router";
import { Inbox, Truck, User, Wallet } from "lucide-react-native";
import { useSession } from "@/lib/session";
import TabBar from "@/ui/TabBar";

export default function TransportTabs() {
  const { accounts } = useSession();
  // A company's driver: their requests and deliveries; no money or company settings.
  const driver = accounts.transport?.role === "driver";
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(p) => <TabBar {...p} />}>
      <Tabs.Screen name="index" options={{ title: "Requests", tabBarIcon: ({ color, size }) => <Inbox color={color} size={size} /> }} />
      <Tabs.Screen name="deliveries" options={{ title: "Deliveries", tabBarIcon: ({ color, size }) => <Truck color={color} size={size} /> }} />
      <Tabs.Screen name="earnings" options={{ title: "Earnings", href: driver ? null : undefined, tabBarIcon: ({ color, size }) => <Wallet color={color} size={size} /> }} />
      <Tabs.Screen name="account" options={{ title: "Account", tabBarIcon: ({ color, size }) => <User color={color} size={size} /> }} />
    </Tabs>
  );
}
