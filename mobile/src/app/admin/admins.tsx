// Admin 22 Admin users: who can sign in to the console. Add one, change a
// name or email, or set another admin's password.
import { useCallback, useState } from "react";
import { View } from "react-native";
import { useFocusEffect } from "expo-router";
import { api, ApiError } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import Shell from "@/features/admin/Shell";
import Table, { RowButton } from "@/features/admin/Table";
import { Button, Card, ErrorNote, Field, PasswordField, H2, Note } from "@/ui/kit";
import { S } from "@/ui/theme";

type Form = { id?: number; name: string; email: string; password: string; is_me?: boolean };
const blank: Form = { name: "", email: "", password: "" };

export default function AdminUsers() {
  const [rows, setRows] = useState<any[] | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setRows((await api<any[]>("admin", "/api/admin/admins")).data || []); } catch (e: any) { setError(e.message); }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function save() {
    if (!form) return;
    setBusy(true);
    setErrors({});
    setError("");
    try {
      let msg = "";
      if (form.id) {
        msg = (await api("admin", `/api/admin/admins/${form.id}`, { method: "PUT", body: { name: form.name, email: form.email } })).message || "Saved.";
        if (form.password && !form.is_me) msg = (await api("admin", `/api/admin/admins/${form.id}/password`, { method: "PATCH", body: { password: form.password, confirm_password: form.password } })).message || msg;
      } else {
        msg = (await api("admin", "/api/admin/admins", { body: { name: form.name, email: form.email, password: form.password, confirm_password: form.password } })).message || "Added.";
      }
      setDone(msg);
      setForm(null);
      load();
    } catch (e) {
      const err = e as ApiError;
      setErrors(err.errors || {});
      if (!Object.keys(err.errors || {}).length) setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const set = (k: keyof Form) => (v: string) => setForm((x) => (x ? { ...x, [k]: v } : x));
  return (
    <Shell active="admins" title="Admin users" action={<Button title="Add admin" small onPress={() => { setErrors({}); setForm({ ...blank }); }} />}>
      {error ? <ErrorNote message={error} /> : null}
      {done ? <Note tone="good">{done}</Note> : null}
      {form ? (
        <Card style={{ maxWidth: 560 }}>
          <H2 style={{ marginBottom: S.md }}>{form.id ? `Edit ${form.name}` : "New admin"}</H2>
          <Field placeholder="Name" value={form.name} onChangeText={set("name")} error={errors.name} />
          <Field placeholder="Email" value={form.email} onChangeText={set("email")} autoCapitalize="none" keyboardType="email-address" error={errors.email} />
          {!form.is_me ? (
            <PasswordField placeholder={form.id ? "New password (leave empty to keep)" : "Password"} value={form.password} onChangeText={set("password")} error={errors.password} />
          ) : null}
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Button title="Save" small loading={busy} onPress={save} />
            <Button title="Cancel" small variant="outline" onPress={() => setForm(null)} />
          </View>
        </Card>
      ) : null}
      <Table rows={rows} keyOf={(r) => r.id} empty="No admins."
        columns={[
          { key: "name", label: "Name", flex: 1.3, render: (r) => `${r.name}${r.is_me ? " (you)" : ""}` },
          { key: "email", label: "Email", flex: 2, render: (r) => r.email },
          { key: "seen", label: "Last active", render: (r) => (r.last_login_at ? timeAgo(r.last_login_at) : "–") },
        ]}
        actions={(r) => <RowButton title="Edit" onPress={() => { setErrors({}); setForm({ id: r.id, name: r.name, email: r.email, password: "", is_me: r.is_me }); }} />} />
    </Shell>
  );
}
