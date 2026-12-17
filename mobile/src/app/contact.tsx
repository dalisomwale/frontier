// 30 Contact us: call, WhatsApp, email or visit Frontier (the same details
// as the website's contact page).
import { Linking } from "react-native";
import { MapPin, MessageSquare, Send, Smartphone } from "lucide-react-native";
import { Row, Screen } from "@/ui/kit";
import { C } from "@/ui/theme";

const OFFICE = "Piziya Office Park, Plot 2374 Thabo Mbeki Road, Lusaka";

export default function Contact() {
  const open = (url: string) => () => Linking.openURL(url).catch(() => null);
  const icon = { size: 18, color: C.green };
  return (
    <Screen back="back" title="Contact us">
      <Row icon={<Smartphone {...icon} />} title="Call" subtitle="+260 974 129 569" chevron onPress={open("tel:+260974129569")} />
      <Row icon={<MessageSquare {...icon} />} title="WhatsApp" subtitle="+260 974 594 174" chevron onPress={open("https://wa.me/260974594174")} />
      <Row icon={<Send {...icon} />} title="Email" subtitle="info@frontierfc.co.zm" chevron onPress={open("mailto:info@frontierfc.co.zm")} />
      <Row icon={<MapPin {...icon} />} title="Office" subtitle={OFFICE} last
        onPress={open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${OFFICE}, Zambia`)}`)} />
    </Screen>
  );
}
