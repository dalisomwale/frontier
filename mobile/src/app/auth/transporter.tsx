// Transporter registration (documents, vehicle, operating location) is
// coming to the app next; the website's registration works meanwhile.
import { View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { API_URL } from "@/lib/api";
import { Button, Screen } from "@/ui/kit";
import { S } from "@/ui/theme";

export default function TransporterSignUp() {
  return (
    <Screen back="back" title="Become a transporter" subtitle="Transport registration needs your documents and vehicle details. It's coming to the app in the next update; register on the website meanwhile, then sign in here.">
      <View style={{ marginTop: S.lg }}>
        <Button title="Register on the website" onPress={() => WebBrowser.openBrowserAsync(`${API_URL}/transport/register`).catch(() => null)} />
      </View>
    </Screen>
  );
}
