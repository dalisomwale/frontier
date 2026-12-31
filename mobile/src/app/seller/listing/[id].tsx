// Add Listing / Edit Listing, as on the website: the path My Listings /
// Add Listing, then one card with the fields in the website's order (Title,
// Category, Production Purpose, Breed, Type, Quantity, Age, Weight per
// animal, Pickup point, Price, Priced, Description, Photos) and Cancel /
// Submit for review at the bottom. Farm supplies (feed, manure, equipment)
// have no breed, type or age, and are priced in their own units.
import { useCallback, useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { api, ApiError, appendFile, fileUrl } from "@/lib/api";
import { loadSellerPoints, SellerPoint, takeAdded } from "@/lib/pickups";
import PickupSelect from "@/features/PickupSelect";
import { ErrorNote, Loading } from "@/ui/kit";
import PhotoSlots, { Photo } from "@/ui/PhotoSlots";
import Select from "@/ui/Select";
import { F } from "@/ui/theme";
import { GoldButton, OutlineButton, SellerPage, W, WCard, WField, WLabel, WNote, webBox } from "@/features/seller/kit";

type Tax = {
  animals: { id: number; name: string; kind: string }[];
  purposes: { id: number; name: string; animal_id: number }[];
  breeds: { id: number; name: string; category_id: number; animal_id: number; category_name: string }[];
};

// The website's rules (public/js/main.js and admin.js).
const MAX_PHOTOS = 10;
const MAX_WORDS = 50;
const TYPES: Record<string, string[]> = {
  Cattle: ["Bull", "Cow", "Heifer", "Steer", "Calf", "Mixed"],
  Goats: ["Buck", "Doe", "Kid", "Wether", "Mixed"],
  Sheep: ["Ram", "Ewe", "Lamb", "Wether", "Mixed"],
  Pigs: ["Boar", "Sow", "Gilt", "Weaner", "Porker", "Mixed"],
  Poultry: ["Hen", "Cock", "Pullet", "Point-of-lay", "Chicks", "Mixed"],
  GENERIC: ["Male", "Female", "Young", "Mixed"],
};
const KIND_UNITS: Record<string, [string, string][]> = {
  livestock: [["head", "Per head"]],
  feed: [["head", "Per bag"], ["bale", "Per bale"], ["tonne", "Per tonne"]],
  manure: [["head", "Per bag"], ["tonne", "Per tonne"], ["load", "Per truck load"]],
  equipment: [["item", "Each"]],
};
const UNIT_WORDS: Record<string, [string, string]> = { head: ["head", "head"], bird: ["bird", "birds"], bag: ["bag", "bags"], bale: ["bale", "bales"], tonne: ["tonne", "tonnes"], load: ["truck load", "truck loads"], item: ["item", "items"] };
const PURPOSE_LABEL: Record<string, string> = { feed: "Feed Stage", manure: "Kind", equipment: "Kind of Equipment" };
const isSupply = (kind?: string) => Boolean(kind) && kind !== "livestock";
const allBreeds = (name?: string) => String(name || "").toLowerCase().replace(/[^a-z]/g, "") === "dualpurpose";
const unitOf = (kind: string, unit: string) => {
  if (!isSupply(kind)) return "head";
  if (["bale", "tonne", "load", "item"].includes(unit)) return unit;
  return kind === "equipment" ? "item" : "bag";
};
const words = (v: string) => (String(v || "").trim().match(/\S+/g) || []).length;
const kg = (n: number) => Number(n).toLocaleString("en-GB");
const weightLabel = (min: number, max: number | null) => (max === null ? `Over ${kg(min)} kg` : min === max ? `${kg(min)} kg` : !min ? `Under ${kg(max)} kg` : `${kg(min)} – ${kg(max)} kg`);
const plainPrice = (v: any) => (v === null || v === undefined || v === "" ? "" : Number.isInteger(Number(v)) ? String(Number(v)) : Number(v).toFixed(2));

export default function ListingEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === "new";
  const [tax, setTax] = useState<Tax | null>(null);
  const [weights, setWeights] = useState<any>(null);
  const [before, setBefore] = useState<any>(null);
  const [f, setF] = useState<Record<string, string>>({ title: "", animal_id: "", category_id: "", breed_id: "", livestock_type: "", pickup_id: "main", quantity: "", price: "", price_unit: "head", age_months: "", weight_range: "", description: "", item_condition: "" });
  const [photos, setPhotos] = useState<(Photo & { id?: number })[]>([]);
  const [removed, setRemoved] = useState<number[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: string) => (v: string) => setF((x) => ({ ...x, [k]: v }));

  // The seller's pickup points, again on coming back (one may have been
  // added or changed); one just added from here is chosen.
  const [points, setPoints] = useState<SellerPoint[]>([]);
  useFocusEffect(useCallback(() => {
    loadSellerPoints().then((list) => {
      setPoints(list);
      const added = takeAdded();
      if (added && list.some((p) => p.id === added)) setF((x) => ({ ...x, pickup_id: String(added) }));
      else setF((x) => (x.pickup_id === "main" || list.some((p) => String(p.id) === x.pickup_id) ? x : { ...x, pickup_id: "main" }));
    }).catch(() => null);
  }, []));

  useEffect(() => {
    api<Tax>("seller", "/api/seller/taxonomy").then(({ data }) => setTax(data)).catch((e) => setMessage(e.message));
    api(null, "/api/weight-ranges").then(({ data }) => setWeights(data)).catch(() => null);
    if (!isNew) api("seller", `/api/seller/listings/${id}`).then(({ data }) => {
      setBefore(data);
      setF({
        title: data.title || "", animal_id: String(data.animal_id || ""), category_id: String(data.category_id || ""), breed_id: data.breed_id ? String(data.breed_id) : "",
        livestock_type: data.livestock_type || "", pickup_id: data.pickup_id ? String(data.pickup_id) : "main",
        quantity: String(data.quantity ?? ""), price: plainPrice(data.price), price_unit: data.price_unit || "head",
        age_months: data.age_months != null ? String(data.age_months) : "",
        weight_range: data.weight_min != null ? `${Number(data.weight_min)}-${data.weight_max == null ? "" : Number(data.weight_max)}` : "",
        description: data.description || "", item_condition: data.item_condition || "",
      });
      setPhotos((data.images || []).map((im: any) => ({ uri: fileUrl(im.thumb_path || im.image_path) as string, id: im.id, remote: true })));
    }).catch((e) => setMessage(e.message));
  }, [id, isNew]);

  const animal = tax?.animals.find((a) => String(a.id) === f.animal_id);
  const kind = animal?.kind || "livestock";
  const supply = isSupply(kind);
  const purposes = useMemo(() => (tax?.purposes || []).filter((p) => String(p.animal_id) === f.animal_id), [tax, f.animal_id]);
  const purpose = purposes.find((p) => String(p.id) === f.category_id);
  const breeds = useMemo(() => {
    if (!tax || !purpose) return [];
    if (allBreeds(purpose.name)) return tax.breeds.filter((b) => b.animal_id === purpose.animal_id).map((b) => ({ value: String(b.id), label: b.category_id === purpose.id ? b.name : `${b.name} (${b.category_name})` }));
    return tax.breeds.filter((b) => b.category_id === purpose.id).map((b) => ({ value: String(b.id), label: b.name }));
  }, [tax, purpose]);
  const types = useMemo(() => {
    const list = TYPES[animal?.name || ""] || TYPES.GENERIC;
    return f.livestock_type && !list.includes(f.livestock_type) ? [...list, f.livestock_type] : list;
  }, [animal, f.livestock_type]);
  const units = useMemo(() => {
    const list = [...(KIND_UNITS[kind] || KIND_UNITS.livestock)];
    if (before?.price_unit === "lot") list.push(["lot", "For the lot"]);
    return list;
  }, [kind, before]);
  const unit = unitOf(kind, f.price_unit);
  const weightOptions = useMemo(() => {
    const cls = weights && f.animal_id ? weights.animals[f.animal_id] : null;
    const list: { value: string; label: string }[] = ((cls && (weights.ranges[`${cls}:${f.price_unit}`] || weights.ranges[cls])) || []).map((r: any) => ({ value: r.value, label: r.label }));
    // A weight Frontier has since changed stays selectable for this listing.
    const saved = before && String(before.animal_id) === f.animal_id && before.weight_min != null ? `${Number(before.weight_min)}-${before.weight_max == null ? "" : Number(before.weight_max)}` : "";
    if (saved && !list.some((o) => o.value === saved)) list.push({ value: saved, label: weightLabel(Number(before.weight_min), before.weight_max == null ? null : Number(before.weight_max)) });
    return list;
  }, [weights, f.animal_id, f.price_unit, before]);

  // A new category: its first unit, and a weight from its own list.
  function pickAnimal(v: string) {
    const next = tax?.animals.find((a) => String(a.id) === v);
    const nextUnits = KIND_UNITS[next?.kind || "livestock"] || KIND_UNITS.livestock;
    setF((x) => ({
      ...x, animal_id: v, category_id: "", breed_id: "", livestock_type: "", weight_range: "",
      price_unit: nextUnits.some(([u]) => u === x.price_unit) || x.price_unit === "lot" ? x.price_unit : nextUnits[0][0],
      ...(isSupply(next?.kind) ? { age_months: "" } : {}), ...(next?.kind !== "equipment" ? { item_condition: "" } : {}),
    }));
  }

  function changePhotos(next: (Photo & { id?: number })[]) {
    const gone = photos.filter((p) => p.id && !next.includes(p)).map((p) => p.id as number);
    if (gone.length) setRemoved((r) => [...r, ...gone]);
    setPhotos(next);
  }

  async function submit() {
    setErrors({});
    setMessage("");
    if (words(f.description) > MAX_WORDS) { setErrors({ description: `Keep the description to ${MAX_WORDS} words.` }); setMessage("Please check the highlighted fields."); return; }
    setBusy(true);
    try {
      const form = new FormData();
      const fields: Record<string, string> = { ...f };
      if (supply) { delete fields.breed_id; delete fields.livestock_type; delete fields.age_months; }
      if (kind !== "equipment") delete fields.item_condition;
      if (f.price_unit === "tonne") fields.weight_range = "";
      if (!weightOptions.some((o) => o.value === fields.weight_range)) fields.weight_range = "";
      Object.entries(fields).forEach(([k, v]) => form.append(k, v.trim()));
      for (const p of photos.filter((x) => !x.remote)) await appendFile(form, "images", p);
      if (!isNew) {
        form.append("remove_image_ids", JSON.stringify(removed));
        form.append("image_order", JSON.stringify(photos.filter((p) => p.id).map((p) => p.id)));
      }
      if (isNew) await api("seller", "/api/seller/listings", { body: form, form: true });
      else await api("seller", `/api/seller/listings/${id}`, { method: "PUT", body: form, form: true });
      router.back();
    } catch (e) {
      const err = e as ApiError;
      setErrors(err.errors || {});
      setMessage(Object.keys(err.errors || {}).length ? "Please check the highlighted fields." : err.message);
    } finally {
      setBusy(false);
    }
  }

  const title = isNew ? "Add Listing" : "Edit Listing";
  const crumbs = [
    { label: "My Listings", onPress: () => router.navigate("/seller/listings") },
    ...(isNew ? [{ label: "Add Listing" }] : [{ label: before?.title || "Listing", onPress: () => router.back() }, { label: "Edit" }]),
  ];
  if (!tax || (!isNew && !before)) {
    return <SellerPage title={title} crumbs={crumbs}>{message ? <ErrorNote message={message} /> : <Loading />}</SellerPage>;
  }

  const live = before?.status === "published";
  const info = !before || (before.review_status === "approved" && live) ? ""
    : before.review_status === "approved" ? "Changes you save are kept. Submit it for review to bring it back to the website."
    : before.review_status === "pending" ? "This listing is waiting for review. Saving updates what our team will review."
    : "Saving sends this listing to our team for review.";
  const sentBack = before && ["rejected", "changes_requested"].includes(before.review_status) && before.review_note;
  const n = words(f.description);

  return (
    <SellerPage
      title={title}
      crumbs={crumbs}
      footer={
        <View style={st.actions}>
          <OutlineButton title="Cancel" onPress={() => router.back()} style={{ flex: 1 }} />
          <GoldButton title={isNew ? "Submit for review" : before.review_status === "approved" ? "Save changes" : "Save and send for review"} onPress={submit} loading={busy} style={{ flex: 1.9 }} />
        </View>
      }
    >
      {message ? <ErrorNote message={message} /> : null}
      <WCard>
        {sentBack ? (
          <View style={st.sentBack}>
            <Text style={st.sentBackTitle}>Changes needed</Text>
            <Text style={st.infoText}>{before.review_note}</Text>
          </View>
        ) : null}
        {info ? <View style={st.info}><Text style={st.infoText}>{info}</Text></View> : null}

        <WField label="Title" required value={f.title} onChangeText={set("title")} maxLength={200} error={errors.title} />

        <View style={st.field}>
          <WLabel label="Category" required />
          <Select boxStyle={webBox(errors.animal_id)} placeholder="Select category" title="Category" value={f.animal_id}
            options={tax.animals.map((a) => ({ value: String(a.id), label: a.name }))} onChange={pickAnimal} />
          <WNote error={errors.animal_id} />
        </View>
        <View style={st.field}>
          <WLabel label={PURPOSE_LABEL[kind] || "Production Purpose"} required />
          <Select boxStyle={webBox(errors.category_id)} disabled={!f.animal_id} title={PURPOSE_LABEL[kind] || "Production Purpose"} value={f.category_id}
            placeholder={!f.animal_id ? "Select a category first" : supply ? (kind === "feed" ? "Select feed stage" : "Select kind") : "Select purpose"}
            options={purposes.map((p) => ({ value: String(p.id), label: p.name }))} onChange={(v) => setF((x) => ({ ...x, category_id: v, breed_id: "" }))} />
          <WNote error={errors.category_id} />
        </View>
        {!supply ? (
          <View style={st.field}>
            <WLabel label="Breed" required />
            <Select boxStyle={webBox(errors.breed_id)} disabled={!f.category_id || !breeds.length} title="Breed" value={f.breed_id}
              placeholder={f.category_id ? (breeds.length ? "Select breed" : "No breeds listed") : "Select a purpose first"}
              options={breeds} onChange={set("breed_id")} />
            <WNote error={errors.breed_id} />
          </View>
        ) : null}

        <View style={st.row}>
          {!supply ? (
            <View style={[st.field, st.half]}>
              <WLabel label="Type" />
              <Select boxStyle={webBox(errors.livestock_type)} title="Type" placeholder="Not specified" value={f.livestock_type}
                options={[{ value: "", label: "Not specified" }, ...types.map((t) => ({ value: t, label: t }))]} onChange={set("livestock_type")} />
              <WNote error={errors.livestock_type} />
            </View>
          ) : null}
          <WField box={st.half} label={supply ? `Quantity (${UNIT_WORDS[unit][1]})` : "Quantity"} required value={f.quantity} onChangeText={set("quantity")}
            keyboardType="number-pad" error={errors.quantity} />
        </View>
        <View style={st.row}>
          {!supply ? (
            <WField box={st.half} label="Age (months)" required value={f.age_months} onChangeText={set("age_months")} keyboardType="number-pad" error={errors.age_months} />
          ) : null}
          {f.price_unit !== "tonne" ? (
            <View style={[st.field, st.half]}>
              <WLabel label={({ bag: "Weight per bag", bale: "Weight per bale", load: "Size of a load", item: "Weight of each item" } as Record<string, string>)[unit] || "Weight per animal"} required />
              <Select boxStyle={webBox(errors.weight_range)} disabled={!f.animal_id} title="Weight" value={f.weight_range}
                placeholder={f.animal_id ? "Choose the weight" : "Choose the category first"} options={weightOptions} onChange={set("weight_range")} />
              <WNote error={errors.weight_range} />
            </View>
          ) : null}
        </View>
        {kind === "equipment" ? (
          <View style={st.field}>
            <WLabel label="Condition" required />
            <Select boxStyle={webBox(errors.item_condition)} title="Condition" placeholder="Choose" value={f.item_condition}
              options={[{ value: "new", label: "New" }, { value: "used", label: "Used" }]} onChange={set("item_condition")} />
            <WNote error={errors.item_condition} />
          </View>
        ) : null}

        <View style={st.field}>
          <WLabel label="Pickup point" required />
          <PickupSelect boxStyle={webBox(errors.pickup_id)} value={f.pickup_id} points={points} onChange={set("pickup_id")}
            onAdd={() => router.push({ pathname: "/seller/pickup", params: { id: "new" } })} onManage={() => router.push("/seller/pickup-points")} />
          <WNote help="Where customers and transport providers collect it." error={errors.pickup_id} />
        </View>

        <View style={st.row}>
          <WField box={{ flex: 1.3 }} label="Price (K)" required prefix="K" placeholder="e.g. 18500" value={f.price} onChangeText={set("price")}
            keyboardType="decimal-pad" maxLength={15} error={errors.price} />
          <View style={[st.field, { flex: 1 }]}>
            <WLabel label="Priced" />
            <Select boxStyle={webBox(errors.price_unit)} title="Priced" placeholder="Choose" value={f.price_unit}
              options={units.map(([value, label]) => ({ value, label }))} onChange={(v) => setF((x) => ({ ...x, price_unit: v }))} />
            <WNote error={errors.price_unit} />
          </View>
        </View>

        <WField label="Description" multiline value={f.description} onChangeText={set("description")} maxLength={5000} error={errors.description} />
        <Text style={[st.words, n > MAX_WORDS && { color: W.red, fontFamily: F.semibold }]}>{`${n} / ${MAX_WORDS} words`}</Text>

        <WLabel label="Photos" required right={<Text style={st.count}>{`${photos.length} / ${MAX_PHOTOS}`}</Text>} />
        <PhotoSlots photos={photos} onChange={changePhotos} max={MAX_PHOTOS} error={errors.images} />
        <WNote help={`Up to ${MAX_PHOTOS} clear photos. The first one is the cover.`} error={errors.images} />
      </WCard>
    </SellerPage>
  );
}

const st = StyleSheet.create({
  actions: { flexDirection: "row", gap: 10 },
  field: { marginBottom: 14 },
  row: { flexDirection: "row", gap: 12 },
  half: { flex: 1, minWidth: 0 },
  info: { backgroundColor: "#EFF6FF", borderRadius: 10, padding: 12, marginBottom: 14 },
  infoText: { fontFamily: F.regular, fontSize: 13.5, color: W.text, lineHeight: 19 },
  sentBack: { backgroundColor: "#FEF7E0", borderRadius: 10, padding: 12, marginBottom: 10, gap: 4 },
  sentBackTitle: { fontFamily: F.bold, fontSize: 13.5, color: W.amber },
  words: { fontFamily: F.regular, fontSize: 12.5, color: W.muted, marginTop: -8, marginBottom: 14 },
  count: { fontFamily: F.regular, fontSize: 12.5, color: W.muted },
});
