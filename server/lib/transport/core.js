// Transport: the parts every other transport module uses.
//
//   settings        Frontier's own pickup point, acceptance window, commission ...
//   price bands     distance-based prices set by Frontier (never by providers)
//   statuses        the booking lifecycle and which changes are allowed
//   transition()    the only way a booking's status changes (logged in
//                   transport_events, guarded against concurrent changes)
//   cargo           what a booking carries, and whether a vehicle can take it
const pool = require("../../db");
const { HttpError } = require("../validate");

// ---------------------------------------------------------------- settings
// ------------------------------------------------- what each size carries
// The most of each kind of load one vehicle of each size carries (Admin >
// Transport pricing changes them). A mixed load adds up: 1 cattle in a Small
// (up to 2) and 5 goats (up to 10) fill it. 0 = that size doesn't carry it.
const LOAD_CLASSES = [
  { key: "cattle", label: "Cattle", unit: "head" },
  { key: "goat", label: "Goats", unit: "head" },
  { key: "sheep", label: "Sheep", unit: "head" },
  { key: "pig", label: "Pigs", unit: "head" },
  { key: "poultry", label: "Poultry", unit: "birds" },
  { key: "other", label: "Others", unit: "head" },
  { key: "feed", label: "Feed", unit: "bags" },
];
// (Space: the weight limit below covers how heavy the animals are.)
const DEFAULT_CAPACITY = {
  bike: { cattle: 0, goat: 2, sheep: 2, pig: 2, poultry: 40, other: 0, feed: 4 },
  small: { cattle: 4, goat: 15, sheep: 15, pig: 8, poultry: 300, other: 4, feed: 25 },
  medium: { cattle: 12, goat: 50, sheep: 50, pig: 30, poultry: 1200, other: 12, feed: 100 },
  large: { cattle: 25, goat: 100, sheep: 100, pig: 60, poultry: 3000, other: 25, feed: 250 },
  extra_large: { cattle: 60, goat: 250, sheep: 250, pig: 150, poultry: 7000, other: 60, feed: 700 },
};

// Weight. Sellers choose each listing's weight per animal (or per bag) from
// ranges Frontier sets (the boundaries below: Under 5 kg, 5 - 50 kg, ...,
// Over 800 kg). Each vehicle size also has a weight limit, shown to buyers
// and transporters as its range ("1 - 4 t"). A load must be within both the
// weight and the head limits above.
// Each kind of animal has its own ranges: where each range ends, in kg.
// Feed is in exact bag sizes instead.
const DEFAULT_WEIGHT_BOUNDS = {
  cattle: [100, 200, 350, 500, 700],
  goat: [10, 20, 30, 45, 60],
  sheep: [15, 25, 40, 55, 70],
  pig: [15, 40, 70, 100, 150],
  poultry: [0.5, 1.5, 2.5, 4],
  other: [5, 15, 30, 60],
  feed: [5, 10, 25, 50],
};
// What the default ranges usually are, to help sellers choose ("min-max").
const WEIGHT_HINTS = {
  cattle: { "0-100": "young calves", "100-200": "weaners", "200-350": "young stock, heifers", "350-500": "cows", "500-700": "large cows, steers", "700-": "bulls, oxen" },
  goat: { "0-10": "kids", "10-20": "young goats", "20-30": "does", "30-45": "grown goats", "45-60": "large goats, bucks", "60-": "large bucks" },
  sheep: { "0-15": "lambs", "15-25": "young sheep", "25-40": "ewes", "40-55": "grown sheep", "55-70": "rams", "70-": "large rams" },
  pig: { "0-15": "piglets", "15-40": "weaners", "40-70": "growers", "70-100": "porkers", "100-150": "baconers", "150-": "sows, boars" },
  poultry: { "0-0.5": "chicks", "0.5-1.5": "growers, village chickens", "1.5-2.5": "broilers, layers", "2.5-4": "large broilers, ducks", "4-": "turkeys, geese" },
};
const DEFAULT_MAX_KG = { bike: 150, small: 1000, medium: 4000, large: 10000, extra_large: 30000 };
// A listing without a weight is counted at a typical weight for its kind.
const DEFAULT_UNIT_KG = { cattle: 400, goat: 35, sheep: 40, pig: 80, poultry: 2.5, other: 100, feed: 50 };

