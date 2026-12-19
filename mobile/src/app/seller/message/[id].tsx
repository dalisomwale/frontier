// One buyer inquiry for the seller: Frontier's message, the thread, reply.
import { useCallback, useState } from "react";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { api } from "@/lib/api";
import Chat, { Bubble } from "@/features/Chat";
import { ErrorNote, Loading, Screen } from "@/ui/kit";

export default function SellerThread() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [m, setM] = useState<any>(null);
  const [error, setError] = useState("");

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

  if (!m) return <Screen back="back">{error ? <ErrorNote message={error} /> : <Loading />}</Screen>;

  const bubbles: Bubble[] = m.messages?.length
    ? m.messages.map((x: any) => ({ id: x.id, mine: x.sender === "seller", body: x.body, at: x.created_at }))
    : [{ id: "f", mine: false, body: m.forward_message || "A customer asked about this listing.", at: m.forwarded_at }];

  return (
    <Chat
      title={m.livestock_title}
      subtitle="Frontier passes your replies on to the customer"
      bubbles={bubbles}
      placeholder="Reply"
      onSend={async (reply) => { await api("seller", `/api/seller/messages/${id}/reply`, { body: { reply } }); await load(); }}
    />
  );
}
