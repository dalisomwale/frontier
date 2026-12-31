// Help and policies, in the seller pages' look: the path Profile / Help,
// then Contact Frontier and each policy in one card.
import { router } from "expo-router";
import { ListRow, SellerPage, WCard } from "@/features/seller/kit";

const PAGES: [string, string, string][] = [
  ["Terms of service", "/terms", "Terms of service"], ["Privacy policy", "/privacy", "Privacy policy"], ["Refund policy", "/refund-policy", "Refund policy"],
  ["Return policy", "/return-policy", "Return policy"], ["Cancellation policy", "/cancellation-policy", "Cancellation policy"],
];

export default function SellerHelp() {
  return (
    <SellerPage title="Help" crumbs={[{ label: "Profile", onPress: () => router.back() }, { label: "Help and policies" }]}>
      <WCard flush>
        <ListRow thumb={false} title="Contact Frontier" onPress={() => router.push("/contact")} />
        {PAGES.map(([title, path, full], i) => (
          <ListRow key={path} thumb={false} title={title} last={i === PAGES.length - 1} onPress={() => router.push({ pathname: "/policy", params: { path, title: full } })} />
        ))}
      </WCard>
    </SellerPage>
  );
}
