// Seller Messages (as on the website): customers' questions come through
// Frontier, one conversation per listing. A search with a filter (All /
// Unread), then the conversations; one opens the chat.
import { useCallback, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { api, fileUrl } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import { EmptyArt } from "@/ui/Illustrations";
import { ErrorNote, Loading } from "@/ui/kit";
import { F } from "@/ui/theme";
import { EmptyCard, ListRow, OptionSheet, SearchBar, SellerPage, W, WCard } from "@/features/seller/kit";

export default function SellerMessages() {
  const [items, setItems] = useState<any[] | null>(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [tab, setTab] = useState("all");
  const [picking, setPicking] = useState(false);
  const load = useCallback(async () => {
    setError("");
    try { setItems((await api<any[]>("seller", "/api/seller/messages")).data); } catch (e: any) { setError(e.message); }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const term = q.trim().toLowerCase();
  const unread = (items || []).filter((m) => !m.seller_seen_at).length;
  const rows = useMemo(() => (items || []).filter((m) => (tab === "all" || !m.seller_seen_at)
    && (!term || `${m.livestock_title} ${(m.messages || []).map((x: any) => x.body).join(" ")}`.toLowerCase().includes(term))), [items, tab, term]);

  return (
    <SellerPage tabs title="Messages" onRefresh={load}>
      {error ? <ErrorNote message={error} onRetry={load} /> : null}
      <WCard flush>
        <View style={{ padding: 14, borderBottomWidth: 1, borderBottomColor: W.line }}>
          <SearchBar value={q} onChangeText={setQ} placeholder="Search listing or message" onFilter={() => setPicking(true)} filtered={tab !== "all"} />
          {tab !== "all" ? <Text style={st.showing}>Showing: Unread</Text> : null}
        </View>
        {!items ? <Loading /> : !rows.length ? (
          term ? <EmptyCard art={<EmptyArt kind="search" width={120} />} title="No matching conversations" text="Try a different search." />
            : tab === "unread" && items.length ? <EmptyCard art={<EmptyArt kind="chat" width={120} />} title="No unread messages" text="You're all caught up." />
            : <EmptyCard art={<EmptyArt kind="chat" width={120} />} title="No messages yet" text="When a customer is interested in your livestock, Frontier will message you here and by email." />
        ) : rows.map((m, i) => {
          const last = m.messages?.[m.messages.length - 1];
          const unseen = !m.seller_seen_at;
          return (
            <ListRow key={m.id} thumb={fileUrl(m.cover_thumb)} title={m.livestock_title} sub={last ? `${last.sender === "seller" ? "You: " : "Frontier: "}${last.body}` : m.forward_message || ""}
              unread={unseen} last={i === rows.length - 1} onPress={() => router.push(`/seller/message/${m.id}`)}
              right={<View style={{ alignItems: "flex-end", gap: 6 }}>
                <Text style={st.time}>{timeAgo(last?.created_at || m.forwarded_at)}</Text>
                {unseen ? <View style={st.dot} /> : null}
              </View>} />
          );
        })}
      </WCard>
      <OptionSheet open={picking} title="Show" options={[["all", "All", (items || []).length], ["unread", "Unread", unread]]} value={tab} onPick={setTab} onClose={() => setPicking(false)} />
    </SellerPage>
  );
}

const st = StyleSheet.create({
  showing: { fontFamily: F.medium, fontSize: 12.5, color: W.green, marginTop: 8 },
  time: { fontFamily: F.medium, fontSize: 11.5, color: W.faint },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: W.green },
});