const DEFAULT_SETTINGS = {
  enabled: "1",
  accept_window_minutes: "60",
  gps_stale_minutes: "15",
  commission_pct: "0",
  auto_complete_hours: "24",
  frontier_pickup_label: "Frontier Farms & Consult",
  frontier_pickup_address: "",
  frontier_pickup_district: "",
  frontier_pickup_province: "",
  frontier_pickup_phone: "",
  frontier_pickup_lat: "",
  frontier_pickup_lng: "",
  // Price of each vehicle size, as a percentage of the distance price (100 = the band price).
  size_pct_bike: "100",
  size_pct_small: "100",
  size_pct_medium: "100",
  size_pct_large: "100",
  size_pct_extra_large: "100",
  // What each size carries (JSON, see DEFAULT_CAPACITY).
  size_capacity: "",
  // JSON: the weight range boundaries (kg) and each size's weight limit (kg).
  weight_bounds: "",
  size_max_kg: "",
};

// Vehicle sizes: providers give each vehicle one; buyers choose one at
// checkout. hint: example vehicles of that size.
const SIZES = [
  { key: "bike", label: "Bike", hint: "Motorbike, Cargo Tricycle, Bicycle with Carrier" },
  { key: "small", label: "Small", hint: "Pickup, Panel Van, Minibus" },
  { key: "medium", label: "Medium", hint: "Mitsubishi Canter, Toyota Dyna, Isuzu NPR" },
  { key: "large", label: "Large", hint: "Isuzu FTR, UD Truck, Hino 500" },
  { key: "extra_large", label: "Extra Large", hint: "Horse and Trailer, Interlink, Flatbed Trailer" },
];
const SIZE_KEYS = SIZES.map((x) => x.key);
const sizeLabel = (k) => (SIZES.find((x) => x.key === k) || {}).label || null;

