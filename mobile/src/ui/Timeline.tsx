// A progress list from the design: done steps get a green check, the current
// one a gold dot, the rest a grey dot, joined by a thin line.
import { StyleSheet, Text, View } from "react-native";
import { Check } from "lucide-react-native";
import { Grad } from "./Gradient";
import { C, F } from "./theme";

export type Step = { title: string; sub?: string | null; state: "done" | "now" | "todo" };

export default function Timeline({ steps }: { steps: Step[] }) {
  return (
    <View>
      {steps.map((s, i) => {
        const last = i === steps.length - 1;
        return (
          <View key={`${i}-${s.title}`} style={st.row}>
            <View style={st.rail}>
              {s.state === "done" ? (
                <Grad name="button" diagonal style={st.dot}><Check size={13} color="#fff" strokeWidth={3} /></Grad>
              ) : s.state === "now" ? (
                <Grad name="gold" diagonal style={[st.dot, st.now]} />
              ) : <View style={[st.dot, { backgroundColor: C.fill }]} />}
              {!last ? <View style={[st.line, { backgroundColor: s.state === "done" ? C.green : C.line }]} /> : null}
            </View>
            <View style={[st.body, !last && { paddingBottom: 14 }]}>
              <Text style={[st.title, s.state === "todo" && { color: C.faint }]}>{s.title}</Text>
              {s.sub ? <Text style={st.sub}>{s.sub}</Text> : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: "row", gap: 14 },
  rail: { width: 24, alignItems: "center" },
  dot: { width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  now: { borderWidth: 2, borderColor: C.green },
  line: { width: 2, flex: 1, minHeight: 12 },
  body: { flex: 1, paddingTop: 2 },
  title: { fontFamily: F.semibold, fontSize: 15, color: C.ink },
  sub: { fontFamily: F.regular, fontSize: 13, color: C.muted, marginTop: 1 },
});
