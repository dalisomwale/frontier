// 20 Rate your order: stars and a note about the purchase (Frontier
// Marketplace), and the transport provider too when it was delivered.
import { useState } from "react";
import { Pressable, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Star } from "lucide-react-native";
import { api, ApiError } from "@/lib/api";
import { Button, ErrorNote, Field, LinkText, Screen, Small } from "@/ui/kit";
import { C, S } from "@/ui/theme";

export default function Rate() {
  // id: the checkout; delivery: its transport booking (if the provider can be rated).
  const { id, delivery, title } = useLocalSearchParams<{ id: string; delivery?: string; title?: string }>();
  const [stars, setStars] = useState(0);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!stars) return setError("Tap the stars to rate.");
    setBusy(true);
    setError("");
    try {
      const body = { stars, feedback: feedback.trim() };
      await api("buyer", `/api/buyer/checkouts/${id}/rating`, { body });
      if (delivery) await api("buyer", `/api/buyer/deliveries/${delivery}/rating`, { body }).catch(() => null);
      router.back();
    } catch (e) {
      setError((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen back="close" title="How did it go?" subtitle={title}
      footer={
        <>
          <Button title="Submit rating" onPress={submit} loading={busy} />
          <View style={{ alignItems: "center", paddingVertical: 6 }}><LinkText title="Not now" tone="muted" onPress={() => router.back()} /></View>
        </>
      }>
      {error ? <ErrorNote message={error} /> : null}
      <View style={{ flexDirection: "row", gap: 14, marginBottom: S.xl, marginTop: S.sm }} accessibilityLabel={`${stars} of 5 stars`}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable key={n} onPress={() => setStars(n)} accessibilityRole="button" accessibilityLabel={`${n} star${n === 1 ? "" : "s"}`} hitSlop={6}>
            <Star size={36} color={n <= stars ? C.star : "#C9D1C5"} fill={n <= stars ? C.star : "transparent"} strokeWidth={1.6} />
          </Pressable>
        ))}
      </View>
      <Field placeholder="Anything to add?" value={feedback} onChangeText={setFeedback} multiline />
      {delivery ? <Small>Your rating also goes to the transport provider.</Small> : null}
    </Screen>
  );
}