// ------------------------------------------------------------- weights
// A list of kg values: positive, to 0.1 kg, smallest first.
function cleanBounds(list) {
  return Array.isArray(list)
    ? [...new Set(list.map(Number).filter((n) => Number.isFinite(n) && n > 0 && n <= 100000).map((n) => Math.round(n * 10) / 10))].sort((a, b) => a - b)
    : [];
}
// { kind: [bounds] } for every kind (LOAD_CLASSES), defaults where not set.
function readBounds(text) {
  let saved = null;
  try { saved = text ? JSON.parse(text) : null; } catch { saved = null; }
  return Object.fromEntries(LOAD_CLASSES.map(({ key }) => {
    const list = saved && !Array.isArray(saved) ? cleanBounds(saved[key]) : [];
    return [key, list.length ? list : [...DEFAULT_WEIGHT_BOUNDS[key]]];
  }));
}
function readMaxKg(text) {
  let saved = {};
  try { saved = text ? JSON.parse(text) : {}; } catch { saved = {}; }
  return Object.fromEntries(SIZE_KEYS.map((k) => {
    const v = Number(saved && saved[k]);
    return [k, Number.isFinite(v) && v > 0 ? v : DEFAULT_MAX_KG[k]];
  }));
}
const kgNum = (n) => Number(n).toLocaleString("en-GB", { maximumFractionDigits: 1 });
// 950 -> "950 kg"; 4000 -> "4 t"
const kgText = (kg) => (kg >= 1000 ? `${kgNum(kg / 1000)} t` : `${kgNum(kg)} kg`);
function rangeLabel(min, max) {
  if (!min) return `Under ${kgText(max)}`;
  if (max === null || max === undefined) return `Over ${kgText(min)}`;
  return min >= 1000 && max >= 1000 ? `${kgNum(min / 1000)} – ${kgNum(max / 1000)} t` : `${kgNum(min)} – ${kgText(max)}`;
}
// The ranges sellers choose from: [{ value: "5-50", min, max, label }].
// kind: for the usual descriptions ("young calves"); feed: exact bag sizes.
function rangesFrom(bounds, kind = null) {
  if (kind === "feed") {
    const bags = bounds.map((kg) => ({ value: `${kg}-${kg}`, min: kg, max: kg, label: `${kgNum(kg)} kg bag` }));
    const top = bounds[bounds.length - 1];
    return [...bags, { value: `${top}-`, min: top, max: null, label: `Over ${kgNum(top)} kg` }];
  }
  const edges = [0, ...bounds];
  const hints = WEIGHT_HINTS[kind] || {};
  return edges.map((min, i) => {
    const max = i + 1 < edges.length ? edges[i + 1] : null;
    const value = `${min}-${max === null ? "" : max}`;
    return { value, min, max, label: `${rangeLabel(min, max)}${hints[value] ? ` (${hints[value]})` : ""}` };
  });
}
const rangesByKind = (bounds) => Object.fromEntries(Object.entries(bounds).map(([k, b]) => [k, rangesFrom(b, k)]));
// "300-500", "800-" (over 800) or "50-50" (exactly, a bag) -> { min, max } (kg), or null.
function parseRange(value) {
  const m = String(value || "").trim().match(/^(\d{1,6}(?:\.\d{1,2})?)-(\d{1,6}(?:\.\d{1,2})?)?$/);
  if (!m) return null;
  const min = Number(m[1]);
  const max = m[2] === undefined ? null : Number(m[2]);
  if (max !== null && (max < min || max <= 0)) return null;
  return { min, max };
}
// One animal's (or bag's) weight used for the load: the middle of its range.
const unitKg = (min, max) => (max === null || max === undefined ? Number(min) * 1.2 : (Number(min) + Number(max)) / 2);
// The load's weight in kg: each line's quantity x its weight (a typical
// weight for its kind when the listing has none).
function loadKg(items, ctx) {
  let kg = 0;
  for (const it of items || []) {
    const key = cargoKeyOf(it);
    if (!key) continue;
    const known = it.weight_min !== null && it.weight_min !== undefined;
    kg += Number(it.quantity || 0) * (known ? unitKg(it.weight_min, it.weight_max) : DEFAULT_UNIT_KG[classOfKey(key, ctx.labels)] || 100);
  }
  return Math.round(kg);
}
// Each size's weight range for buyers and transporters: "Up to 150 kg", "150 kg - 1 t", ...
function sizeRanges(maxKg) {
  return Object.fromEntries(SIZE_KEYS.map((k, i) => {
    const prev = i ? maxKg[SIZE_KEYS[i - 1]] : 0;
    return [k, prev ? `${kgText(prev)} – ${kgText(maxKg[k])}` : `Up to ${kgText(maxKg[k])}`];
  }));
}
// The sizes with what each carries by weight, for the pages.
async function sizesWithRanges(conn = pool) {
  const ranges = sizeRanges((await getSettings(conn)).max_kg);
  return SIZES.map((x) => ({ ...x, range: ranges[x.key] }));
}

function readCapacity(text) {
  let saved = {};
  try { saved = text ? JSON.parse(text) : {}; } catch { saved = {}; }
  return Object.fromEntries(SIZE_KEYS.map((size) => [size, Object.fromEntries(LOAD_CLASSES.map(({ key }) => {
    const v = saved && saved[size] ? Number(saved[size][key]) : NaN;
    return [key, Number.isFinite(v) && v >= 0 ? v : DEFAULT_CAPACITY[size][key]];
  }))]));
}

