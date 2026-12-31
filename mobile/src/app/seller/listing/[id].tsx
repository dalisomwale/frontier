// Seller 03 New listing (and editing one), in short labelled sections with
// an icon each: photos, what it is, how many and the price (with what
// customers will see), the pickup point it's collected from, and extra
// details. Submitted listings go to
// Frontier for review. Once a listing has been live, its price and quantity
// are fixed.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";
import { Camera, Coins, MapPin, NotebookPen, Tag } from "lucide-react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { api, ApiError, appendFile, fileUrl } from "@/lib/api";
import { kwacha, timeAgo } from "@/lib/format";
import { loadSellerPoints, SellerPoint, takeAdded } from "@/lib/pickups";
import PickupSelect from "@/features/PickupSelect";
import { Badge, Button, ErrorNote, Field, H1, Label, LinkText, Loading, Options, Screen, Small, Thumb, Txt } from "@/ui/kit";
import PhotoSlots, { Photo } from "@/ui/PhotoSlots";
import Select from "@/ui/Select";
import { C, F, S } from "@/ui/theme";
import { listingState } from "../(tabs)/listings";

type Tax = { animals: { id: number; name: string; kind: string }[]; purposes: { id: number; name: string; animal_id: number }[]; breeds: { id: number; name: string; category_id: number }[] };
const UNITS: [string, string][] = [["head", "Each"], ["lot", "Whole lot"]];
const SUPPLY_UNITS: [string, string][] = [["item", "Item"], ["bale", "Bale"], ["tonne", "Tonne"], ["load", "Load"]];
const PER: Record<string, string> = { head: "each", lot: "for the whole lot", item: "per item", bale: "per bale", tonne: "per tonne", load: "per load" };

// A section of the form: a round icon and a short heading.
function Part({ icon, title, first }: { icon: React.ReactNode; title: string; first?: boolean }) {
  return (
    <View style={[st.part, first && { marginTop: S.sm }]}>
      <View style={st.partIcon}>{icon}</View>
      <Text style={st.partTitle} accessibilityRole="header">{title}</Text>
    </View>
  );
}

