// Pickup points: where a listing is collected from.
//
//   - a seller's main pickup point (sellers.pickup_*, with an optional name),
//   - a seller's extra pickup points / store branches (seller_pickups),
//   - Frontier's own (transport settings), for listings without a seller.
//
// A listing points at a branch with livestock.pickup_id; NULL means the
// seller's main one (or Frontier's when it has no seller). Customers see a
// pickup point by its key and the place the seller chose (its name, if it
// has one, else its address), with its town: "f" (Frontier), "s12" (seller
// 12's main point) or "p34" (branch 34). Sellers and coordinates stay private.
const pool = require("../db");
const { text, positiveInt, HttpError } = require("./validate");
const core = require("./transport/core");
const zambia = require("../../public/js/zambia-districts");

// Joins and columns for a listing's pickup point (listing alias `l`).
const PICKUP_JOIN = `LEFT JOIN sellers ps ON ps.id = l.seller_id
  LEFT JOIN seller_pickups sp ON sp.id = l.pickup_id AND sp.seller_id = l.seller_id`;
const KEY_SQL = "CASE WHEN sp.id IS NOT NULL THEN CONCAT('p', sp.id) WHEN l.seller_id IS NOT NULL THEN CONCAT('s', l.seller_id) ELSE 'f' END";
const LAT_SQL = "IF(sp.id IS NOT NULL, sp.lat, ps.pickup_lat)";
const LNG_SQL = "IF(sp.id IS NOT NULL, sp.lng, ps.pickup_lng)";
const PICKUP_COLS = `${KEY_SQL} AS pickup_key,
  IF(sp.id IS NOT NULL, sp.name, ps.pickup_name) AS pickup_name,
  IF(sp.id IS NOT NULL, sp.address, ps.pickup_address) AS pickup_address,
  IF(sp.id IS NOT NULL, sp.district, ps.pickup_district) AS pickup_district,
  IF(sp.id IS NOT NULL, sp.province, ps.province) AS pickup_province,
  ${LAT_SQL} AS pickup_lat, ${LNG_SQL} AS pickup_lng`;

// "f", "s12", "p34", "at:PHI Mall, Lusaka" or "town:Chongwe" -> { frontier }
// | { seller } | { branch } | { at } | { town }, else null. "at:" is every
// pickup point without a name at that place (sellers sharing one place show
// once in the customers' filter); "town:" (older links) every one in a town.
function readKey(value) {
  const v = String(value || "").trim();
  if (v === "f") return { frontier: true };
  const a = /^at:(.{2,255})$/.exec(v);
  if (a) return { at: a[1] };
  const t = /^town:(.{2,80})$/.exec(v);
  if (t) return { town: t[1] };
  const m = /^([sp])([1-9]\d{0,9})$/.exec(v);
  if (!m) return null;
  return m[1] === "s" ? { seller: Number(m[2]) } : { branch: Number(m[2]) };
}
const TOWN_SQL = "COALESCE(NULLIF(pickup_district, ''), province)";
// SQL for "collected from this pickup point": [clause, params].
function keyWhere(key) {
  if (!key) return null;
  if (key.frontier) return ["l.seller_id IS NULL", []];
  if (key.seller) return ["l.seller_id = ? AND l.pickup_id IS NULL", [key.seller]];
  if (key.at) {
    return [`((l.pickup_id IS NULL AND l.seller_id IN (SELECT id FROM sellers WHERE (pickup_name IS NULL OR pickup_name = '') AND pickup_address = ?))
      OR l.pickup_id IN (SELECT id FROM seller_pickups WHERE (name IS NULL OR name = '') AND address = ?))`, [key.at, key.at]];
  }
  if (key.town) {
    return [`((l.pickup_id IS NULL AND l.seller_id IN (SELECT id FROM sellers WHERE (pickup_name IS NULL OR pickup_name = '') AND ${TOWN_SQL} = ?))
      OR l.pickup_id IN (SELECT id FROM seller_pickups WHERE (name IS NULL OR name = '') AND COALESCE(NULLIF(district, ''), province) = ?))`, [key.town, key.town]];
  }
  return ["l.pickup_id = ?", [key.branch]];
}

const num = (v) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

// What customers see of a row with the PICKUP_COLS (Frontier's own filled in
// from the settings). Coordinates only when `withPoint`.
function publicPickup(row, frontier, { withPoint = false } = {}) {
  const own = row.pickup_key === "f";
  const name = own ? (frontier && frontier.label) || "Frontier" : row.pickup_name || row.pickup_address || null;
  const district = own ? (frontier && frontier.district) || null : row.pickup_district || null;
  const province = own ? (frontier && frontier.province) || null : row.pickup_province || null;
  const lat = own ? num(frontier && frontier.lat) : num(row.pickup_lat);
  const lng = own ? num(frontier && frontier.lng) : num(row.pickup_lng);
  const out = { key: row.pickup_key, name, district, province, label: name || district || province || "Pickup point" };
  if (withPoint) Object.assign(out, lat !== null && lng !== null ? { lat, lng } : { lat: null, lng: null });
  return out;
}
const frontierPickup = async () => (await core.getSettings()).frontier_pickup;