async function getSettings(conn = pool) {
  const [rows] = await conn.query("SELECT name, value FROM transport_settings");
  const out = { ...DEFAULT_SETTINGS };
  rows.forEach((r) => { if (r.name in out) out[r.name] = r.value ?? ""; });
  const num = (v, d) => (Number.isFinite(Number(v)) && String(v) !== "" ? Number(v) : d);
  return {
    enabled: out.enabled === "1",
    accept_window_minutes: Math.max(5, num(out.accept_window_minutes, 60)),
    gps_stale_minutes: Math.max(2, num(out.gps_stale_minutes, 15)),
    commission_pct: Math.min(100, Math.max(0, num(out.commission_pct, 0))),
    auto_complete_hours: Math.min(168, Math.max(0, Math.round(num(out.auto_complete_hours, 24)))),
    size_pct: Object.fromEntries(SIZE_KEYS.map((k) => [k, Math.min(1000, Math.max(1, num(out[`size_pct_${k}`], 100)))])),
    capacity: readCapacity(out.size_capacity),
    weight_bounds: readBounds(out.weight_bounds),
    weight_ranges: rangesByKind(readBounds(out.weight_bounds)),
    max_kg: readMaxKg(out.size_max_kg),
    frontier_pickup: {
      label: out.frontier_pickup_label || "Frontier Farms & Consult",
      address: out.frontier_pickup_address || "",
      district: out.frontier_pickup_district || "",
      province: out.frontier_pickup_province || "",
      phone: out.frontier_pickup_phone || "",
      lat: out.frontier_pickup_lat === "" ? null : num(out.frontier_pickup_lat, null),
      lng: out.frontier_pickup_lng === "" ? null : num(out.frontier_pickup_lng, null),
    },
  };
}

async function saveSettings(values) {
  const entries = Object.entries(values).filter(([k]) => k in DEFAULT_SETTINGS);
  for (const [name, value] of entries) {
    await pool.query(
      "INSERT INTO transport_settings (name, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)",
      [name, value === null || value === undefined ? "" : String(value)],
    );
  }
  return getSettings();
}

// -------------------------------------------------------------- price bands
const round2 = (n) => Math.round(Number(n) * 100) / 100;

async function activeBands(conn = pool) {
  const [rows] = await conn.query("SELECT * FROM transport_price_bands WHERE is_active = 1 ORDER BY min_km, id");
  return rows.map(bandView);
}

function bandView(b) {
  return {
    id: b.id,
    min_km: Number(b.min_km),
    max_km: b.max_km === null ? null : Number(b.max_km),
    base_fee: Number(b.base_fee),
    per_km: Number(b.per_km),
    is_active: Boolean(b.is_active),
    label: bandLabel(b),
  };
}

function bandLabel(b) {
  const min = Number(b.min_km);
  return b.max_km === null || b.max_km === undefined ? `Above ${min} km` : `${min} – ${Number(b.max_km)} km`;
}

// The band for a distance: min_km <= km < max_km (the last band may be open-ended).
function bandFor(km, bands) {
  return bands.find((b) => km >= b.min_km && (b.max_km === null || km < b.max_km)) || null;
}

// pct: the chosen vehicle size's price, as a percentage of the band price.
function priceFor(km, bands, commissionPct = 0, pct = 100) {
  const band = bandFor(km, bands);
  if (!band) return null;
  const fee = round2(((band.base_fee + band.per_km * km) * pct) / 100);
  const commission = round2((fee * commissionPct) / 100);
  return { band, fee, commission, earning: round2(fee - commission) };
}

// Active bands must not overlap. Returns a message, or null.
function overlapProblem(bands) {
  const list = [...bands].filter((b) => b.is_active).sort((a, b) => a.min_km - b.min_km);
  for (let i = 1; i < list.length; i++) {
    const prev = list[i - 1];
    if (prev.max_km === null || prev.max_km > list[i].min_km) {
      return `The bands ${bandLabel(prev)} and ${bandLabel(list[i])} overlap. Each distance may only fall in one active band.`;
    }
  }
  return null;
}

// Distances no active band covers (shown to the admin).
function bandGaps(bands) {
  const list = [...bands].filter((b) => b.is_active).sort((a, b) => a.min_km - b.min_km);
  const gaps = [];
  let reach = 0;
  for (const b of list) {
    if (b.min_km > reach) gaps.push(`${reach} – ${b.min_km} km`);
    if (b.max_km === null) return gaps;
    reach = Math.max(reach, b.max_km);
  }
  gaps.push(`above ${reach} km`);
  return gaps;
}

