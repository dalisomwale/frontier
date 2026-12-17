import { Stack } from "expo-router";
import { C } from "@/ui/theme";

export default function ShopLayout() {
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.page } }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="filters" options={{ presentation: "formSheet", sheetAllowedDetents: [0.75], sheetGrabberVisible: true, sheetCornerRadius: 24 }} />
      <Stack.Screen name="inquire/[id]" options={{ presentation: "formSheet", sheetAllowedDetents: [0.7, 0.95], sheetGrabberVisible: true, sheetCornerRadius: 24 }} />
      <Stack.Screen name="pay/[id]" options={{ presentation: "fullScreenModal", gestureEnabled: false }} />
      <Stack.Screen name="rate/[id]" options={{ presentation: "modal" }} />
    </Stack>
  );
}
