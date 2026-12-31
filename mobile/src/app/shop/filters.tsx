// 02 Filters (a sheet over Home): animal, production purpose, breed,
// pickup point (or Near me: nearest first). Each list narrows the next,
// with how many listings each has. Only choices that have listings right
// now are offered.
import { useEffect, useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { api } from "@/lib/api";
import { Button, H1, LinkText } from "@/ui/kit";
import Select, { Choice } from "@/ui/Select";
import { C, S } from "@/ui/theme";

export default function Filters() {
  const p = useLocalSearchParams<Record<string, string>>();
  const kind = p.kind || "livestock";
  const [animal, setAnimal] = useState(p.animal_id || "");
  const [purpose, setPurpose] = useState(p.category_id || "");
  const [breed, setBreed] = useState(p.breed_id || "");
  const [pickup, setPickup] = useState(p.pickup || "");
  const [animals, setAnimals] = useState<Choice[]>([]);
  const [purposes, setPurposes] = useState<Choice[]>([]);
  const [breeds, setBreeds] = useState<Choice[]>([]);
  const [pickups, setPickups] = useState<Choice[]>([]);

  useEffect(() => {
    api(null, `/api/animals?kind=${encodeURIComponent(kind)}`).then(({ data }) =>
      setAnimals((data || []).filter((a: any) => Number(a.livestock_count) > 0).map((a: any) => ({ value: String(a.id), label: a.name, hint: `${a.livestock_count} listed` })))).catch(() => null);
  }, [kind]);

  useEffect(() => {
    const sp = new URLSearchParams({ kind });
    if (animal) sp.set("animal_id", animal);
    if (purpose) sp.set("category_id", purpose);
    api(null, `/api/livestock/filters?${sp}`).then(({ data }) => {
      const live = (x: any) => Number(x.count) > 0;
      setPurposes((data.purposes || []).filter(live).map((x: any) => ({ value: String(x.id), label: x.name, hint: `${x.count} listed` })));
      setBreeds((data.breeds || []).filter(live).map((x: any) => ({ value: String(x.id), label: x.name, hint: `${x.count} listed` })));
    }).catch(() => null);
  }, [kind, animal, purpose]);

  // The pickup points with listings of this kind (and animal, purpose, breed).
  useEffect(() => {
    const sp = new URLSearchParams({ kind });
    if (animal) sp.set("animal_id", animal);
    if (purpose) sp.set("category_id", purpose);
    if (breed) sp.set("breed_id", breed);
    api(null, `/api/pickups?${sp}`).then(({ data }) => {
      const list = [...(data || [])].sort((a: any, b: any) => String(a.province || "").localeCompare(String(b.province || "")) || b.product_count - a.product_count);
      setPickups([
        { value: "", label: "All pickup points" },
        { value: "near", label: "Near me", hint: "Nearest first, using your position" },
        ...list.map((x: any) => ({ value: x.key, label: x.label, hint: [x.province ? `${x.province} Province` : "", `${x.product_count} listed`].filter(Boolean).join(" · ") })),
      ]);
    }).catch(() => null);
  }, [kind, animal, purpose, breed]);

  const apply = (clear = false) => {
    router.dismissTo({
      pathname: "/shop",
      params: clear ? { kind: p.kind || "", animal_id: "", category_id: "", breed_id: "", pickup: "" } : { kind: p.kind || "", animal_id: animal, category_id: purpose, breed_id: breed, pickup },
    });
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.page, paddingHorizontal: S.gutter, paddingTop: S.xl }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: S.lg }}>
        <H1>Filters</H1>
        <LinkText title="Clear" onPress={() => apply(true)} />
      </View>
      <Select placeholder={kind === "livestock" ? "Any animal" : "Any type"} title={kind === "livestock" ? "Animal" : "Type"} value={animal} options={[{ value: "", label: kind === "livestock" ? "Any animal" : "Any type" }, ...animals]}
        onChange={(v) => { setAnimal(v); setPurpose(""); setBreed(""); }} />
      {kind === "livestock" ? (
        <>
          <Select placeholder="Any purpose" title="Production purpose" value={purpose} disabled={!animal} options={[{ value: "", label: "Any purpose" }, ...purposes]}
            onChange={(v) => { setPurpose(v); setBreed(""); }} />
          <Select placeholder="Any breed" title="Breed" value={breed} disabled={!animal || !breeds.length} options={[{ value: "", label: "Any breed" }, ...breeds]} onChange={setBreed} />
        </>
      ) : (
        <Select placeholder="Any kind" title="Kind" value={purpose} disabled={!animal} options={[{ value: "", label: "Any kind" }, ...purposes]} onChange={setPurpose} />
      )}
      <Select placeholder="All pickup points" title="Pickup point" value={pickup}
        options={pickup && !pickups.some((o) => o.value === pickup) ? [...pickups, { value: pickup, label: pickup.replace(/^(at|town):/, "") }] : pickups} onChange={setPickup} />
      <Button title="Show results" onPress={() => apply(false)} style={{ marginTop: S.md }} />
    </View>
  );
}
