// The seller's tabs, as on the website: Overview, Analytics, Listings,
// Orders, Pickups, Messages, Alerts and Profile.
import { Tabs } from "expo-router";
import { Bell, ChartLine, ClipboardList, Inbox, LayoutGrid, MapPin, ShoppingCart, Users } from "lucide-react-native";
import { useSession } from "@/lib/session";
import { useUnread } from "@/lib/unread";
import SellerTabBar from "@/features/seller/TabBar";

export default function SellerTabs() {
  const { accounts } = useSession();
  const unread = useUnread("seller", Boolean(accounts.seller));
  const icon = (I: any) => {
    const TabIcon = ({ color, size }: { color: any; size: number }) => <I color={color} size={size} strokeWidth={1.8} />;
    return TabIcon;
  };
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(p) => <SellerTabBar {...p} />}>
      <Tabs.Screen name="index" options={{ title: "Overview", tabBarIcon: icon(LayoutGrid) }} />
      <Tabs.Screen name="analytics" options={{ title: "Analytics", tabBarIcon: icon(ChartLine) }} />
      <Tabs.Screen name="listings" options={{ title: "Listings", tabBarIcon: icon(ClipboardList) }} />
      <Tabs.Screen name="orders" options={{ title: "Orders", tabBarIcon: icon(ShoppingCart) }} />
      <Tabs.Screen name="pickups" options={{ title: "Pickups", tabBarIcon: icon(MapPin) }} />
      <Tabs.Screen name="messages" options={{ title: "Messages", tabBarIcon: icon(Inbox) }} />
      <Tabs.Screen name="notifications" options={{ title: "Alerts", tabBarBadge: unread || undefined, tabBarIcon: icon(Bell) }} />
      <Tabs.Screen name="profile" options={{ title: "Profile", tabBarIcon: icon(Users) }} />
    </Tabs>
  );
}
