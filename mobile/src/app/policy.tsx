// 29 Terms of service (and the other policies): the website's page, shown
// as numbered sections that open and close. Read from the website so the
// app always shows the current wording.
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { ChevronDown, ChevronUp } from "lucide-react-native";
import { API_URL } from "@/lib/api";
import { ErrorNote, Loading, Screen, Small, Txt } from "@/ui/kit";
import { C, F, S } from "@/ui/theme";

type Part = { title: string; paras: string[] };

const decode = (s: string) => s
  .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&ldquo;|&rdquo;/g, "\"").replace(/&lsquo;|&rsquo;/g, "'")
  .replace(/&ndash;/g, "–").replace(/&mdash;/g, "—").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
const strip = (html: string) => decode(html.replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();

function parse(html: string): { updated: string; parts: Part[] } {
  const updated = (html.match(/Last updated:\s*([^<]+)/i) || [])[1] || "";
  const parts: Part[] = [];
  for (const m of html.matchAll(/<section[^>]*>([\s\S]*?)<\/section>/gi)) {
    const body = m[1];
    const title = strip((body.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i) || [])[1] || "");
    if (!title) continue;
    const paras: string[] = [];
    for (const b of body.replace(/<h2[\s\S]*?<\/h2>/i, "").matchAll(/<(p|li)[^>]*>([\s\S]*?)<\/\1>/gi)) {
      const t = strip(b[2]);
      if (t) paras.push(b[1].toLowerCase() === "li" ? `•  ${t}` : t);
    }
    parts.push({ title, paras });
  }
  return { updated: updated.trim(), parts };
}

export default function Policy() {
  const { path = "/terms", title = "Terms of service" } = useLocalSearchParams<{ path?: string; title?: string }>();
  const [doc, setDoc] = useState<{ updated: string; parts: Part[] } | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<number | null>(null);

  useEffect(() => {
    fetch(`${API_URL}${path}`)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((html) => {
        const d = parse(html);
        if (!d.parts.length) throw new Error("empty");
        setDoc(d);
      })
      .catch(() => setError("We couldn't load this page. Check your connection, or open it on the website."));
  }, [path]);

  return (
    <Screen back="back" title={title} subtitle={doc?.updated ? `Updated ${doc.updated}` : undefined}>
      {error ? <ErrorNote message={error} onRetry={() => WebBrowser.openBrowserAsync(`${API_URL}${path}`).catch(() => null)} /> : null}
      {!doc && !error ? <Loading /> : null}
      {doc?.parts.map((p, i) => {
        const on = open === i;
        return (
          <View key={p.title} style={[st.part, i === doc.parts.length - 1 && { borderBottomWidth: 0 }]}>
            <Pressable onPress={() => setOpen(on ? null : i)} accessibilityRole="button" accessibilityState={{ expanded: on }} style={st.head}>
              <Text style={st.title}>{p.title}</Text>
              {on ? <ChevronUp size={18} color={C.muted} /> : <ChevronDown size={18} color={C.muted} />}
            </Pressable>
            {on ? (
              <View style={{ paddingBottom: S.lg, gap: 8 }}>
                {p.paras.map((t, j) => <Txt key={j} style={{ fontSize: 14, lineHeight: 21 }}>{t}</Txt>)}
                {!p.paras.length ? <Small>See the website for this section.</Small> : null}
              </View>
            ) : null}
          </View>
        );
      })}
    </Screen>
  );
}

const st = StyleSheet.create({
  part: { borderBottomWidth: 1, borderBottomColor: C.line },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingVertical: 22 },
  title: { flex: 1, fontFamily: F.semibold, fontSize: 15, color: C.ink },
});
