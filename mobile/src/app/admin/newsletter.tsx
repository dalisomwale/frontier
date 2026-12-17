// Admin 21 Newsletter: write a campaign, send a test to yourself or send it
// to every subscriber; the campaigns sent so far.
import { useCallback, useState } from "react";
import { useWindowDimensions, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { api, ApiError } from "@/lib/api";
import { shortDate } from "@/lib/format";
import Shell from "@/features/admin/Shell";
import { Button, Card, ErrorNote, Field, H2, Note, Row, Small } from "@/ui/kit";
import { S } from "@/ui/theme";

export default function AdminNewsletter() {
  const { width } = useWindowDimensions();
  const [f, setF] = useState({ subject: "", body: "", button_label: "", button_url: "" });
  const [subs, setSubs] = useState<number | null>(null);
  const [sent, setSent] = useState<any[] | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState<"" | "send" | "test">("");
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));

  const load = useCallback(async () => {
    try {
      const [a, b]: any[] = await Promise.all([api("admin", "/api/admin/newsletter/subscribers"), api<any[]>("admin", "/api/admin/newsletter/campaigns")]);
      setSubs(a.summary?.subscribed ?? 0);
      setSent(b.data || []);
    } catch (e: any) {
      setError(e.message);
    }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function send(test: boolean) {
    setBusy(test ? "test" : "send");
    setErrors({});
    setError("");
    setDone("");
    try {
      const res = await api("admin", "/api/admin/newsletter/campaigns", { body: { ...f, test } });
      setDone(res.message || "Sent.");
      if (!test) { setF({ subject: "", body: "", button_label: "", button_url: "" }); load(); }
    } catch (e) {
      const err = e as ApiError;
      setErrors(err.errors || {});
      if (!Object.keys(err.errors || {}).length) setError(err.message);
    } finally {
      setBusy("");
    }
  }

  const two = width >= 980;
  return (
    <Shell active="newsletter" title="Newsletter">
      {error ? <ErrorNote message={error} /> : null}
      {done ? <Note tone="good">{done}</Note> : null}
      <View style={{ flexDirection: two ? "row" : "column", gap: S.md, alignItems: "flex-start" }}>
        <Card style={{ flex: 1.6, alignSelf: "stretch" }}>
          <H2 style={{ marginBottom: S.md }}>New campaign</H2>
          <Field placeholder="Subject, e.g. New Jersey heifers this week" value={f.subject} onChangeText={set("subject")} error={errors.subject} />
          <Field placeholder="Message (a blank line starts a new paragraph)" value={f.body} onChangeText={set("body")} multiline style={{ minHeight: 180 }} error={errors.body} />
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Field placeholder="Button text (optional)" value={f.button_label} onChangeText={set("button_label")} error={errors.button_label} box={{ flex: 1 }} />
            <Field placeholder="Button link (optional)" value={f.button_url} onChangeText={set("button_url")} autoCapitalize="none" error={errors.button_url} box={{ flex: 1.4 }} />
          </View>
          <View style={{ flexDirection: "row", gap: 10, flexWrap: "wrap" }}>
            <Button title={subs == null ? "Send" : `Send to ${subs} subscriber${subs === 1 ? "" : "s"}`} small loading={busy === "send"} disabled={!!busy || !subs} onPress={() => send(false)} />
            <Button title="Send test" small variant="outline" loading={busy === "test"} disabled={!!busy} onPress={() => send(true)} />
          </View>
        </Card>
        <Card style={{ flex: 1, alignSelf: "stretch" }}>
          <H2 style={{ marginBottom: 4 }}>Sent</H2>
          {!sent ? null : !sent.length ? <Small>No campaigns yet.</Small> : sent.slice(0, 12).map((c, i) => (
            <Row key={c.id} title={c.subject} subtitle={`${shortDate(c.created_at)} · ${c.sent} sent${c.failed ? ` · ${c.failed} failed` : ""}${c.pending ? ` · ${c.pending} sending` : ""}`} last={i === Math.min(sent.length, 12) - 1} />
          ))}
        </Card>
      </View>
    </Shell>
  );
}
