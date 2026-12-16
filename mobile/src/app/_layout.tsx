import { useEffect } from "react";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { useFonts, DMSans_400Regular, DMSans_500Medium, DMSans_600SemiBold, DMSans_700Bold, DMSans_800ExtraBold } from "@expo-google-fonts/dm-sans";
import { SessionProvider, useSession } from "@/lib/session";
import { CartProvider } from "@/lib/cart";
import { C } from "@/ui/theme";

SplashScreen.preventAutoHideAsync().catch(() => null);

function Gate() {
  const { ready } = useSession();
  const [fontsLoaded, fontsError] = useFonts({ DMSans_400Regular, DMSans_500Medium, DMSans_600SemiBold, DMSans_700Bold, DMSans_800ExtraBold });
  // If a font can't load, the phone's own font is used.
  const show = ready && (fontsLoaded || !!fontsError);
  useEffect(() => {
    if (show) SplashScreen.hideAsync().catch(() => null);
  }, [show]);
  if (!show) return null;
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.page }, animation: "slide_from_right" }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="auth" />
      <Stack.Screen name="shop" />
      <Stack.Screen name="seller" />
      <Stack.Screen name="transport" />
      <Stack.Screen name="admin" />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <SessionProvider>
        <CartProvider>
          <StatusBar style="dark" />
          <Gate />
        </CartProvider>
      </SessionProvider>
    </SafeAreaProvider>
  );
}
