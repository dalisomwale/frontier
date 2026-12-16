// Admin 09 Categories and breeds: Animals → Production purpose → Breeds,
// each column narrowing the next. Add a new animal, purpose or breed.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { ChevronRight } from "lucide-react-native";
import { api, ApiError } from "@/lib/api";
import Shell, { useWide } from "@/features/admin/Shell";
import { Button, Chips, ErrorNote, Field, H2, Loading, Note, Small } from "@/ui/kit";
import { C, F, R, S } from "@/ui/theme";

type Level = "animal" | "purpose" | "breed";
const KINDS: [string, string][] = [["livestock", "Livestock"], ["feed", "Feed"], ["manure", "Manure"], ["equipment", "Equipment"]];

export default function AdminCategories() {
  const wide = useWide();
  const [q, setQ] = useState("");
  const [animals, setAnimals] = useState<any[] | null>(null);
  const [purposes, setPurposes] = useState<any[]>([]);
  const [breeds, setBreeds] = useState<any[]>([]);
  const [animal, setAnimal] = useState<number | null>(null);
  const [purpose, setPurpose] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const [a, c, b] = await Promise.all([api<any[]>("admin", "/api/admin/animals"), api<any[]>("admin", "/api/admin/categories"), api<any[]>("admin", "/api/admin/breeds")]);
      setAnimals(a.data);
      setPurposes(c.data);
      setBreeds(b.data);
      setAnimal((cur) => cur ?? a.data?.[0]?.id ?? null);
    } catch (e: any) {
      setError(e.message);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const s = q.toLowerCase();
  const match = (x: any) => !s || String(x.name).toLowerCase().includes(s);
  const ps = useMemo(() => purposes.filter((p) => p.animal_id === animal), [purposes, animal]);
  const bs = useMemo(() => breeds.filter((b) => b.category_id === purpose), [breeds, purpose]);
  useEffect(() => { if (purpose && !ps.some((p) => p.id === purpose)) setPurpose(null); }, [ps, purpose]);

  const column = (title: string, items: any[], selected: number | null, onPick: ((id: number) => void) | null, note: (x: any) => string) => (
    <View style={[st.col, wide && { flex: 1 }]}>
      <Small style={{ fontFamily: F.semibold, marginBottom: 6 }}>{title}</Small>
      {!items.length ? <Small style={{ paddingVertical: 8 }}>Nothing here yet.</Small> : items.filter(match).map((x) => {
        const on = x.id === selected;
        return (
          <Pressable key={x.id} onPress={onPick ? () => onPick(x.id) : undefined} accessibilityRole={onPick ? "button" : undefined} style={[st.item, on && st.itemOn]}>
            <View style={{ flex: 1 }}>
              <Text style={[st.itemText, on && { fontFamily: F.bold }]}>{x.name}{x.status === "inactive" ? " (off)" : ""}</Text>
              <Small>{note(x)}</Small>
            </View>
            {onPick ? <ChevronRight size={16} color={C.muted} /> : null}
          </Pressable>
        );
      })}
    </View>
  );

  return (
    <Shell active="categories" title="Categories and breeds" search={{ value: q, onChange: setQ }} action={<Button title="Add" small onPress={() => setAdding(true)} />}>
      {error ? <ErrorNote message={error} onRetry={load} /> : null}
      {done ? <Note tone="good">{done}</Note> : null}
      {!animals ? <Loading /> : (
        <View style={{ flexDirection: wide ? "row" : "column", gap: S.md, alignItems: "flex-start" }}>
          {column("Animals", animals, animal, (id) => { setAnimal(id); setPurpose(null); }, (x) => `${x.livestock_count || 0} listings`)}
          {column("Production purpose", ps, purpose, setPurpose, (x) => `${x.breed_count || 0} breeds · ${x.livestock_count || 0} listings`)}
          {column("Breeds", bs, null, null, (x) => `${x.livestock_count || 0} listings`)}
        </View>
      )}
      {adding ? (
        <AddSheet animal={animals?.find((a) => a.id === animal)} purpose={purposes.find((p) => p.id === purpose)}
          onClose={() => setAdding(false)} onAdded={(m) => { setAdding(false); setDone(m); load(); }} />
      ) : null}
    </Shell>
  );
}

function AddSheet({ animal, purpose, onClose, onAdded }: { animal?: any; purpose?: any; onClose: () => void; onAdded: (m: string) => void }) {
  const [level, setLevel] = useState<Level>(purpose ? "breed" : animal ? "purpose" : "animal");
  const [name, setName] = useState("");
  const [kind, setKind] = useState("livestock");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const levels: [Level, string][] = [["animal", "Animal"], ...(animal ? [["purpose", `Purpose for ${animal.name}`] as [Level, string]] : []), ...(purpose ? [["breed", `Breed for ${purpose.name}`] as [Level, string]] : [])];

  async function add() {
    setBusy(true);
    setError("");
    try {
      if (level === "animal") await api("admin", "/api/admin/animals", { body: { name: name.trim(), kind } });
      if (level === "purpose") await api("admin", "/api/admin/categories", { body: { name: name.trim(), animal_id: animal.id } });
      if (level === "breed") await api("admin", "/api/admin/breeds", { body: { name: name.trim(), category_id: purpose.id } });
      onAdded(`${name.trim()} added.`);
    } catch (e) {
      const err = e as ApiError;
      setError(err.errors?.name || err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={st.scrim} onPress={onClose} accessibilityLabel="Close" />
      <View style={st.box}>
        <ScrollView contentContainerStyle={{ padding: S.xl, gap: S.sm }} keyboardShouldPersistTaps="handled">
          <H2>Add</H2>
          <Chips options={levels} value={level} onChange={setLevel} />
          {level === "animal" ? <Chips options={KINDS} value={kind} onChange={setKind} /> : null}
          <Field placeholder="Name" value={name} onChangeText={setName} error={error} box={{ marginTop: S.sm }} />
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Button title="Cancel" variant="outline" style={{ flex: 1 }} onPress={onClose} />
            <Button title="Add" style={{ flex: 1 }} loading={busy} disabled={!name.trim()} onPress={add} />
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  col: { alignSelf: "stretch", backgroundColor: C.card, borderRadius: R.lg, borderWidth: 1, borderColor: C.line, padding: 12 },
  item: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 10, paddingVertical: 9, borderRadius: 10 },
  itemOn: { backgroundColor: "#EEF1EA" },
  itemText: { fontFamily: F.medium, fontSize: 14, color: C.ink },
  scrim: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(16,24,16,0.4)" },
  box: { position: "absolute", left: 16, right: 16, top: "20%", maxWidth: 520, alignSelf: "center", backgroundColor: C.page, borderRadius: R.lg },
});
