// Screens every account type has: notifications, change password, help and
// policies, and switching between the person's accounts.
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Bell, Check, FileText, LogOut, Mail, MapPin, Pencil, Phone, Inbox, LayoutDashboard, MessageSquare, Package, ShoppingBag, Star, Store, Truck, Wallet } from "lucide-react-native";
import { api, ApiError, Role } from "@/lib/api";
import { initials, timeAgo } from "@/lib/format";
import { useSession } from "@/lib/session";
import { markSeen } from "@/lib/unread";
import { passwordRules } from "@/shared";
import { Button, Confirm, Empty, ErrorNote, Label, Loading, Note, PasswordField, Row, Screen } from "@/ui/kit";
import { Grad } from "@/ui/Gradient";
import { C, F, R, S } from "@/ui/theme";

const BASE: Record<Role, string> = { buyer: "/api/buyer", seller: "/api/seller", transport: "/api/transport", admin: "/api/admin" };
export const HOME: Record<Role, string> = { buyer: "/shop", seller: "/seller", transport: "/transport", admin: "/admin" };

// A website link in a notification, as a screen in the app.
export function appLink(role: Role, link?: string | null): string | null {
  if (!link) return null;
  const url = new URL(link, "https://x");
  const q = url.searchParams;
  if (role === "buyer") return q.get("tab") === "orders" || /orders|delivery/.test(link) ? "/shop/orders" : null;
  if (role === "seller") {
    const tab = q.get("tab");
    if (tab === "orders") return q.get("id") ? `/seller/order/${q.get("id")}` : "/seller/orders";
    if (tab === "listings") return q.get("listing") ? `/seller/item/${q.get("listing")}` : "/seller/listings";
    if (tab === "messages") return q.get("id") ? `/seller/message/${q.get("id")}` : "/seller/messages";
    if (tab === "profile") return "/seller/profile";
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
      <Empty art="key" title="Sign in to see your notifications" action={<Button title="Sign in" onPress={() => router.push({ pathname: "/auth/sign-in", params: { next: HOME[role] + "/notifications" } })} />} />
    </Screen>
  );
  return (
    <Screen title={title} tabs onRefresh={load}>
      {error ? <ErrorNote message={error} onRetry={load} /> : null}
      {!items ? <Loading /> : !items.length ? <Empty art="bell" title="Nothing new" text="Updates about your orders and account appear here." /> : items.map((n, i) => {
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
      <PasswordField placeholder={driver ? "Current code or password" : "Current password"} value={current} onChangeText={setCurrent} autoComplete="current-password" error={errors.current_password} />
      <PasswordField placeholder="New password" value={fresh} onChangeText={setFresh} autoComplete="new-password" error={errors.new_password} />
      <PasswordField placeholder="Confirm new password" value={again} onChangeText={setAgain} autoComplete="new-password" error={errors.confirm_password} />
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

// The top of every Profile tab: avatar, name, phone, email and where they
// are, centred, with a pencil to edit them.
export function ProfileCard({ name, phone, email, location, caption, onEdit }: {
  name: string; phone?: string | null; email?: string | null; location?: string | null; caption?: string | null; onEdit?: () => void;
}) {
  const lines = [
    phone ? { icon: Phone, text: phone } : null,
    email ? { icon: Mail, text: email } : null,
    location ? { icon: MapPin, text: location } : null,
  ].filter(Boolean) as { icon: typeof Phone; text: string }[];
  return (
    <View style={pc.card}>
      {onEdit ? (
        <Pressable onPress={onEdit} style={pc.edit} accessibilityRole="button" accessibilityLabel="Edit your details" hitSlop={6}>
          <Pencil size={17} color={C.green} />
        </Pressable>
      ) : null}
      <Grad name="button" diagonal style={pc.avatar}>
        <Text style={pc.initials}>{initials(name) || "?"}</Text>
      </Grad>
      <Text style={pc.name} accessibilityRole="header" numberOfLines={2}>{name}</Text>
      {caption ? <Text style={pc.caption}>{caption}</Text> : null}
      {lines.length ? (
        <View style={pc.lines}>
          {lines.map(({ icon: Icon, text }) => (
            <View key={text} style={pc.line}>
              <Icon size={14} color={C.green} />
              <Text style={pc.lineText} numberOfLines={1}>{text}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

// Sign out, after a "Are you sure?".
export function SignOutButton({ role, then }: { role: Role; then: string }) {
  const { signOut } = useSession();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Pressable onPress={() => setOpen(true)} style={pc.signOut} accessibilityRole="button">
        <LogOut size={18} color={C.orange} />
        <Text style={pc.signOutText}>Sign out</Text>
      </Pressable>
      <Confirm
        open={open}
        title="Sign out?"
        text="You'll need your phone number and password to sign back in."
        yes="Sign out"
        danger
        busy={busy}
        onNo={() => setOpen(false)}
        onYes={async () => {
          setBusy(true);
          await signOut(role);
          setBusy(false);
          setOpen(false);
          router.replace(then as any);
        }}
      />
    </>
  );
}

const pc = StyleSheet.create({
  card: { alignItems: "center", paddingHorizontal: S.xl, paddingTop: S.xl, paddingBottom: S.lg, marginTop: S.md, marginBottom: S.md },
  edit: { position: "absolute", top: 8, right: 0, width: 40, height: 40, borderRadius: 20, backgroundColor: C.fill, alignItems: "center", justifyContent: "center" },
  avatar: { width: 84, height: 84, borderRadius: 42, alignItems: "center", justifyContent: "center" },
  initials: { fontFamily: F.heavy, fontSize: 30, color: "#fff" },
  name: { fontFamily: F.heavy, fontSize: 22, color: C.ink, marginTop: S.md, textAlign: "center" },
  caption: { fontFamily: F.medium, fontSize: 13, color: C.muted, marginTop: 2, textAlign: "center" },
  lines: { marginTop: S.md, gap: 6, alignItems: "center", alignSelf: "stretch" },
  line: { flexDirection: "row", alignItems: "center", gap: 7, maxWidth: "100%" },
  lineText: { fontFamily: F.regular, fontSize: 13.5, color: C.text, flexShrink: 1 },
  signOut: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginTop: S.xl, height: 52, borderRadius: R.pill, backgroundColor: "#FFF1EC" },
  signOutText: { fontFamily: F.semibold, fontSize: 15, color: C.orange },
});
