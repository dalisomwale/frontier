// Seller 03 New listing (and editing one): photos, what it is, where, how
// many, the price. Submitted listings go to Frontier for review. Once a
// listing has been live, its price and quantity are fixed.
import { useEffect, useMemo, useState } from "react";
import { Alert, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { api, ApiError, appendFile, fileUrl } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import { useSession } from "@/lib/session";
import { PROVINCES } from "@/shared";
import { Badge, Button, ErrorNote, Field, H1, LinkText, Loading, Note, Options, Screen, Small, Thumb, Txt } from "@/ui/kit";
import PhotoSlots, { Photo } from "@/ui/PhotoSlots";
import Select from "@/ui/Select";
import { C, S } from "@/ui/theme";
import { listingState } from "../(tabs)/listings";

type Tax = { animals: { id: number; name: string; kind: string }[]; purposes: { id: number; name: string; animal_id: number }[]; breeds: { id: number; name: string; category_id: number }[] };
const UNITS: [string, string][] = [["head", "Each"], ["lot", "Whole lot"]];
const SUPPLY_UNITS: [string, string][] = [["item", "Item"], ["bale", "Bale"], ["tonne", "Tonne"], ["load", "Load"]];

export default function ListingEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === "new";
  const { accounts } = useSession();
  const [tax, setTax] = useState<Tax | null>(null);
  const [weights, setWeights] = useState<any>(null);
  const [before, setBefore] = useState<any>(null);
  const [f, setF] = useState<Record<string, string>>({ title: "", animal_id: "", category_id: "", breed_id: "", location: accounts.seller?.province || "", quantity: "", price: "", price_unit: "head", age_months: "", weight_range: "", description: "", item_condition: "" });
  const [photos, setPhotos] = useState<(Photo & { id?: number })[]>([]);
  const [removed, setRemoved] = useState<number[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const set = (k: string) => (v: string) => setF((x) => ({ ...x, [k]: v }));

  useEffect(() => {
    api<Tax>("seller", "/api/seller/taxonomy").then(({ data }) => setTax(data)).catch((e) => setMessage(e.message));
    api(null, "/api/weight-ranges").then(({ data }) => setWeights(data)).catch(() => null);
    if (!isNew) api("seller", `/api/seller/listings/${id}`).then(({ data }) => {
      setBefore(data);
      setF({
        title: data.title || "", animal_id: String(data.animal_id || ""), category_id: String(data.category_id || ""), breed_id: data.breed_id ? String(data.breed_id) : "",
        location: data.location || "", quantity: String(data.quantity ?? ""), price: data.price ? String(Number(data.price)) : "", price_unit: data.price_unit || "head",
        age_months: data.age_months != null ? String(data.age_months) : "", weight_range: data.weight_min ? `${Math.round(data.weight_min)}-${data.weight_max ? Math.round(data.weight_max) : ""}` : "",
        description: data.description || "", item_condition: data.item_condition || "",
      });
      setPhotos((data.images || []).map((im: any) => ({ uri: fileUrl(im.thumb_path || im.image_path) as string, id: im.id, remote: true })));
    }).catch((e) => setMessage(e.message));
  }, [id, isNew]); // eslint-disable-line react-hooks/exhaustive-deps

  const animal = tax?.animals.find((a) => String(a.id) === f.animal_id);
  const livestock = !animal || animal.kind === "livestock";
  const purposes = useMemo(() => (tax?.purposes || []).filter((p) => String(p.animal_id) === f.animal_id), [tax, f.animal_id]);
  const breeds = useMemo(() => (tax?.breeds || []).filter((b) => String(b.category_id) === f.category_id), [tax, f.category_id]);
  const weightClass = weights && f.animal_id ? weights.animals[f.animal_id] : null;
  const weightOptions = weightClass && weights.ranges[weightClass] ? weights.ranges[weightClass] : [];
  const locked = Boolean(before?.went_live_at);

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
      if (locked) { delete fields.price; delete fields.quantity; delete fields.price_unit; }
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
      <PhotoSlots photos={photos} onChange={changePhotos} max={8} plus error={errors.images} />
      <View style={{ height: S.lg }} />
      <Field placeholder="Title, e.g. Large White Weaners" value={f.title} onChangeText={set("title")} error={errors.title} />
      <Select placeholder="What is it?" title="Category" value={f.animal_id} error={errors.animal_id}
        options={tax.animals.map((a) => ({ value: String(a.id), label: a.name, hint: a.kind === "livestock" ? undefined : "Farm supplies" }))}
        onChange={(v) => setF((x) => ({ ...x, animal_id: v, category_id: "", breed_id: "", weight_range: "" }))} />
      <Select placeholder={livestock ? "Production purpose" : "Kind"} title={livestock ? "Production purpose" : "Kind"} value={f.category_id} disabled={!f.animal_id} error={errors.category_id}
        options={purposes.map((p) => ({ value: String(p.id), label: p.name }))} onChange={(v) => setF((x) => ({ ...x, category_id: v, breed_id: "" }))} />
      {livestock ? (
        <Select placeholder="Breed (optional)" title="Breed" value={f.breed_id} disabled={!breeds.length} error={errors.breed_id}
          options={[{ value: "", label: "Not sure / mixed" }, ...breeds.map((b) => ({ value: String(b.id), label: b.name }))]} onChange={set("breed_id")} />
      ) : null}
      <Select placeholder="Province" title="Where it is" value={f.location} error={errors.location} options={PROVINCES.map((p) => ({ value: p, label: p }))} onChange={set("location")} />

      {locked ? <Note>Price and quantity can’t change once a listing has been live. Make a new listing for new stock or a new price.</Note> : (
        <>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Field placeholder="Quantity" value={f.quantity} onChangeText={set("quantity")} keyboardType="number-pad" error={errors.quantity} box={{ flex: 1 }} />
            <Field placeholder="Price (K)" value={f.price} onChangeText={set("price")} keyboardType="decimal-pad" error={errors.price} box={{ flex: 1 }} />
          </View>
          <Options options={livestock ? UNITS : SUPPLY_UNITS} value={f.price_unit} onChange={set("price_unit")} />
          {errors.price_unit ? <Small style={{ color: C.redText }}>{errors.price_unit}</Small> : null}
        </>
      )}

      <View style={{ height: S.md }} />
      {livestock ? (
        <Field placeholder="Age in months (optional)" value={f.age_months} onChangeText={set("age_months")} keyboardType="number-pad" error={errors.age_months} />
      ) : (
        <Options options={[["new", "New"], ["used", "Used"]]} value={f.item_condition || null} onChange={set("item_condition")} />
      )}
      {weightOptions.length ? (
        <Select placeholder="Weight (for transport)" title="Weight of each" value={f.weight_range} error={errors.weight_range}
          options={weightOptions.map((w: any) => ({ value: w.value, label: w.label }))} onChange={set("weight_range")} />
      ) : null}
      <Field placeholder="Description (optional)" value={f.description} onChangeText={set("description")} multiline error={errors.description} box={{ marginTop: livestock ? 0 : S.md }} />
    </Screen>
  );
}
