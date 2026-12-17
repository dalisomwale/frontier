import { Tabs } from "expo-router";
import { Box, CirclePlus, House, User } from "lucide-react-native";
import TabBar from "@/ui/TabBar";

export default function ShopTabs() {
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(p) => <TabBar {...p} />}>
      <Tabs.Screen name="index" options={{ title: "Home", tabBarIcon: ({ color, size }) => <House color={color} size={size} /> }} />
      <Tabs.Screen name="sell" options={{ title: "Sell on Frontier", tabBarLabel: "Sell", tabBarIcon: ({ color, size }) => <CirclePlus color={color} size={size} /> }} />
      <Tabs.Screen name="orders" options={{ title: "My orders", tabBarIcon: ({ color, size }) => <Box color={color} size={size} /> }} />
      <Tabs.Screen name="account" options={{ title: "Account", tabBarIcon: ({ color, size }) => <User color={color} size={size} /> }} />
    </Tabs>
  );
}
