// Screens every account type has: notifications, change password, help and
// policies, and switching between the person's accounts.
import { useCallback, useState } from "react";
import { View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Bell, Check, FileText, Inbox, LayoutDashboard, MessageSquare, Package, ShoppingBag, Star, Store, Truck, Wallet } from "lucide-react-native";
import { api, ApiError, Role } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import { useSession } from "@/lib/session";
import { markSeen } from "@/lib/unread";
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

// The design's icon for each kind of update.
function noticeIcon(n: any) {
  const t = `${n.type || ""} ${n.title || ""}`.toLowerCase();
  const props = { size: 18, color: C.green };
  if (/request/.test(t)) return <Inbox {...props} />;
  if (/payout|paid you|earning|payment on its way/.test(t)) return <Wallet {...props} />;
  if (/rated|rating|rate /.test(t)) return <Star {...props} />;
  if (/document|licence|changes needed|rejected/.test(t)) return <FileText {...props} />;
  if (/deliver|transport|driver|on its way|on the way|arriv|collected|provider/.test(t)) return <Truck {...props} />;
  if (/repl|message|question|inquir/.test(t)) return <MessageSquare {...props} />;
  if (/new order|order/.test(t) && /new/.test(t)) return <ShoppingBag {...props} />;
  if (/handed|order|cancel/.test(t)) return <Package {...props} />;
  if (/payment|paid|approved|looks good|live/.test(t)) return <Check {...props} />;
  return <Bell {...props} />;
}

// A tab in the bottom bar (no back button); signed-out buyers are asked to sign in.
export function NotificationsScreen({ role }: { role: Role }) {
  const { accounts } = useSession();
  const signedIn = Boolean(accounts[role]);
  const [items, setItems] = useState<any[] | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    if (!signedIn) return;
    try {
      const { data } = await api(role, `${BASE[role]}/notifications`);
      setItems(data || []);
      setError("");
      markSeen(role);
      if ((data || []).some((n: any) => !n.read_at)) api(role, `${BASE[role]}/notifications/read`, { method: "POST", body: {} }).catch(() => null);
    } catch (e: any) {
      setError(e.message);
    }
  }, [role, signedIn]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  const title = role === "buyer" ? "Notifications" : "Alerts";
  if (!signedIn) return (
    <Screen title={title} tabs>
      <Empty title="Sign in to see your notifications" action={<Button title="Sign in" onPress={() => router.push({ pathname: "/auth/sign-in", params: { next: HOME[role] + "/notifications" } })} />} />
    </Screen>
  );
  return (
    <Screen title={title} tabs onRefresh={load}>
      {error ? <ErrorNote message={error} onRetry={load} /> : null}
      {!items ? <Loading /> : !items.length ? <Empty title="Nothing new" text="Updates about your orders and account appear here." /> : items.map((n, i) => {
        const to = appLink(role, n.link);
        return (
          <Row key={n.id} icon={noticeIcon(n)} title={n.title} subtitle={`${n.body ? `${n.body} · ` : ""}${timeAgo(n.created_at)}`} subLines={1}
            last={i === items.length - 1} onPress={to ? () => router.push(to as any) : undefined} />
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
  const [again, setAgain] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    const problem = passwordRules.problem(fresh, { email: me.email, phone: me.phone || me.driver?.phone });
    if (problem) return setErrors({ new_password: problem });
    if (again !== fresh) return setErrors({ confirm_password: "The two new passwords don't match." });
    setBusy(true);
    setErrors({});
    setMessage("");
    try {
      const res = await api(role, `${BASE[role]}/me/password`, { method: "PATCH", body: { current_password: current, new_password: fresh } });
      setDone(res.message || "Password updated.");
      setCurrent("");
      setFresh("");
      setAgain("");
    } catch (e) {
      const err = e as ApiError;
      setErrors(err.errors || {});
      if (!Object.keys(err.errors || {}).length) setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen back="back" title="Change password" footer={<Button title="Update password" onPress={save} loading={busy} />}>
      {message ? <ErrorNote message={message} /> : null}
      {done ? <Note tone="good">{done}</Note> : null}
      <Field placeholder={driver ? "Current code or password" : "Current password"} value={current} onChangeText={setCurrent} secureTextEntry autoComplete="current-password" error={errors.current_password} />
      <Field placeholder="New password" value={fresh} onChangeText={setFresh} secureTextEntry autoComplete="new-password" error={errors.new_password} />
      <Field placeholder="Confirm new password" value={again} onChangeText={setAgain} secureTextEntry autoComplete="new-password" error={errors.confirm_password} />
    </Screen>
  );
}

// 28 Help and policies: each opens in the app (29 Terms of service, 30 Contact us).
const PAGES: [string, string, string][] = [
  ["Terms", "/terms", "Terms of service"], ["Privacy", "/privacy", "Privacy policy"], ["Refunds", "/refund-policy", "Refund policy"],
  ["Returns", "/return-policy", "Return policy"], ["Cancellations", "/cancellation-policy", "Cancellation policy"],
];

export function HelpScreen() {
  return (
    <Screen back="back" title="Help">
      <Row title="Contact Frontier" chevron onPress={() => router.push("/contact")} />
      {PAGES.map(([title, path, full], i) => (
        <Row key={path} title={title} chevron last={i === PAGES.length - 1} onPress={() => router.push({ pathname: "/policy", params: { path, title: full } })} />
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
