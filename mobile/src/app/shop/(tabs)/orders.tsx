// 08 My orders: Active / Completed.
import { useCallback, useState } from "react";
import { View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { api, fileUrl } from "@/lib/api";
import { isActive, Order, statusText } from "@/lib/orders";
import { useSession } from "@/lib/session";
import { Button, Chips, Empty, ErrorNote, Loading, Row, Screen } from "@/ui/kit";
import { S } from "@/ui/theme";

export default function Orders() {
  const { accounts } = useSession();
  const [tab, setTab] = useState<"active" | "done">("active");
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (pull = false) => {
    if (!accounts.buyer) return;
    if (pull) setRefreshing(true);
    setError("");
    try {
      setOrders((await api<Order[]>("buyer", "/api/buyer/orders")).data);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setRefreshing(false);
    }
  }, [accounts.buyer]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  if (!accounts.buyer) return (
    <Screen title="Orders" tabs>
      <Empty art="key" title="Sign in to see your orders" action={<Button title="Sign in" onPress={() => router.push({ pathname: "/auth/sign-in", params: { next: "/shop/orders" } })} />} />
    </Screen>
  );

  const list = (orders || []).filter((o) => (tab === "active" ? isActive(o) : !isActive(o)));
  return (
    <Screen title="Orders" tabs refreshing={refreshing} onRefresh={() => load(true)}>
      <Chips options={[["active", "Active"], ["done", "Completed"]]} value={tab} onChange={setTab} style={{ marginBottom: S.sm }} />
      {error ? <ErrorNote message={error} onRetry={() => load()} /> : null}
      {!orders ? <Loading /> : !list.length ? (
        <Empty art="list" title={tab === "active" ? "No orders on the go" : "No completed orders yet"} action={tab === "active" ? <Button title="Find livestock" variant="outline" onPress={() => router.navigate("/shop")} /> : undefined} />
      ) : (
        <View>
          {list.map((o, i) => (
            <Row key={o.id} image={fileUrl(o.thumb_path) || ""} title={`${o.title} × ${o.quantity}`} subtitle={statusText(o)} chevron last={i === list.length - 1}
              onPress={() => router.push(`/shop/order/${o.id}`)} />
          ))}
        </View>
      )}
    </Screen>
  );
}
