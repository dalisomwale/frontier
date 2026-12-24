// Trusted suppliers: the companies shown under "Our Trusted Suppliers" on the
// home page, each with its own page of products (/supplier?s=<slug>). A
// supplier's products are the listings of the seller accounts the admin has
// linked to it (sellers.supplier_slug, set on the admin Sellers page).
const SUPPLIERS = [
  { slug: "novatek", name: "Novatek Animal Feeds", logo: "/images/suppliers/novatek.png", url: "https://www.novatekanimalfeeds.com/" },
  { slug: "farmers-barn", name: "Farmers Barn Limited", logo: "/images/suppliers/farmers-barn.png", url: null },
  { slug: "farmfeed", name: "Farmfeed Limited", logo: "/images/suppliers/farmfeed.png", url: "https://farmfeed.co.zm/" },
  { slug: "livestock-services", name: "Livestock Services Limited", logo: "/images/suppliers/livestock-services.png", url: null },
];

const SUPPLIER_SLUGS = SUPPLIERS.map((s) => s.slug);
const supplierBySlug = (slug) => SUPPLIERS.find((s) => s.slug === slug) || null;

module.exports = { SUPPLIERS, SUPPLIER_SLUGS, supplierBySlug };
