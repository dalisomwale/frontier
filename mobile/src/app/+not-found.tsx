// 32 Page not found: a link that leads nowhere in the app.
import { Text, View } from "react-native";
import { router } from "expo-router";
import { Button, H1, Screen, Small } from "@/ui/kit";
import { F, S } from "@/ui/theme";

export default function NotFound() {
  return (
    <Screen footer={<Button title="Browse livestock" onPress={() => router.replace("/shop")} />}>
      <View style={{ alignItems: "center", paddingTop: 110 }}>
        <Text style={{ fontFamily: F.heavy, fontSize: 96, lineHeight: 104, color: "#D5E3CC", letterSpacing: -1 }}>404</Text>
        <View style={{ marginTop: S.md }}><H1 center style={{ fontSize: 30, lineHeight: 36 }}>Page not found</H1></View>
        <Small style={{ marginTop: 4, fontSize: 14 }}>This page moved or no longer exists</Small>
      </View>
    </Screen>
  );
}
