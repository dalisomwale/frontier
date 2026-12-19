// Seller 05 Messages: buyers' questions come through Frontier, one
// conversation per listing they asked about.
import { useCallback, useState } from "react";
import { router, useFocusEffect } from "expo-router";
import { api, fileUrl } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import { Badge, Empty, ErrorNote, Loading, Row, Screen } from "@/ui/kit";

export default function SellerMessages() {
  const [items, setItems] = useState<any[] | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setError("");
    try { setItems((await api<any[]>("seller", "/api/seller/messages")).data); } catch (e: any) { setError(e.message); }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  return (
    <Screen tabs title="Frontier" subtitle="Customer inquiries come here" onRefresh={load}>
      {error ? <ErrorNote message={error} onRetry={load} /> : null}
      {!items ? <Loading /> : !items.length ? <Empty art="chat" title="No messages yet" text="When a customer asks about your listing, Frontier passes it on here." /> : items.map((m, i) => {
        const last = m.messages?.[m.messages.length - 1];
        const unseen = !m.seller_seen_at;
        return (
          <Row key={m.id} image={fileUrl(m.cover_thumb) || ""} title={m.livestock_title}
            subtitle={`${last ? last.body : m.forward_message || ""} · ${timeAgo(last?.created_at || m.forwarded_at)}`}
            right={unseen ? <Badge label="New" tone="warn" /> : undefined} chevron last={i === items.length - 1}
            onPress={() => router.push(`/seller/message/${m.id}`)} />
        );
      })}
    </Screen>
  );
}
