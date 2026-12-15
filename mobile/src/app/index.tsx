// Opens the part of the app for the account in use. Browsing the shop needs
// no account, so anyone not signed in lands there.
import { Redirect } from "expo-router";
import { useSession } from "@/lib/session";

const HOME = { buyer: "/shop", seller: "/seller", transport: "/transport", admin: "/admin" } as const;

export default function Start() {
  const { accounts, active } = useSession();
  const role = accounts[active] ? active : "buyer";
  return <Redirect href={HOME[role]} />;
}
