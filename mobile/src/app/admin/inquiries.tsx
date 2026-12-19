// Admin 04 Inquiries: the list beside the conversation (tablets) or one
// after the other (phones). Reply to the buyer (emailed), pass a question
// to the seller (they never see the buyer's details), set the status.
import { useCallback, useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { ChevronLeft, Send } from "lucide-react-native";
import { api, fileUrl } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import Shell, { useWide } from "@/features/admin/Shell";
import { Badge, Chips, ErrorNote, Grad, H2, Loading, Small, Thumb } from "@/ui/kit";
import { C, F, R, S, Tone } from "@/ui/theme";

const STATUS: Record<string, [string, Tone]> = { new: ["New", "warn"], contacted: ["Contacted", "info"], in_progress: ["In progress", "info"], resolved: ["Resolved", "good"] };

export default function AdminInquiries() {
  const params = useLocalSearchParams<{ id?: string }>();
  const wide = useWide();
  const [q, setQ] = useState("");
  const [list, setList] = useState<any[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(params.id || null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try { setList((await api<any[]>("admin", `/api/admin/inquiries?limit=60${q ? `&q=${encodeURIComponent(q)}` : ""}`)).data); } catch (e: any) { setError(e.message); }
  }, [q]);
  useEffect(() => { const t = setTimeout(load, q ? 350 : 0); return () => clearTimeout(t); }, [load, q]);
  useEffect(() => { if (wide && !openId && list?.length) setOpenId(String(list[0].id)); }, [wide, list, openId]);

  const listPane = (
    <View style={[st.pane, wide && { width: 330 }]}>
      {!list ? <Loading /> : !list.length ? <Small style={{ padding: S.lg }}>No inquiries.</Small> : (
        <ScrollView>
          {list.map((i, n) => {
            const [label, tone] = STATUS[i.status] || [i.status, "off"];
            const on = String(i.id) === openId;
            return (
              <Pressable key={i.id} onPress={() => setOpenId(String(i.id))} accessibilityRole="button"
                style={[st.item, n < list.length - 1 && st.line, on && wide && { backgroundColor: "#F1F4EE" }]}>
                <Thumb uri={fileUrl(i.cover_thumb)} size={44} radius={10} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={st.itemTitle} numberOfLines={1}>{i.livestock_title || "General question"}</Text>
                  <Small numberOfLines={1}>{i.full_name} · {timeAgo(i.created_at)}</Small>
                </View>
                <Badge label={label} tone={tone} />
              </Pressable>
            );
          })}
        </ScrollView>
      )}
    </View>
  );

  return (
    <Shell active="inquiries" title="Inquiries" scroll={false} search={!openId || wide ? { value: q, onChange: setQ, placeholder: "Search inquiries" } : undefined}>
      {error ? <ErrorNote message={error} onRetry={load} /> : null}
      {wide ? (
        <View style={{ flex: 1, flexDirection: "row", gap: S.md }}>
          {listPane}
          <View style={[st.pane, { flex: 1 }]}>{openId ? <Thread id={openId} onChanged={load} /> : <Small style={{ padding: S.lg }}>Choose an inquiry.</Small>}</View>
        </View>
      ) : openId ? (
        <View style={[st.pane, { flex: 1 }]}><Thread id={openId} onBack={() => setOpenId(null)} onChanged={load} /></View>
      ) : listPane}
    </Shell>
  );
}

function Thread({ id, onBack, onChanged }: { id: string; onBack?: () => void; onChanged: () => void }) {
  const [i, setI] = useState<any>(null);
  const [to, setTo] = useState<"customer" | "seller">("customer");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try { setI((await api("admin", `/api/admin/inquiries/${id}`)).data); } catch (e: any) { setError(e.message); }
  }, [id]);
  useEffect(() => { setI(null); load(); }, [load]);

  async function send() {
    if (!text.trim()) return;
    setBusy(true);
    setError("");
    try {
      await api("admin", `/api/admin/inquiries/${id}/${to === "customer" ? "reply" : "ask"}`, { body: { message: text.trim() } });
      setText("");
      await load();
      onChanged();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function setStatus(status: string) {
    try { await api("admin", `/api/admin/inquiries/${id}`, { method: "PATCH", body: { status } }); await load(); onChanged(); } catch (e: any) { setError(e.message); }
  }

  if (!i) return error ? <ErrorNote message={error} /> : <Loading />;
  const bubbles = [
    { id: "q", mine: false, who: i.full_name, body: i.message, at: i.created_at },
    ...(i.messages || []).map((m: any) => ({ id: m.id, mine: m.sender === "admin", who: m.sender === "seller" ? "Seller" : m.sender === "admin" ? (m.to_seller ? "To the seller" : "To the customer") : i.full_name, body: m.body, at: m.created_at })),
  ];
  return (
    <View style={{ flex: 1 }}>
      <View style={st.threadHead}>
        {onBack ? <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Back to the list" hitSlop={8}><ChevronLeft size={22} color={C.ink} /></Pressable> : null}
        <View style={{ flex: 1 }}>
          <H2 numberOfLines={1}>{i.livestock_title || "General question"}</H2>
          <Small numberOfLines={1}>{i.full_name} · {i.phone} · {i.email}</Small>
        </View>
      </View>
      <View style={{ paddingHorizontal: S.lg }}>
        <Chips options={Object.entries(STATUS).map(([k, [l]]) => [k, l] as [string, string])} value={i.status} onChange={setStatus} />
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: S.lg, gap: 10 }}>
        {bubbles.map((b) => (
          b.mine ? (
            <Grad key={b.id} name="button" style={[st.bubble, st.mine]}>
              <Text style={[st.who, { color: "rgba(255,255,255,0.75)" }]}>{b.who}</Text>
              <Text style={[st.text, { color: "#fff" }]}>{b.body}</Text>
              <Text style={[st.at, { color: "rgba(255,255,255,0.7)" }]}>{timeAgo(b.at)}</Text>
            </Grad>
          ) : (
            <View key={b.id} style={[st.bubble, st.theirs]}>
              <Text style={st.who}>{b.who}</Text>
              <Text style={st.text}>{b.body}</Text>
              <Text style={st.at}>{timeAgo(b.at)}</Text>
            </View>
          )
        ))}
        {i.seller_reply && !(i.messages || []).some((m: any) => m.sender === "seller") ? (
          <View style={[st.bubble, st.theirs]}><Text style={st.who}>Seller</Text><Text style={st.text}>{i.seller_reply}</Text></View>
        ) : null}
      </ScrollView>
      {error ? <Small style={{ color: C.redText, paddingHorizontal: S.lg }}>{error}</Small> : null}
      <View style={{ paddingHorizontal: S.lg, paddingTop: 6 }}>
        <Chips options={[["customer", "Reply to customer"], ["seller", i.seller_id ? "Pass to seller" : "No seller"]]} value={to} onChange={(v) => (v === "seller" && !i.seller_id ? null : setTo(v as any))} />
      </View>
      <View style={st.composer}>
        <TextInput value={text} onChangeText={setText} placeholder={to === "customer" ? "Message to the customer (emailed)" : "Question for the seller"} placeholderTextColor={C.faint} style={st.input} multiline accessibilityLabel="Message" />
        <Pressable onPress={send} disabled={busy || !text.trim()} accessibilityRole="button" accessibilityLabel="Send" style={(busy || !text.trim()) && { opacity: 0.5 }}>
          <Grad name="button" diagonal style={st.send}><Send size={18} color="#fff" /></Grad>
        </Pressable>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  pane: { backgroundColor: C.card, borderRadius: R.lg, borderWidth: 1, borderColor: C.line, overflow: "hidden" },
  item: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
  line: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  itemTitle: { fontFamily: F.bold, fontSize: 14.5, color: C.ink },
  threadHead: { flexDirection: "row", alignItems: "center", gap: 10, padding: S.lg, paddingBottom: S.sm },
  bubble: { maxWidth: "84%", borderRadius: 16, paddingHorizontal: 14, paddingVertical: 9 },
  theirs: { alignSelf: "flex-start", backgroundColor: C.fill },
  mine: { alignSelf: "flex-end", overflow: "hidden" },
  who: { fontFamily: F.bold, fontSize: 11, color: C.muted, marginBottom: 2 },
  text: { fontFamily: F.regular, fontSize: 14, lineHeight: 20, color: C.ink },
  at: { fontFamily: F.regular, fontSize: 10.5, color: C.muted, marginTop: 3 },
  composer: { flexDirection: "row", alignItems: "flex-end", gap: 8, padding: S.md },
  input: { flex: 1, minHeight: 44, maxHeight: 110, backgroundColor: C.fill, borderRadius: R.pill, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 10, fontFamily: F.regular, fontSize: 14, color: C.ink },
  send: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
});
