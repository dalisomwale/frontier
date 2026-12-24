// Trusted suppliers: the companies under "Browse by Suppliers" on the home
// page and in the Suppliers menu, each with its own page of products
// (/supplier?s=<slug>). Admins add, edit, hide, order and remove them on the
// admin Suppliers page (table `suppliers`).
//
// A supplier's products are the listings ticked for it (livestock.supplier_slug)
// and the listings of seller accounts linked to it (sellers.supplier_slug),
// unless a listing is ticked for another supplier.
// The pool loads on first use, so database/setup.js can seed without it.
const pool = { query: (...args) => require("../db").query(...args) };

// The first four, added when the table is empty (the logos ship with the site).
const DEFAULT_SUPPLIERS = [
  { slug: "novatek", name: "Novatek Animal Feeds", logo_path: "/images/suppliers/novatek.png", url: "https://www.novatekanimalfeeds.com/" },
  { slug: "farmers-barn", name: "Farmers Barn Limited", logo_path: "/images/suppliers/farmers-barn.png", url: null },
  { slug: "farmfeed", name: "Farmfeed Limited", logo_path: "/images/suppliers/farmfeed.png", url: "https://farmfeed.co.zm/" },
  { slug: "livestock-services", name: "Livestock Services Limited", logo_path: "/images/suppliers/livestock-services.png", url: null },
];

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const isSlugShape = (value) => typeof value === "string" && value.length <= 40 && SLUG_RE.test(value);

async function seedSuppliers(db = pool) {
  const [[{ n }]] = await db.query("SELECT COUNT(*) AS n FROM suppliers");
  if (Number(n)) return false;
  for (const [i, s] of DEFAULT_SUPPLIERS.entries()) {
    await db.query(
      "INSERT IGNORE INTO suppliers (slug, name, logo_path, url, status, sort_order) VALUES (?, ?, ?, ?, 'active', ?)",
      [s.slug, s.name, s.logo_path, s.url, i + 1],
    );
  }
  return true;
}

// Every supplier, in order (admin), or only the ones shown on the website.
async function listSuppliers({ all = false } = {}) {
  const [rows] = await pool.query(
    `SELECT id, slug, name, logo_path AS logo, url, status, sort_order
     FROM suppliers ${all ? "" : "WHERE status = 'active'"} ORDER BY sort_order, id`,
  );
  return rows;
}

const publicShape = ({ slug, name, logo, url }) => ({ slug, name, logo, url });

// One supplier by slug: shown ones only unless `all`.
async function supplierBySlug(slug, { all = false } = {}) {
  if (!isSlugShape(slug)) return null;
  const [[row]] = await pool.query(
    `SELECT id, slug, name, logo_path AS logo, url, status, sort_order FROM suppliers
     WHERE slug = ? ${all ? "" : "AND status = 'active'"}`,
    [slug],
  );
  return row || null;
}

// For ticking a listing or linking a seller: any supplier, shown or hidden.
async function isSupplier(slug) {
  return Boolean(await supplierBySlug(slug, { all: true }));
}

// A URL-safe slug from a name, unique among suppliers.
async function uniqueSlug(name, db = pool) {
  const base = String(name || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ")
    .replace(/\b(limited|ltd|plc)\b/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 34)
    .replace(/-+$/, "") || "supplier";
  for (let n = 1; n < 1000; n += 1) {
    const slug = n === 1 ? base : `${base}-${n}`;
    const [found] = await db.query("SELECT 1 FROM suppliers WHERE slug = ?", [slug]);
    if (!found.length) return slug;
  }
  throw new Error("Could not make a unique supplier slug.");
}

module.exports = { DEFAULT_SUPPLIERS, seedSuppliers, listSuppliers, publicShape, supplierBySlug, isSupplier, isSlugShape, uniqueSlug };