// ----------------------------------------------------------------- statuses
const STATUS_LABELS = {
  pending_payment: "Awaiting payment",
  payment_confirmed: "Payment confirmed",
  awaiting_provider: "Awaiting provider acceptance",
  provider_accepted: "Provider assigned",
  vehicle_selected: "Vehicle selected",
  awaiting_collection: "Awaiting collection",
  collection_submitted: "Collection documentation submitted",
  collection_confirmed: "Collection confirmed",
  in_transit: "In transit",
  arrived: "Arrived at destination",
  delivery_submitted: "Delivery documentation submitted",
  awaiting_confirmation: "Awaiting customer confirmation",
  completed: "Completed",
  awaiting_reassignment: "Awaiting reassignment",
  disputed: "Delivery disputed",
  cancelled: "Cancelled",
  refund_pending: "Refund pending",
  refunded: "Refunded",
};

// Allowed status changes. Anything else is refused by transition().
const TRANSITIONS = {
  pending_payment: ["payment_confirmed", "cancelled"],
  payment_confirmed: ["awaiting_provider", "awaiting_reassignment", "provider_accepted", "refund_pending"],
  awaiting_provider: ["provider_accepted", "awaiting_reassignment", "refund_pending"],
  awaiting_reassignment: ["awaiting_provider", "provider_accepted", "refund_pending"],
  provider_accepted: ["vehicle_selected", "awaiting_reassignment", "refund_pending"],
  vehicle_selected: ["awaiting_collection"],
  awaiting_collection: ["collection_submitted", "awaiting_reassignment", "refund_pending"],
  collection_submitted: ["collection_confirmed", "awaiting_reassignment", "refund_pending"],
  collection_confirmed: ["in_transit"],
  in_transit: ["arrived"],
  arrived: ["delivery_submitted"],
  delivery_submitted: ["awaiting_confirmation"],
  awaiting_confirmation: ["completed", "disputed"],
  disputed: ["completed", "refund_pending"],
  refund_pending: ["refunded"],
  completed: [],
  cancelled: [],
  refunded: [],
};

// Groups used by lists and filters.
const GROUPS = {
  unpaid: ["pending_payment"],
  pending: ["payment_confirmed", "awaiting_provider", "awaiting_reassignment"],
  accepted: ["provider_accepted", "vehicle_selected", "awaiting_collection", "collection_submitted", "collection_confirmed"],
  active: ["in_transit", "arrived", "delivery_submitted", "awaiting_confirmation"],
  completed: ["completed"],
  disputed: ["disputed"],
  closed: ["cancelled", "refund_pending", "refunded"],
};
// A vehicle on one of these bookings is busy.
const VEHICLE_BUSY = ["provider_accepted", "vehicle_selected", "awaiting_collection", "collection_submitted", "collection_confirmed", "in_transit", "arrived", "delivery_submitted"];
// Before the goods leave the seller.
const BEFORE_COLLECTION = ["pending_payment", "payment_confirmed", "awaiting_provider", "awaiting_reassignment", "provider_accepted", "awaiting_collection", "collection_submitted"];

const ACTOR_KINDS = ["system", "customer", "seller", "provider", "admin"];

function conflict(message) {
  return new HttpError(409, message);
}

async function logEvent(conn, bookingId, { from = null, to = null, event, actor = "system", actorName = null, detail = "" }) {
  await conn.query(
    "INSERT INTO transport_events (booking_id, from_status, to_status, event, actor, actor_name, detail) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [bookingId, from, to, String(event).slice(0, 40), ACTOR_KINDS.includes(actor) ? actor : "system", actorName ? String(actorName).slice(0, 150) : null, String(detail || "").slice(0, 1000)],
  );
}

// Changes a booking's status: checks the change is allowed, applies it only
// if nobody changed the booking meanwhile, and logs it. `set` holds other
// columns to update in the same statement (values, or { raw: "NOW()" }).
async function transition(conn, booking, to, { event, actor = "system", actorName = null, detail = "", set = {} } = {}) {
  const from = booking.status;
  if (!(TRANSITIONS[from] || []).includes(to)) {
    throw conflict(`This delivery can't go from "${STATUS_LABELS[from] || from}" to "${STATUS_LABELS[to] || to}".`);
  }
  const cols = ["status = ?"];
  const params = [to];
  for (const [col, value] of Object.entries(set)) {
    if (!/^[a-z_]+$/.test(col)) throw new Error(`Bad column ${col}`);
    if (value && typeof value === "object" && value.raw === "NOW()") cols.push(`${col} = NOW()`);
    else {
      cols.push(`${col} = ?`);
      params.push(value);
    }
  }
  const [result] = await conn.query(`UPDATE transport_bookings SET ${cols.join(", ")} WHERE id = ? AND status = ?`, [...params, booking.id, from]);
  if (!result.affectedRows) throw conflict("This delivery was just updated by someone else. Please refresh and try again.");
  await logEvent(conn, booking.id, { from, to, event: event || to, actor, actorName, detail });
  booking.status = to;
  return booking;
}

