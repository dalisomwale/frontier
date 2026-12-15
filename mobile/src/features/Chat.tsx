// A conversation in the design's bubbles: theirs on the left (grey), ours on
// the right (green), and a message box with a round send button.
import { useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, ScrollViewInstance, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { ChevronLeft, SendHorizontal } from "lucide-react-native";
import { timeAgo } from "@/lib/format";
import { H1, Small } from "@/ui/kit";
import { C, F, R, S } from "@/ui/theme";

export type Bubble = { id: string | number; mine: boolean; body: string; at?: string; who?: string };

type Props = { title: string; subtitle?: string; bubbles: Bubble[]; onSend?: (text: string) => Promise<void>; placeholder?: string; right?: React.ReactNode; back?: boolean };

export default function Chat({ title, subtitle, bubbles, onSend, placeholder = "Message", right, back = true }: Props) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const scroll = useRef<ScrollViewInstance>(null);
  useEffect(() => { setTimeout(() => scroll.current?.scrollToEnd({ animated: false }), 50); }, [bubbles.length]);

  async function send() {
    const body = text.trim();
    if (!body || !onSend) return;
    setBusy(true);
    setError("");
    try { await onSend(body); setText(""); } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.page }} edges={["top", "bottom"]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={{ paddingHorizontal: S.gutter }}>
          <View style={{ height: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: S.sm }}>
            {back ? <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Back" hitSlop={10}><ChevronLeft size={24} color={C.ink} /></Pressable> : <View />}
            {right || <View />}
          </View>
          <H1 numberOfLines={2}>{title}</H1>
          {subtitle ? <Small style={{ marginTop: 4 }}>{subtitle}</Small> : null}
        </View>
        <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={{ padding: S.gutter, gap: 10 }}>
          {bubbles.map((b) => (
            <View key={b.id} style={[st.bubble, b.mine ? st.mine : st.theirs]}>
              {b.who && !b.mine ? <Text style={st.who}>{b.who}</Text> : null}
              <Text style={[st.text, b.mine && { color: "#fff" }]}>{b.body}</Text>
              {b.at ? <Text style={[st.at, b.mine && { color: "rgba(255,255,255,0.7)" }]}>{timeAgo(b.at)}</Text> : null}
            </View>
          ))}
        </ScrollView>
        {error ? <Small style={{ color: C.redText, paddingHorizontal: S.gutter }}>{error}</Small> : null}
        {onSend ? (
          <View style={st.composer}>
            <TextInput value={text} onChangeText={setText} placeholder={placeholder} placeholderTextColor={C.faint} style={st.input} multiline accessibilityLabel={placeholder} />
            <Pressable onPress={send} disabled={busy || !text.trim()} accessibilityRole="button" accessibilityLabel="Send" style={[st.send, (busy || !text.trim()) && { opacity: 0.5 }]}>
              <SendHorizontal size={19} color="#fff" />
            </Pressable>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  bubble: { maxWidth: "82%", borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10 },
  theirs: { alignSelf: "flex-start", backgroundColor: C.fill, borderBottomLeftRadius: 6 },
  mine: { alignSelf: "flex-end", backgroundColor: C.green, borderBottomRightRadius: 6 },
  who: { fontFamily: F.bold, fontSize: 11.5, color: C.muted, marginBottom: 2 },
  text: { fontFamily: F.regular, fontSize: 14.5, lineHeight: 20, color: C.ink },
  at: { fontFamily: F.regular, fontSize: 11, color: C.muted, marginTop: 4 },
  composer: { flexDirection: "row", alignItems: "flex-end", gap: 10, paddingHorizontal: S.gutter, paddingVertical: 10 },
  input: { flex: 1, minHeight: 48, maxHeight: 120, backgroundColor: C.fill, borderRadius: R.pill, paddingHorizontal: 18, paddingTop: 14, paddingBottom: 12, fontFamily: F.regular, fontSize: 15, color: C.ink },
  send: { width: 48, height: 48, borderRadius: 24, backgroundColor: C.green, alignItems: "center", justifyContent: "center" },
});
