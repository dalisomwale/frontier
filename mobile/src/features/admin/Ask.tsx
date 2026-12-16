// A small dialog asking for a note (rejecting a listing or seller needs a
// reason; the person is told).
import { useState } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import { Button, Field, H2, Small } from "@/ui/kit";
import { C, R, S } from "@/ui/theme";

type Props = { visible: boolean; title: string; hint?: string; confirm: string; danger?: boolean; required?: boolean; onCancel: () => void; onConfirm: (note: string) => Promise<void> | void };

export default function Ask({ visible, title, hint, confirm, required = true, onCancel, onConfirm }: Props) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <Pressable style={st.scrim} onPress={onCancel} accessibilityLabel="Close" />
      <View style={st.box}>
        <H2>{title}</H2>
        {hint ? <Small style={{ marginTop: 4, marginBottom: S.md }}>{hint}</Small> : <View style={{ height: S.md }} />}
        <Field placeholder={required ? "Reason (the person is told)" : "Note (optional)"} value={note} onChangeText={setNote} multiline error={error} />
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Button title="Cancel" variant="outline" style={{ flex: 1 }} onPress={onCancel} />
          <Button title={confirm} style={{ flex: 1 }} loading={busy} onPress={async () => {
            if (required && !note.trim()) return setError("Please give a reason.");
            setBusy(true);
            setError("");
            try { await onConfirm(note.trim()); setNote(""); } catch (e: any) { setError(e.message); } finally { setBusy(false); }
          }} />
        </View>
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  scrim: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(16,24,16,0.4)" },
  box: { position: "absolute", left: 20, right: 20, top: "25%", maxWidth: 480, alignSelf: "center", backgroundColor: C.page, borderRadius: R.lg, padding: S.xl },
});
