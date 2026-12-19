// The admin tables from the design. Wide screens: columns. Phones: each row
// becomes a card (first column as the title, the rest as label: value).
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Empty, Grad, Loading, Small } from "@/ui/kit";
import { C, F, R } from "@/ui/theme";
import { useWide } from "./Shell";

export type Col<T> = { key: string; label: string; flex?: number; render: (row: T) => React.ReactNode; hideNarrow?: boolean; align?: "left" | "right" };

type Props<T> = { columns: Col<T>[]; rows: T[] | null; keyOf: (row: T) => string | number; onPress?: (row: T) => void; empty?: string; actions?: (row: T) => React.ReactNode };

export default function Table<T>({ columns, rows, keyOf, onPress, empty = "Nothing here.", actions }: Props<T>) {
  const wide = useWide();
  if (!rows) return <Loading />;
  if (!rows.length) return <View style={st.card}><Empty art="box" small title={empty} /></View>;
  const cell = (v: React.ReactNode, style?: any) => (typeof v === "string" || typeof v === "number" ? <Text style={[st.cell, style]} numberOfLines={2}>{v}</Text> : v);

  if (!wide) {
    return (
      <View style={{ gap: 10 }}>
        {rows.map((row) => {
          const [first, ...rest] = columns;
          const inner = (
            <View style={st.card}>
              {cell(first.render(row), { fontFamily: F.bold, fontSize: 15 })}
              <View style={{ marginTop: 6, gap: 3 }}>
                {rest.filter((c) => !c.hideNarrow).map((c) => (
                  <View key={c.key} style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                    <Small style={{ width: 96 }}>{c.label}</Small>
                    <View style={{ flex: 1, alignItems: "flex-start" }}>{cell(c.render(row))}</View>
                  </View>
                ))}
              </View>
              {actions ? <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>{actions(row)}</View> : null}
            </View>
          );
          return onPress ? <Pressable key={keyOf(row)} onPress={() => onPress(row)} accessibilityRole="button">{inner}</Pressable> : <View key={keyOf(row)}>{inner}</View>;
        })}
      </View>
    );
  }

  return (
    <View style={st.table}>
      <View style={[st.row, st.headRow]}>
        {columns.map((c) => <Text key={c.key} style={[st.headCell, { flex: c.flex || 1 }, c.align === "right" && { textAlign: "right" }]}>{c.label}</Text>)}
        {actions ? <View style={{ width: 170 }} /> : null}
      </View>
      {rows.map((row, i) => {
        const inner = (
          <View style={[st.row, i < rows.length - 1 && st.line]}>
            {columns.map((c) => <View key={c.key} style={{ flex: c.flex || 1, alignItems: c.align === "right" ? "flex-end" : "flex-start" }}>{cell(c.render(row))}</View>)}
            {actions ? <View style={{ width: 170, flexDirection: "row", gap: 6, justifyContent: "flex-end" }}>{actions(row)}</View> : null}
          </View>
        );
        return onPress ? <Pressable key={keyOf(row)} onPress={() => onPress(row)} accessibilityRole="button" style={({ pressed }) => pressed && { backgroundColor: "#F3F5F0" }}>{inner}</Pressable> : <View key={keyOf(row)}>{inner}</View>;
      })}
    </View>
  );
}

// Small pill buttons for table rows (Approve / Reject / View / Pay).
export function RowButton({ title, onPress, primary }: { title: string; onPress: () => void; primary?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={[st.rb, primary ? { borderWidth: 0 } : null]}>
      {primary ? <Grad name="button" style={StyleSheet.absoluteFill} /> : null}
      <Text style={[st.rbText, primary && { color: "#fff" }]}>{title}</Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  table: { backgroundColor: C.card, borderRadius: R.lg, borderWidth: 1, borderColor: C.line, paddingHorizontal: 14, paddingVertical: 4 },
  card: { backgroundColor: C.card, borderRadius: R.lg, borderWidth: 1, borderColor: C.line, padding: 14 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 12 },
  headRow: { paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  line: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  headCell: { fontFamily: F.medium, fontSize: 12, color: C.muted },
  cell: { fontFamily: F.medium, fontSize: 13.5, color: C.ink },
  rb: { height: 32, paddingHorizontal: 14, borderRadius: R.pill, borderWidth: 1, borderColor: "#D9DDD5", backgroundColor: "#fff", alignItems: "center", justifyContent: "center", overflow: "hidden" },
  rbText: { fontFamily: F.bold, fontSize: 12.5, color: C.ink },
});