// Runs fn(conn, booking) in a transaction with the booking row locked.
async function withBooking(bookingId, fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[booking]] = await conn.query("SELECT * FROM transport_bookings WHERE id = ? FOR UPDATE", [bookingId]);
    if (!booking) throw new HttpError(404, "Delivery not found.");
    const out = await fn(conn, booking);
    await conn.commit();
    return out;
  } catch (error) {
    await conn.rollback().catch(() => {});
    throw error;
  } finally {
    conn.release();
  }
}

// -------------------------------------------------------------------- cargo
// What an order carries: an animal category ('a<id>') or feed ('feed').
const cargoKeyOf = (o) => (o.animal_kind === "feed" ? "feed" : o.animal_id ? `a${o.animal_id}` : null);

// { key: quantity } for a list of orders/lines with animal_id, animal_kind, quantity.
function loadOf(items) {
  const load = {};
  for (const it of items) {
    const k = cargoKeyOf(it);
    if (!k) continue;
    load[k] = (load[k] || 0) + Number(it.quantity || 0);
  }
  return load;
}

// A vehicle takes any load its size allows: the buyer chose the size, and
// the size is matched separately. Per-animal load limits are no longer set,
// so any an older version stored are ignored here.
function vehicleFits(cargo, load) {
  return Object.keys(load).length > 0;
}

// Which kind of load (LOAD_CLASSES) an animal is, from its name.
function classOfName(name) {
  const n = String(name || "").toLowerCase();
  if (/cattle|cow|bull|heifer|\box(en)?\b|steer|calf|calves|beef|dairy/.test(n)) return "cattle";
  if (/goat/.test(n)) return "goat";
  if (/sheep|lamb|ram\b|ewe/.test(n)) return "sheep";
  if (/pig|swine|hog|sow|boar|piglet/.test(n)) return "pig";
  if (/poultry|chicken|broiler|layer|hen|cock|duck|turkey|guinea|bird|quail|pigeon/.test(n)) return "poultry";
  return "other";
}
const classOfKey = (key, labels) => (key === "feed" ? "feed" : classOfName(((labels || []).find((l) => l.key === key) || {}).label));

// What the size checks need: { capacity, labels }.
async function fitContext(conn = pool) {
  const [settings, labels] = await Promise.all([getSettings(conn), cargoLabels(conn)]);
  return { capacity: settings.capacity, max_kg: settings.max_kg, labels };
}
// How full one vehicle of this size is with the load (1 = full; Infinity =
// it can't carry some of it).
function loadShare(load, size, ctx) {
  const cap = (ctx.capacity || {})[size] || {};
  let share = 0;
  for (const [key, qty] of Object.entries(load || {})) {
    if (!Number(qty)) continue;
    const max = Number(cap[classOfKey(key, ctx.labels)]) || 0;
    if (max <= 0) return Infinity;
    share += Number(qty) / max;
  }
  return share;
}
// kg: the load's weight (loadKg), checked against the size's weight limit.
const sizeFits = (size, load, ctx, kg = 0) => Boolean(size) && Object.keys(load || {}).length > 0 && loadShare(load, size, ctx) <= 1 + 1e-9
  && (!kg || !ctx.max_kg || kg <= Number(ctx.max_kg[size]));
