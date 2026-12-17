// The old Transport page is now Providers, Deliveries and Pricing.
import { Redirect } from "expo-router";

export default function AdminTransport() {
  return <Redirect href="/admin/providers" />;
}
