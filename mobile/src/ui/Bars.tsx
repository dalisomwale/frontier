// Charts in the design's style: tall rounded bars (the latest in the green
// gradient, the rest pale), and labelled progress bars ("How buyers pay").
import { StyleSheet, Text, View } from "react-native";
import { Small } from "./kit";
import { C, F } from "./theme";
import { Grad } from "./Gradient";

export function ColumnChart({ values, labels, height = 150, format, empty = "Nothing yet." }: { values: number[]; labels?: string[]; height?: number; format?: (n: number) => string; empty?: string }) {
  const max = Math.max(0, ...values);
  if (!values.length || max <= 0) return <Small style={{ paddingVertical: 24, textAlign: "center" }}>{empty}</Small>;
  // Many days: keep the bars readable by grouping into at most 14.
  const per = Math.ceil(values.length / 14);
  const groups: number[] = [];
  const glabels: string[] = [];
  for (let i = 0; i < values.length; i += per) {
    groups.push(values.slice(i, i + per).reduce((s, v) => s + v, 0));
    glabels.push(labels ? labels[i] : "");
  }
  const gmax = Math.max(...groups);
  return (
    <View accessible accessibilityLabel={`Chart: highest ${format ? format(gmax) : gmax}, latest ${format ? format(groups[groups.length - 1]) : groups[groups.length - 1]}`}>
      <View style={[st.cols, { height }]}>
        {groups.map((v, i) => (
          <View key={i} style={st.colWrap}>
            {i === groups.length - 1
              ? <Grad name="barLatest" vertical style={[st.col, { height: Math.max(4, (v / gmax) * height) }]} />
              : <View style={[st.col, { height: Math.max(4, (v / gmax) * height), backgroundColor: "#D9E8D2" }]} />}
          </View>
        ))}
      </View>
      {labels ? (
        <View style={st.labels}>
          <Small style={st.axis}>{glabels[0]}</Small>
          <Small style={st.axis}>{glabels[glabels.length - 1]}</Small>
        </View>
      ) : null}
    </View>
  );
}

export function BarList({ items, empty = "Nothing yet." }: { items: { label: string; value: number; text?: string }[]; empty?: string }) {
  const total = items.reduce((s, x) => s + x.value, 0);
  if (!items.length || total <= 0) return <Small style={{ paddingVertical: 12 }}>{empty}</Small>;
  return (
    <View style={{ gap: 12 }}>
      {items.map((x) => {
        const pct = Math.round((x.value / total) * 100);
        return (
          <View key={x.label}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 6 }}>
              <Text style={st.barLabel}>{x.label}</Text>
              <Text style={st.barValue}>{x.text || `${pct}%`}</Text>
            </View>
            <View style={st.track}><Grad name="button" style={[st.fill, { width: `${Math.max(2, pct)}%` }]} /></View>
          </View>
        );
      })}
    </View>
  );
}

const st = StyleSheet.create({
  cols: { flexDirection: "row", alignItems: "flex-end", gap: 6 },
  colWrap: { flex: 1, justifyContent: "flex-end" },
  col: { borderRadius: 6 },
  labels: { flexDirection: "row", justifyContent: "space-between", marginTop: 6 },
  axis: { fontSize: 11 },
  barLabel: { fontFamily: F.medium, fontSize: 13.5, color: C.ink },
  barValue: { fontFamily: F.bold, fontSize: 13.5, color: C.ink },
  track: { height: 8, borderRadius: 4, backgroundColor: C.fill, overflow: "hidden" },
  fill: { height: 8, borderRadius: 4 },
});
