// Listings the person hearted.
import { useEffect, useState } from "react";
import { router } from "expo-router";
import { api, fileUrl } from "@/lib/api";
import { kwacha } from "@/lib/format";
import { useSaved } from "@/lib/saved";
import { Empty, Loading, Row, Screen } from "@/ui/kit";

export default function Saved() {
  const { ids, toggle } = useSaved();
  const [items, setItems] = useState<any[] | null>(null);

  useEffect(() => {
    Promise.all(ids.map((id) => api(null, `/api/livestock/${id}`).then((r) => r.data).catch(() => ({ id, gone: true }))))
      .then(setItems);
  }, [ids]);

  return (
    <Screen back="back" title="Saved">
      {!items ? <Loading /> : !items.length ? <Empty title="Nothing saved" text="Tap the heart on a listing to keep it here." /> : items.map((l, i) => (
        l.gone ? (
          <Row key={l.id} title="No longer available" subtitle="Tap to remove" last={i === items.length - 1} onPress={() => toggle(l.id)} />
        ) : (
          <Row key={l.id} image={fileUrl(l.images?.[0]?.thumb_path) || ""} title={l.title} subtitle={l.price ? kwacha(l.price) : "Price on request"} chevron
            last={i === items.length - 1} onPress={() => router.push(`/shop/listing/${l.id}`)} />
        )
      ))}
    </Screen>
  );
}
