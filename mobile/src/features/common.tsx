// Screens every account type has: notifications, change password, help and
// policies, and switching between the person's accounts.
import { useCallback, useState } from "react";
import { View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { Bell, ShoppingBag, Store, Truck, LayoutDashboard } from "lucide-react-native";
import { api, API_URL, ApiError, Role } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import { useSession } from "@/lib/session";
import { passwordRules } from "@/shared";
import { Button, Empty, ErrorNote, Field, Label, Loading, Note, Row, Screen } from "@/ui/kit";
import { C, S } from "@/ui/theme";

const BASE: Record<Role, string> = { buyer: "/api/buyer", seller: "/api/seller", transport: "/api/transport", admin: "/api/admin" };
export const HOME: Record<Role, string> = { buyer: "/shop", seller: "/seller", transport: "/transport", admin: "/admin" };

// A website link in a notification, as a screen in the app.
function appLink(role: Role, link?: string | null): string | null {
  if (!link) return null;
  const url = new URL(link, "https://x");
  const q = url.searchParams;
  if (role === "buyer") return q.get("tab") === "orders" || /orders|delivery/.test(link) ? "/shop/orders" : null;
  if (role === "seller") {
    const tab = q.get("tab");
    if (tab === "orders") return q.get("id") ? `/seller/order/${q.get("id")}` : "/seller/orders";
    if (tab === "listings") return "/seller/listings";
    if (tab === "messages") return "/seller/messages";
    return null;
  }
  if (role === "transport") return q.get("id") ? `/transport/delivery/${q.get("id")}` : "/transport";
  return null;
}

export function NotificationsScreen({ role }: { role: Role }) {
  const [items, setItems] = useState<any[] | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      const { data } = await api(role, `${BASE[role]}/notifications`);
      setItems(data || []);
      if ((data || []).some((n: any) => !n.read_at)) api(role, `${BASE[role]}/notifications/read`, { method: "POST", body: {} }).catch(() => null);
    } catch (e: any) {
      setError(e.message);
    }
  }, [role]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  return (
    <Screen back="back" title="Notifications" onRefresh={load}>
      {error ? <ErrorNote message={error} onRetry={load} /> : null}
      {!items ? <Loading /> : !items.length ? <Empty title="Nothing new" text="Updates about your orders and account appear here." /> : items.map((n, i) => {
        const to = appLink(role, n.link);
        return (
          <Row key={n.id} icon={<Bell size={18} color={n.read_at ? C.muted : C.green} />} title={n.title} subtitle={`${n.body ? `${n.body} · ` : ""}${timeAgo(n.created_at)}`}
            chevron={!!to} last={i === items.length - 1} onPress={to ? () => router.push(to as any) : undefined} />
        );
      })}
    </Screen>
  );
}

export function PasswordScreen({ role }: { role: Role }) {
  const { accounts } = useSession();
  const me = accounts[role] || {};
  const driver = role === "transport" && me.role === "driver";
  const [current, setCurrent] = useState("");
  const [fresh, setFresh] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    const problem = passwordRules.problem(fresh, { email: me.email, phone: me.phone || me.driver?.phone });
    if (problem) return setErrors({ new_password: problem });
    setBusy(true);
    setErrors({});
    setMessage("");
    try {
      const res = await api(role, `${BASE[role]}/me/password`, { method: "PATCH", body: { current_password: current, new_password: fresh } });
      setDone(res.message || "Password updated.");
      setCurrent("");
      setFresh("");
    } catch (e) {
      const err = e as ApiError;
      setErrors(err.errors || {});
      if (!Object.keys(err.errors || {}).length) setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen back="back" title="Change password" footer={<Button title="Save password" onPress={save} loading={busy} />}>
      {message ? <ErrorNote message={message} /> : null}
      {done ? <Note tone="good">{done}</Note> : null}
      <Field placeholder={driver ? "Current code or password" : "Current password"} value={current} onChangeText={setCurrent} secureTextEntry autoComplete="current-password" error={errors.current_password} />
      <Field placeholder="New password" value={fresh} onChangeText={setFresh} secureTextEntry autoComplete="new-password" error={errors.new_password} />
      <Label>At least {passwordRules.MIN} characters, no spaces.</Label>
    </Screen>
  );
}

const PAGES: [string, string][] = [["Contact Frontier", "/contact"], ["Terms", "/terms"], ["Privacy", "/privacy"], ["Refunds", "/refund-policy"], ["Returns", "/return-policy"], ["Cancellations", "/cancellation-policy"]];

export function HelpScreen() {
  return (
    <Screen back="back" title="Help">
      {PAGES.map(([title, path], i) => (
        <Row key={path} title={title} chevron last={i === PAGES.length - 1} onPress={() => WebBrowser.openBrowserAsync(`${API_URL}${path}`).catch(() => null)} />
      ))}
    </Screen>
  );
}

const ROLE_ROW: Record<Role, { title: string; icon: React.ReactNode }> = {
  buyer: { title: "Shop", icon: <ShoppingBag size={18} color={C.green} /> },
  seller: { title: "Selling", icon: <Store size={18} color={C.green} /> },
  transport: { title: "Transport", icon: <Truck size={18} color={C.green} /> },
  admin: { title: "Frontier admin", icon: <LayoutDashboard size={18} color={C.green} /> },
};

// The person's other signed-in accounts: one tap to switch.
export function SwitchAccounts({ current }: { current: Role }) {
  const { accounts, setActive } = useSession();
  const others = (Object.keys(ROLE_ROW) as Role[]).filter((r) => r !== current && accounts[r] && (r !== "buyer" || true));
  if (!others.length) return null;
  return (
    <View style={{ marginTop: S.lg }}>
      <Label style={{ marginBottom: 2 }}>Your other accounts</Label>
      {others.map((r, i) => (
        <Row key={r} icon={ROLE_ROW[r].icon} title={`Switch to ${ROLE_ROW[r].title}`} chevron last={i === others.length - 1}
          onPress={() => { setActive(r); router.replace(HOME[r] as any); }} />
      ))}
    </View>
  );
}
