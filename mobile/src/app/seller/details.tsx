// Edit Details, as on the website's Profile: the path Profile / Edit
// Details, one card with the seller's name, farm, WhatsApp number, email,
// province and town, and Cancel / Save Details.
import { useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { api, ApiError } from "@/lib/api";
import { useSession } from "@/lib/session";
import { PROVINCES } from "@/shared";
import { ErrorNote, Note } from "@/ui/kit";
import Select from "@/ui/Select";
import { GoldButton, OutlineButton, SellerPage, WCard, WField, WLabel, WNote, webBox } from "@/features/seller/kit";

export default function SellerDetails() {
  const { accounts, setAccount } = useSession();
  const me = accounts.seller || {};
  const [f, setF] = useState({ name: me.name || "", business_name: me.business_name || "", phone: me.phone || "", email: me.email || "", province: me.province || "", address: me.address || "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));

  async function save() {
    setBusy(true);
    setErrors({});
    setMessage("");
    setDone("");
    try {
      const res = await api("seller", "/api/seller/me", { method: "PUT", body: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim()])) });
      if (res.data) setAccount("seller", res.data);
      setDone(res.message || "Saved.");
    } catch (e) {
      const err = e as ApiError;
      setErrors(err.errors || {});
      if (!Object.keys(err.errors || {}).length) setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SellerPage
      title="Profile"
      crumbs={[{ label: "Profile", onPress: () => router.back() }, { label: "Edit Details" }]}
      footer={
        <View style={{ flexDirection: "row", gap: 10 }}>
          <OutlineButton title="Cancel" onPress={() => router.back()} style={{ flex: 1 }} />
          <GoldButton title="Save Details" onPress={save} loading={busy} style={{ flex: 1.3 }} />
        </View>
      }
    >
      {message ? <ErrorNote message={message} /> : null}
      {done ? <Note tone="good">{done}</Note> : null}
      <WCard title="Edit Details">
        <WField label="Full name" required value={f.name} onChangeText={set("name")} maxLength={120} autoComplete="name" error={errors.name} />
        <WField label="Farm or business name" value={f.business_name} onChangeText={set("business_name")} maxLength={150} error={errors.business_name} />
        <WField label="WhatsApp Number" required value={f.phone} onChangeText={set("phone")} keyboardType="phone-pad" maxLength={30} autoComplete="tel" error={errors.phone} />
        <WField label="Email" required value={f.email} onChangeText={set("email")} keyboardType="email-address" autoCapitalize="none" maxLength={255} autoComplete="email" error={errors.email} />
        <View style={{ marginBottom: 14 }}>
          <WLabel label="Province" required />
          <Select boxStyle={webBox(errors.province)} placeholder="Select province" title="Province" value={f.province} options={PROVINCES.map((p) => ({ value: p, label: p }))} onChange={set("province")} />
          <WNote error={errors.province} />
        </View>
        <WField label="Town / farm location" value={f.address} onChangeText={set("address")} maxLength={255} error={errors.address} box={{ marginBottom: 0 }} />
      </WCard>
    </SellerPage>
  );
}
