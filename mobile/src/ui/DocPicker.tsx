// Papers (NRC, licence, permits): a PDF or a photo from the phone, with its
// type chosen from the list the server gives.
import { Alert, Pressable, StyleSheet, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { FileText, X } from "lucide-react-native";
import { shrinkPhoto } from "@/lib/photo";
import { Small, Txt } from "./kit";
import Select from "./Select";
import { C, F, R } from "./theme";

export type Doc = { uri: string; name: string; mimeType: string; type: string };

const MAX_BYTES = 12 * 1024 * 1024;
type Picked = { uri: string; name: string; mimeType: string };
export async function pickFile(): Promise<Picked | null> {
  try {
    return await chooseFile();
  } catch {
    Alert.alert("We couldn't open that file", "Please try again, or choose another one.");
    return null;
  }
}
async function chooseFile(): Promise<Picked | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: ["application/pdf", "image/jpeg", "image/png", "image/webp"], copyToCacheDirectory: true });
  if (res.canceled || !res.assets?.length) return null;
  const a = res.assets[0];
  const mimeType = a.name?.toLowerCase().endsWith(".pdf") ? "application/pdf" : a.mimeType || "image/jpeg";
  const file = mimeType.startsWith("image/") ? await shrinkPhoto({ uri: a.uri, name: a.name, mimeType }) : { uri: a.uri, name: a.name || "document.pdf", mimeType };
  // The server takes files up to 12 MB: said now, not after a long upload.
  if (file.mimeType === "application/pdf" && (a.size || 0) > MAX_BYTES) {
    Alert.alert("This file is too large", "Please choose a file under 12 MB, or take a photo of the document.");
    return null;
  }
  return file;
}

type Props = { docs: Doc[]; onChange: (d: Doc[]) => void; types: Record<string, string>; defaultType?: string; error?: string; max?: number };

export default function DocPicker({ docs, onChange, types, defaultType = "other", error, max = 6 }: Props) {
  const options = Object.entries(types).map(([value, label]) => ({ value, label }));
  return (
    <View style={{ gap: 8 }}>
      {docs.map((d, i) => (
        <View key={`${d.uri}${i}`} style={st.doc}>
          <FileText size={18} color={C.green} />
          <View style={{ flex: 1 }}>
            <Txt style={{ fontFamily: F.semibold, fontSize: 14 }} numberOfLines={1}>{d.name}</Txt>
            <Select placeholder="What is it?" title="Document type" value={d.type} options={options}
              onChange={(v) => onChange(docs.map((x, j) => (j === i ? { ...x, type: v } : x)))} />
          </View>
          <Pressable onPress={() => onChange(docs.filter((_, j) => j !== i))} accessibilityRole="button" accessibilityLabel={`Remove ${d.name}`} hitSlop={8}>
            <X size={18} color={C.muted} />
          </Pressable>
        </View>
      ))}
      {docs.length < max ? (
        <Pressable
          onPress={async () => { const f = await pickFile(); if (f) onChange([...docs, { ...f, type: defaultType }]); }}
          accessibilityRole="button" style={[st.add, error ? { borderColor: "#E9A39E" } : null]}>
          <FileText size={18} color={C.green} />
          <Txt style={{ fontFamily: F.bold, color: C.green, fontSize: 14 }}>Add a document (PDF or photo)</Txt>
        </Pressable>
      ) : null}
      {error ? <Small style={{ color: C.redText }}>{error}</Small> : null}
    </View>
  );
}

const st = StyleSheet.create({
  doc: { flexDirection: "row", alignItems: "flex-start", gap: 10, backgroundColor: "#fff", borderWidth: 1, borderColor: C.line, borderRadius: R.md, padding: 12 },
  add: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1.5, borderStyle: "dashed", borderColor: "#B9C7B3", borderRadius: R.md, padding: 14, justifyContent: "center" },
});

// One fixed paper ("Your NRC"): a box to add it, then its name with a cross.
export function DocSlot({ label, type, doc, onChange, error }: { label: string; type: string; doc?: Doc; onChange: (d: Doc | null) => void; error?: string }) {
  return (
    <View style={{ marginBottom: 10 }}>
      {doc ? (
        <View style={[st.doc, { alignItems: "center" }]}>
          <FileText size={18} color={C.green} />
          <View style={{ flex: 1 }}>
            <Small style={{ color: C.muted }}>{label.charAt(0).toUpperCase() + label.slice(1)}</Small>
            <Txt style={{ fontFamily: F.semibold, fontSize: 14 }} numberOfLines={1}>{doc.name}</Txt>
          </View>
          <Pressable onPress={() => onChange(null)} accessibilityRole="button" accessibilityLabel={`Remove ${label}`} hitSlop={8}>
            <X size={18} color={C.muted} />
          </Pressable>
        </View>
      ) : (
        <Pressable onPress={async () => { const f = await pickFile(); if (f) onChange({ ...f, type }); }}
          accessibilityRole="button" accessibilityLabel={`Upload ${label}`} style={[st.add, error ? { borderColor: "#E9A39E" } : null]}>
          <FileText size={18} color={C.green} />
          <Txt style={{ fontFamily: F.bold, color: C.green, fontSize: 14 }}>Upload {label}</Txt>
        </Pressable>
      )}
      {error ? <Small style={{ color: C.redText, marginTop: 4 }}>{error}</Small> : null}
    </View>
  );
}