export default function ListingEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === "new";
  const [tax, setTax] = useState<Tax | null>(null);
  const [weights, setWeights] = useState<any>(null);
  const [before, setBefore] = useState<any>(null);
  const [f, setF] = useState<Record<string, string>>({ title: "", animal_id: "", category_id: "", breed_id: "", pickup_id: "main", quantity: "", price: "", price_unit: "head", age_months: "", weight_range: "", description: "", item_condition: "" });
  const [photos, setPhotos] = useState<(Photo & { id?: number })[]>([]);
  const [removed, setRemoved] = useState<number[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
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
        pickup_id: data.pickup_id ? String(data.pickup_id) : "main", quantity: String(data.quantity ?? ""), price: data.price ? String(Number(data.price)) : "", price_unit: data.price_unit || "head",
        age_months: data.age_months != null ? String(data.age_months) : "", weight_range: data.weight_min ? `${Math.round(data.weight_min)}-${data.weight_max ? Math.round(data.weight_max) : ""}` : "",
        description: data.description || "", item_condition: data.item_condition || "",
      });
      setPhotos((data.images || []).map((im: any) => ({ uri: fileUrl(im.thumb_path || im.image_path) as string, id: im.id, remote: true })));
    }).catch((e) => setMessage(e.message));
  }, [id, isNew]);

  const animal = tax?.animals.find((a) => String(a.id) === f.animal_id);
  const livestock = !animal || animal.kind === "livestock";
  const purposes = useMemo(() => (tax?.purposes || []).filter((p) => String(p.animal_id) === f.animal_id), [tax, f.animal_id]);
  const breeds = useMemo(() => (tax?.breeds || []).filter((b) => String(b.category_id) === f.category_id), [tax, f.category_id]);
  const weightClass = weights && f.animal_id ? weights.animals[f.animal_id] : null;
  const weightOptions = weightClass && weights.ranges[weightClass] ? weights.ranges[weightClass] : [];

  function changePhotos(next: (Photo & { id?: number })[]) {
    const gone = photos.filter((p) => p.id && !next.includes(p)).map((p) => p.id as number);
    if (gone.length) setRemoved((r) => [...r, ...gone]);
    setPhotos(next);
  }

  async function submit() {
    setBusy(true);
    setErrors({});
    setMessage("");
    try {
      const form = new FormData();
      const fields: Record<string, string> = { ...f };
      if (livestock) delete fields.item_condition; else { delete fields.age_months; delete fields.breed_id; }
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

  function remove() {
    Alert.alert("Delete this listing?", "It will be removed from the marketplace.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: async () => {
        try { await api("seller", `/api/seller/listings/${id}`, { method: "DELETE" }); router.back(); } catch (e: any) { setMessage(e.message); }
      } },
    ]);
  }

  if (!tax || (!isNew && !before)) return <Screen back="close" title={isNew ? "New listing" : "Listing"}>{message ? <ErrorNote message={message} /> : <Loading />}</Screen>;

  const [stateLabel] = before ? listingState(before) : [""];
  const sentBack = before && ["rejected", "changes_requested"].includes(before.review_status) && before.review_note;

  // Seller 07 Changes needed: what Frontier asked for, then the editor.
  if (sentBack && !editing) {
    return (
      <Screen back="back" footer={<Button title="Edit listing" onPress={() => setEditing(true)} />}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 14, marginTop: S.md }}>
          <Thumb uri={photos[0]?.uri} size={58} radius={14} />
          <View style={{ flex: 1 }}><H1 numberOfLines={2} style={{ fontSize: 24, lineHeight: 30 }}>{before.title}</H1></View>
        </View>
        <View style={{ backgroundColor: "#FEF7E0", borderRadius: 18, padding: 16, marginTop: S.lg, gap: 8 }}>
          <View style={{ alignSelf: "flex-start" }}><Badge label={stateLabel} tone="warn" /></View>
          <Txt style={{ fontSize: 15, lineHeight: 21 }}>{before.review_note}</Txt>
          <Small>Frontier · {timeAgo(before.updated_at || before.submitted_at)}</Small>
        </View>
      </Screen>
    );
  }

  return (
    <Screen
      back="close"
      title={isNew ? "New listing" : "Edit listing"}
      subtitle={before ? (sentBack ? stateLabel : `${stateLabel}${before.review_note ? ` · ${before.review_note}` : ""}`) : undefined}
      footer={
        <>
          <Button title={isNew || before?.review_status !== "approved" ? "Submit for review" : "Save"} onPress={submit} loading={busy} />
          {!isNew ? <View style={{ alignItems: "center", paddingVertical: 6 }}><LinkText title="Delete listing" tone="orange" onPress={remove} /></View> : null}
        </>
      }
    >
      {message ? <ErrorNote message={message} /> : null}
      <Part first icon={<Camera size={18} color={C.green} />} title="Photos" />
      <PhotoSlots photos={photos} onChange={changePhotos} max={8} plus error={errors.images} />
      <Small style={{ marginTop: 6 }}>The first photo is the cover</Small>

      <Part icon={<Tag size={18} color={C.green} />} title="What are you selling?" />
      <Label style={st.lbl}>Type</Label>
      <Select placeholder="Choose" title="Type" value={f.animal_id} error={errors.animal_id}
        options={tax.animals.map((a) => ({ value: String(a.id), label: a.name, hint: a.kind === "livestock" ? undefined : "Farm supplies" }))}
        onChange={(v) => setF((x) => ({ ...x, animal_id: v, category_id: "", breed_id: "", weight_range: "" }))} />
      <Label style={st.lbl}>{livestock ? "Purpose" : "Kind"}</Label>
      <Select placeholder={f.animal_id ? "Choose" : "Choose the type first"} title={livestock ? "Purpose" : "Kind"} value={f.category_id} disabled={!f.animal_id} error={errors.category_id}
        options={purposes.map((p) => ({ value: String(p.id), label: p.name }))} onChange={(v) => setF((x) => ({ ...x, category_id: v, breed_id: "" }))} />
      {livestock && breeds.length ? (
        <>
          <Label style={st.lbl}>Breed</Label>
          <Select placeholder="Not sure / mixed" title="Breed" value={f.breed_id} error={errors.breed_id}
            options={[{ value: "", label: "Not sure / mixed" }, ...breeds.map((b) => ({ value: String(b.id), label: b.name }))]} onChange={set("breed_id")} />
        </>
      ) : null}
      <Field label="Name customers see" placeholder="e.g. Large White Weaners" value={f.title} onChangeText={set("title")} error={errors.title} />

      <Part icon={<Coins size={18} color={C.green} />} title="How many and price" />
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Field label="How many" placeholder="0" value={f.quantity} onChangeText={set("quantity")} keyboardType="number-pad" error={errors.quantity} box={{ flex: 1 }} />
        <Field label="Price (K)" placeholder="0" value={f.price} onChangeText={set("price")} keyboardType="decimal-pad" error={errors.price} box={{ flex: 1 }} />
      </View>
      <Label style={{ marginBottom: 6 }}>Price is for</Label>
      <Options options={livestock ? UNITS : SUPPLY_UNITS} value={f.price_unit} onChange={set("price_unit")} />
      {errors.price_unit ? <Small style={{ color: C.redText }}>{errors.price_unit}</Small> : null}
      {Number(f.price) > 0 ? (
        <View style={st.preview}>
          <Small>Customers will see</Small>
          <Text style={st.previewPrice}>{kwacha(Number(f.price))} <Text style={st.previewUnit}>{PER[f.price_unit] || ""}</Text></Text>
          {Number(f.quantity) > 0 ? <Small>{f.quantity} available</Small> : null}
        </View>
      ) : null}

      <Part icon={<MapPin size={18} color={C.green} />} title="Pickup point" />
      <PickupSelect value={f.pickup_id} points={points} onChange={set("pickup_id")} error={errors.pickup_id}
        onAdd={() => router.push({ pathname: "/seller/pickup", params: { id: "new" } })} onManage={() => router.push("/seller/pickups")} />

      <Part icon={<NotebookPen size={18} color={C.green} />} title="More details (optional)" />
      {livestock ? (
        <Field label="Age in months" placeholder="e.g. 6" value={f.age_months} onChangeText={set("age_months")} keyboardType="number-pad" error={errors.age_months} />
      ) : (
        <>
          <Label style={{ marginBottom: 6 }}>Condition</Label>
          <Options options={[["new", "New"], ["used", "Used"]]} value={f.item_condition || null} onChange={set("item_condition")} />
          <View style={{ height: S.md }} />
        </>
      )}
      {weightOptions.length ? (
        <>
          <Label style={st.lbl}>Weight of each</Label>
          <Select placeholder="Choose (helps transport)" title="Weight of each" value={f.weight_range} error={errors.weight_range}
            options={weightOptions.map((w: any) => ({ value: w.value, label: w.label }))} onChange={set("weight_range")} />
        </>
      ) : null}
      <Field label="Description" placeholder="Health, feeding, anything customers should know" value={f.description} onChangeText={set("description")} multiline error={errors.description} />
    </Screen>
  );
}

const st = StyleSheet.create({
  part: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: S.xl, marginBottom: S.md },
  partIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: C.greenSoft, alignItems: "center", justifyContent: "center" },
  partTitle: { fontFamily: F.bold, fontSize: 17, color: C.ink },
  lbl: { marginBottom: 6 },
  preview: { backgroundColor: C.greenSoft, borderRadius: 16, padding: 14, marginTop: S.md, gap: 2 },
  previewPrice: { fontFamily: F.heavy, fontSize: 24, color: C.green },
  previewUnit: { fontFamily: F.semibold, fontSize: 14, color: C.green },
});