// The smallest size that carries the load, or null (too much for one vehicle).
const smallestSize = (load, ctx, kg = 0) => SIZE_KEYS.find((k) => sizeFits(k, load, ctx, kg)) || null;
const sizeRank = (k) => SIZE_KEYS.indexOf(k);
// A vehicle can take a job when its size carries the load and it is at least
// the size the buyer chose (a bigger vehicle can do a smaller size's job).
const vehicleSuits = (v, job, ctx) => Boolean(v.size_class) && sizeFits(v.size_class, job.load, ctx, job.kg) && (!job.size || sizeRank(v.size_class) >= sizeRank(job.size));

async function cargoLabels(conn = pool) {
  const [animals] = await conn.query("SELECT id, name FROM animals WHERE kind = 'livestock' ORDER BY sort_order, name");
  return [...animals.map((a) => ({ key: `a${a.id}`, label: a.name, unit: a.name === "Poultry" ? "birds" : "head" })), { key: "feed", label: "Feed", unit: "bags" }];
}

function loadText(load, labels) {
  return Object.entries(load).map(([k, q]) => {
    const l = labels.find((x) => x.key === k);
    return `${q} ${l ? (l.key === "feed" ? "bags of feed" : `${l.unit === "birds" ? (q === 1 ? "bird" : "birds") : "head"} of ${l.label.toLowerCase()}`) : k}`;
  }).join(", ");
}

// Orders a booking carries, with what each one is.
async function bookingOrders(conn, bookingId) {
  const [rows] = await conn.query(
    `SELECT o.*, a.id AS animal_id, a.name AS animal_name, a.kind AS animal_kind, l.weight_min, l.weight_max,
       (SELECT li.thumb_path FROM livestock_images li WHERE li.livestock_id = o.livestock_id ORDER BY li.sort_order, li.id LIMIT 1) AS thumb_path
     FROM transport_booking_orders bo
     JOIN orders o ON o.id = bo.order_id
     LEFT JOIN livestock l ON l.id = o.livestock_id
     LEFT JOIN categories c ON c.id = l.category_id
     LEFT JOIN animals a ON a.id = c.animal_id
     WHERE bo.booking_id = ? ORDER BY o.id`,
    [bookingId],
  );
  return rows;
}

const bookingRef = (id) => `TR-${1000 + Number(id)}`;
// "Plot 1, Great East Rd, Chongwe, Lusaka": the physical address with its
// district and province, without repeating a part already written.
function placeText(...parts) {
  const out = [];
  for (const raw of parts) {
    const part = String(raw || "").trim();
    if (!part) continue;
    const seen = out.join(", ").toLowerCase();
    if (seen.split(/,\s*/).includes(part.toLowerCase())) continue;
    out.push(part);
  }
  return out.join(", ");
}
const pickupPlace = (b) => placeText(b.pickup_address, b.pickup_district, b.pickup_province) || b.pickup_label;
const destPlace = (b) => placeText(b.dest_address, b.dest_district, b.dest_province);
const isNum = (v) => v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v));
function point(lat, lng) {
  return isNum(lat) && isNum(lng) && Math.abs(Number(lat)) <= 90 && Math.abs(Number(lng)) <= 180 && !(Number(lat) === 0 && Number(lng) === 0)
    ? { lat: Number(lat), lng: Number(lng) }
    : null;
}

module.exports = {
  DEFAULT_SETTINGS, getSettings, saveSettings,
  activeBands, bandView, bandLabel, bandFor, priceFor, overlapProblem, bandGaps, round2,
  STATUS_LABELS, TRANSITIONS, GROUPS, VEHICLE_BUSY, BEFORE_COLLECTION,
  logEvent, transition, withBooking, conflict,
  cargoKeyOf, loadOf, vehicleFits, cargoLabels, loadText, bookingOrders,
  LOAD_CLASSES, DEFAULT_CAPACITY, fitContext, loadShare, sizeFits, smallestSize, sizeRank, vehicleSuits, classOfName,
  DEFAULT_MAX_KG, DEFAULT_WEIGHT_BOUNDS, rangesFrom, parseRange, rangeLabel, loadKg, kgText, sizeRanges, sizesWithRanges, cleanBounds,
  bookingRef, point, placeText, pickupPlace, destPlace,
  SIZES, SIZE_KEYS, sizeLabel,
};
