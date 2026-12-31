// One conversation with Frontier about a listing, as the website's seller
// inbox shows it: a header (back, the listing's photo and name,
// "Conversation with Frontier", View), the messages with a day pill when the
// day changes (Frontier's on the left with its "F", yours on the right in
// green), and a reply box with Send.
import { useCallback, useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, ScrollViewInstance, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { Image } from "expo-image";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { ChevronLeft, Send } from "lucide-react-native";
import { api, fileUrl } from "@/lib/api";
import { ErrorNote, Loading } from "@/ui/kit";
import { F } from "@/ui/theme";
import { W } from "@/features/seller/kit";

const clock = (v: string) => new Date(v).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
function dayName(v: string) {
  const d = new Date(v);
  if (d.toDateString() === new Date().toDateString()) return "Today";
  if (d.toDateString() === new Date(Date.now() - 86400000).toDateString()) return "Yesterday";
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
}

export default function SellerThread() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [m, setM] = useState<any>(null);
  const [error, setError] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);

  const load = useCallback(async () => {
    try {
      const list = (await api<any[]>("seller", "/api/seller/messages")).data;
      const found = list.find((x) => String(x.id) === String(id));
      setM(found || null);
      if (found && !found.seller_seen_at) api("seller", `/api/seller/messages/${id}/seen`, { body: {} }).catch(() => null);
      if (!found) setError("This conversation is no longer here.");
    } catch (e: any) {
      setError(e.message);
    }
  }, [id]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const count = m?.messages?.length || 0;
  useEffect(() => { setTimeout(() => scroll.current?.scrollToEnd({ animated: false }), 50); }, [count]);

  async function send() {
    const reply = text.trim();
    if (!reply) return;
    setBusy(true);
    setError("");
    try {
      await api("seller", `/api/seller/messages/${id}/reply`, { body: { reply } });
      setText("");
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  // The thread; an older inquiry without messages shows Frontier's note.
  const thread: any[] = m ? (count ? m.messages : [{ id: "f", sender: "frontier", body: m.forward_message || "A customer asked about this listing.", created_at: m.forwarded_at }]) : [];
  const days = thread.map((x) => (x.created_at ? dayName(x.created_at) : ""));
  const thumb = m ? fileUrl(m.cover_thumb) : undefined;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#fff" }} edges={["top", "bottom"]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={st.head}>
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.navigate("/seller/messages"))} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back to messages">
            <ChevronLeft size={24} color={W.ink} />
          </Pressable>
          <View style={st.thumb}>{thumb ? <Image source={{ uri: thumb }} style={{ flex: 1 }} contentFit="cover" /> : null}</View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={st.title} numberOfLines={1}>{m?.livestock_title || "Messages"}</Text>
            <Text style={st.sub} numberOfLines={1}>Conversation with Frontier</Text>
          </View>
          {m?.livestock_id ? (
            <Pressable onPress={() => router.push(`/shop/listing/${m.livestock_id}`)} accessibilityRole="link" accessibilityLabel="View listing">
              <LinearGradient colors={W.accent} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={st.view}><Text style={st.viewText}>View</Text></LinearGradient>
            </Pressable>
          ) : null}
        </View>

        {!m ? (
          <View style={{ padding: 16 }}>{error ? <ErrorNote message={error} /> : <Loading />}</View>
        ) : (
          <ScrollView ref={scroll} style={st.body} contentContainerStyle={{ padding: 16, gap: 10 }}>
            {thread.map((x, i) => {
              const day = days[i];
              const pill = day && day !== days[i - 1] ? <View style={st.day}><Text style={st.dayText}>{day}</Text></View> : null;
              const mine = x.sender === "seller";
              return (
                <View key={x.id} style={{ gap: 10 }}>
                  {pill}
                  {mine ? (
                    <LinearGradient colors={[W.green, W.greenDark]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[st.bubble, st.mine]}>
                      <Text style={[st.text, { color: "#fff" }]}>{x.body}</Text>
                      {x.created_at ? <Text style={[st.time, { color: "#C7E2BD" }]}>{clock(x.created_at)}</Text> : null}
                    </LinearGradient>
                  ) : (
                    <View style={st.fromRow}>
                      <View style={st.avatar}><Text style={st.avatarText}>F</Text></View>
                      <View style={[st.bubble, st.theirs]}>
                        <Text style={st.who}>Frontier</Text>
                        <Text style={st.text}>{x.body}</Text>
                        {x.created_at ? <Text style={st.time}>{clock(x.created_at)}</Text> : null}
                      </View>
                    </View>
                  )}
                </View>
              );
            })}
          </ScrollView>
        )}

        {m && error ? <Text style={st.error}>{error}</Text> : null}
        {m ? (
          <View style={st.composer}>
            <TextInput value={text} onChangeText={setText} placeholder="Write a reply to Frontier…" placeholderTextColor={W.faint}
              style={st.input} multiline maxLength={2000} accessibilityLabel="Reply to Frontier" />
            <Pressable onPress={send} disabled={busy || !text.trim()} accessibilityRole="button" accessibilityLabel="Send"
              style={[st.send, (busy || !text.trim()) && { opacity: 0.5 }]}>
              <Send size={18} color="#fff" />
            </Pressable>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: "#EEF0EC", backgroundColor: "#fff" },
  thumb: { width: 40, height: 40, borderRadius: 10, overflow: "hidden", backgroundColor: "#ECF3EA" },
  title: { fontFamily: F.bold, fontSize: 15.5, color: W.ink },
  sub: { fontFamily: F.regular, fontSize: 12, color: W.muted, marginTop: 1 },
  view: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  viewText: { fontFamily: F.semibold, fontSize: 12.5, color: W.greenDark },
  body: { flex: 1, backgroundColor: "#F6FAF4" },
  day: { alignSelf: "center", backgroundColor: "#fff", borderWidth: 1, borderColor: "#E5EBE2", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  dayText: { fontFamily: F.semibold, fontSize: 11, color: "#4B5563" },
  fromRow: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  avatar: { width: 28, height: 28, borderRadius: 14, backgroundColor: "#0F1F12", alignItems: "center", justifyContent: "center" },
  avatarText: { fontFamily: F.heavy, fontSize: 12, color: "#BEF264" },
  bubble: { maxWidth: "78%", paddingHorizontal: 12, paddingTop: 9, paddingBottom: 7, borderRadius: 14 },
  theirs: { backgroundColor: "#fff", borderWidth: 1, borderColor: "#E5EBE2", borderBottomLeftRadius: 4 },
  mine: { alignSelf: "flex-end", borderBottomRightRadius: 4 },
  who: { fontFamily: F.semibold, fontSize: 12, color: W.green, marginBottom: 2 },
  text: { fontFamily: F.regular, fontSize: 14.5, lineHeight: 20, color: W.ink },
  time: { fontFamily: F.regular, fontSize: 11, color: W.muted, marginTop: 3, alignSelf: "flex-end" },
  error: { fontFamily: F.semibold, fontSize: 12.5, color: W.red, paddingHorizontal: 16, paddingTop: 6, backgroundColor: "#fff" },
  composer: { flexDirection: "row", alignItems: "flex-end", gap: 10, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: "#fff", borderTopWidth: 1, borderTopColor: "#EEF0EC" },
  input: { flex: 1, minHeight: 42, maxHeight: 140, backgroundColor: "#F6FAF4", borderWidth: 1, borderColor: "#E5EBE2", borderRadius: 14, paddingHorizontal: 14, paddingTop: 11, paddingBottom: 10, fontFamily: F.regular, fontSize: 15, color: W.ink },
  send: { height: 42, paddingHorizontal: 14, borderRadius: 12, backgroundColor: W.green, alignItems: "center", justifyContent: "center" },
});
