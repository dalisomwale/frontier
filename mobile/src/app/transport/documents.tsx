// The provider's papers: what's on file, and uploading more.
import { useCallback, useEffect, useState } from "react";
import { useFocusEffect } from "expo-router";
import { FileText } from "lucide-react-native";
import { api, ApiError, appendFile } from "@/lib/api";
import { shortDate } from "@/lib/format";
import { Button, Empty, ErrorNote, H2, Loading, Note, Row, Screen } from "@/ui/kit";
import DocPicker, { Doc } from "@/ui/DocPicker";
import { C, S } from "@/ui/theme";

export default function Documents() {
  const [list, setList] = useState<any[] | null>(null);
  const [types, setTypes] = useState<Record<string, string>>({});
  const [docs, setDocs] = useState<Doc[]>([]);
  const [message, setMessage] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      const res = await api<any[]>("transport", "/api/transport/me/documents");
      setList(res.data);
      setTypes(res.types || {});
    } catch (e: any) {
      setMessage(e.message);
    }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function upload() {
    if (!docs.length) return;
    setBusy(true);
    setMessage("");
    try {
      const form = new FormData();
      for (const d of docs) { await appendFile(form, "documents", d); form.append("doc_types", d.type); }
      const res = await api("transport", "/api/transport/me/documents", { body: form, form: true });
      setDone(res.message || "Uploaded.");
      setDocs([]);
      load();
    } catch (e) {
      setMessage((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen back="back" title="Documents" footer={docs.length ? <Button title="Upload" onPress={upload} loading={busy} /> : null}>
      {message ? <ErrorNote message={message} /> : null}
      {done ? <Note tone="good">{done}</Note> : null}
      {!list ? <Loading /> : !list.length ? <Empty title="No documents yet" /> : list.map((d, i) => (
        <Row key={d.id} icon={<FileText size={18} color={C.green} />} title={d.type_label} subtitle={`${d.original_name || ""}${d.driver_name ? ` · ${d.driver_name}` : ""} · ${shortDate(d.created_at)}`} last={i === list.length - 1} />
      ))}
      <H2 style={{ marginTop: S.xl, marginBottom: S.sm }}>Add documents</H2>
      <DocPicker docs={docs} onChange={setDocs} types={types} defaultType="nrc" />
    </Screen>
  );
}