function kmBetween(a, b) {
  const r = (d) => (d * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

// The pickup points with listings matching `where` (built on FROM `from`),
// with how many each has; labels made unique ("Lusaka", "Lusaka 2").
// byPlace: pickup points without a name at the same place (sellers sharing
// one) become one entry (key "at:<place>"), for the customers' filter.
async function pointsWith(from, where, params, { byPlace = false } = {}) {
  const [rows] = await pool.query(
    `SELECT ${KEY_SQL} AS pickup_key, COUNT(*) AS n,
       MAX(IF(sp.id IS NOT NULL, sp.name, ps.pickup_name)) AS pickup_name,
       MAX(IF(sp.id IS NOT NULL, sp.address, ps.pickup_address)) AS pickup_address,
       MAX(IF(sp.id IS NOT NULL, sp.district, ps.pickup_district)) AS pickup_district,
       MAX(IF(sp.id IS NOT NULL, sp.province, ps.province)) AS pickup_province,
       MAX(${LAT_SQL}) AS pickup_lat, MAX(${LNG_SQL}) AS pickup_lng
     ${from} ${PICKUP_JOIN}
     WHERE ${where}
     GROUP BY pickup_key
     ORDER BY n DESC`,
    params,
  );
  const frontier = rows.some((r) => r.pickup_key === "f") ? await frontierPickup() : null;
  let points = rows.map((r) => ({ ...publicPickup(r, frontier, { withPoint: true }), product_count: Number(r.n) }));
  if (byPlace) {
    const places = new Map();
    const named = new Map(rows.map((r) => [r.pickup_key, Boolean(r.pickup_name)]));
    points = points.filter((p) => {
      if (named.get(p.key) || p.key === "f" || !p.name) return true;
      const first = places.get(p.name);
      if (!first) {
        places.set(p.name, Object.assign(p, { key: `at:${p.name}` }));
        return true;
      }
      first.product_count += p.product_count;
      return false;
    });
  }
  const seen = {};
  points.forEach((p) => {
    seen[p.label] = (seen[p.label] || 0) + 1;
    if (seen[p.label] > 1) p.label = `${p.label} ${seen[p.label]}`;
  });
  return points;
}

// ------------------------------------------------------------- the seller's

// A seller's pickup points: the main one first, then the branches.
async function sellerPoints(sellerId, conn = pool) {
  const [[s]] = await conn.query(
    "SELECT id, province, pickup_name, pickup_district, pickup_address, pickup_lat, pickup_lng FROM sellers WHERE id = ?",
    [sellerId],
  );
  if (!s) return [];
  const [branches] = await conn.query(
    `SELECT sp.id, sp.name, sp.district, sp.province, sp.address, sp.lat, sp.lng,
       (SELECT COUNT(*) FROM livestock l WHERE l.pickup_id = sp.id) AS listing_count
     FROM seller_pickups sp WHERE sp.seller_id = ? ORDER BY COALESCE(sp.name, sp.district, sp.province), sp.id`,
    [sellerId],
  );
  const [[{ n }]] = await conn.query("SELECT COUNT(*) AS n FROM livestock WHERE seller_id = ? AND pickup_id IS NULL", [sellerId]);
  const main = {
    id: null,
    main: true,
    name: s.pickup_name || null,
    district: s.pickup_district || null,
    province: s.province || null,
    address: s.pickup_address || null,
    lat: num(s.pickup_lat),
    lng: num(s.pickup_lng),
    set: num(s.pickup_lat) !== null && num(s.pickup_lng) !== null,
    listing_count: Number(n),
  };
  return [main, ...branches.map((b) => ({
    id: b.id, main: false, name: b.name || null, district: b.district, province: b.province, address: b.address,
    lat: num(b.lat), lng: num(b.lng), set: true, listing_count: Number(b.listing_count),
  }))];
}

// The branch a seller chose for a listing (form value "" = the main one).
// -> { given, pickup_id, province } or throws a 422 with errors.pickup_id.
async function chosenPickup(body, sellerId, conn = pool) {
  if (!body || !("pickup_id" in body)) return { given: false };
  const raw = String(body.pickup_id || "");
  if (raw === "" || raw === "main") {
    const [[s]] = sellerId ? await conn.query("SELECT province FROM sellers WHERE id = ?", [sellerId]) : [[null]];
    return { given: true, pickup_id: null, province: (s && s.province) || null };
  }
  const id = positiveInt(raw);
  const [[b]] = id && sellerId ? await conn.query("SELECT id, province FROM seller_pickups WHERE id = ? AND seller_id = ?", [id, sellerId]) : [[null]];
  if (!b) {
    const e = new HttpError(422, "Please correct the highlighted fields.");
    e.errors = { pickup_id: "Please choose one of your pickup points." };
    throw e;
  }
  return { given: true, pickup_id: b.id, province: b.province || null };
}

// A pickup point's name: optional (without one it goes by its town), short.
function readName(value, { required = false } = {}) {
  const name = text(value, 80);
  if (name === undefined) return { error: "The name must be 80 characters or fewer." };
  if (!name) return required ? { error: "Please give this pickup point a name, e.g. Chongwe Branch." } : { name: null };
  if (name.length < 2) return { error: "Please give this pickup point a name, e.g. Chongwe Branch." };
  return { name };
}

// The province of a branch: from its district, else from the map.
function provinceOf(district, placeProvince) {
  return (district && zambia.provinceOf(district)) || placeProvince || null;
}

module.exports = {
  PICKUP_JOIN, PICKUP_COLS, KEY_SQL, LAT_SQL, LNG_SQL,
  readKey, keyWhere, publicPickup, frontierPickup, pointsWith, kmBetween,
  sellerPoints, chosenPickup, readName, provinceOf,
};
