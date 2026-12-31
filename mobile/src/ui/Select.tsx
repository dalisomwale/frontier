// A dropdown field (as in the design's Filters and New listing): tapping it
// opens a sheet with the choices.
import { useState } from "react";
import { FlatList, Modal, Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Check, ChevronDown } from "lucide-react-native";
import { H2, Label, Small } from "./kit";
import { C, F, R, S } from "./theme";

export type Choice = { value: string; label: string; hint?: string };

type Props = {
  value: string | null | undefined;
  options: Choice[];
  onChange: (v: string) => void;
  placeholder: string;
  title?: string;
  label?: string;
  error?: string;
  disabled?: boolean;
  // Overrides the field's look (the seller screens use the website's white boxes).
  boxStyle?: StyleProp<ViewStyle>;
};

export default function Select({ value, options, onChange, placeholder, title, label, error, disabled, boxStyle }: Props) {
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value);
  return (
    <View style={{ marginBottom: S.sm }}>
      {label ? <Label style={{ marginBottom: 6 }}>{label}</Label> : null}
      <Pressable
        onPress={() => !disabled && setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${label || title || placeholder}: ${current ? current.label : "not chosen"}`}
        style={[st.field, error ? st.fieldError : null, boxStyle, disabled && { opacity: 0.5 }]}
      >
        <Text style={[st.value, !current && { color: C.faint }]} numberOfLines={1}>{current ? current.label : placeholder}</Text>
        <ChevronDown size={18} color={C.ink} />
      </Pressable>
      {error ? <Small style={{ color: C.redText, marginTop: 4 }}>{error}</Small> : null}
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable style={st.scrim} onPress={() => setOpen(false)} accessibilityLabel="Close" />
        <SafeAreaView edges={["bottom"]} style={st.sheet}>
          <View style={st.grip} />
          <H2 style={{ paddingHorizontal: S.gutter, marginBottom: S.sm }}>{title || placeholder}</H2>
          <FlatList
            data={options}
            keyExtractor={(o) => o.value}
            style={{ maxHeight: 420 }}
            renderItem={({ item }) => {
              const on = item.value === value;
              return (
                <Pressable onPress={() => { onChange(item.value); setOpen(false); }} accessibilityRole="radio" accessibilityState={{ selected: on }} style={st.option}>
                  <View style={{ flex: 1 }}>
                    <Text style={[st.optionText, on && { color: C.green, fontFamily: F.bold }]}>{item.label}</Text>
                    {item.hint ? <Small>{item.hint}</Small> : null}
                  </View>
                  {on ? <Check size={18} color={C.green} /> : null}
                </Pressable>
              );
            }}
          />
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const st = StyleSheet.create({
  field: { minHeight: 50, borderRadius: R.md, backgroundColor: C.fill, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderColor: "transparent" },
  fieldError: { borderColor: "#F2B8B5", backgroundColor: "#FBF1F0" },
  value: { flex: 1, fontFamily: F.medium, fontSize: 15, color: C.ink },
  scrim: { flex: 1, backgroundColor: "rgba(16,24,16,0.35)" },
  sheet: { backgroundColor: C.page, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 10, paddingBottom: 8 },
  grip: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: "#CBD3C6", marginBottom: 12 },
  option: { flexDirection: "row", alignItems: "center", paddingHorizontal: S.gutter, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  optionText: { fontFamily: F.medium, fontSize: 15, color: C.ink },
});
