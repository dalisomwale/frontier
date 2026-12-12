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
  { key: "manure", label: "Manure & compost", unit: "bags" },
  { key: "equipment", label: "Equipment", unit: "items" },
];
// Goods sold by the tonne or the truck load count by weight only (their
// room is the weight); "bulk" has no room limit of its own.
const BULK_UNITS = ["tonne", "load"];
// (Space: the weight limit below covers how heavy the animals are.)
const DEFAULT_CAPACITY = {
  bike: { cattle: 0, goat: 1, sheep: 1, pig: 1, poultry: 10, other: 1, feed: 2, manure: 2, equipment: 1 },
  small: { cattle: 4, goat: 15, sheep: 15, pig: 8, poultry: 300, other: 4, feed: 25, manure: 25, equipment: 2 },
  medium: { cattle: 12, goat: 50, sheep: 50, pig: 30, poultry: 1200, other: 12, feed: 100, manure: 100, equipment: 4 },
  large: { cattle: 25, goat: 100, sheep: 100, pig: 60, poultry: 3000, other: 25, feed: 250, manure: 250, equipment: 8 },
  extra_large: { cattle: 60, goat: 250, sheep: 250, pig: 150, poultry: 7000, other: 60, feed: 700, manure: 700, equipment: 16 },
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
  manure: [10, 25, 50],
  equipment: [50, 200, 500, 1000, 3000],
  // Units with their own choices: a bale of hay, a truck load of manure.
  "feed:bale": [25, 250, 600],
  "manure:load": [1000, 3000, 7000, 15000],
};
// Lists of exact sizes (bags), not ranges.
const EXACT_SIZES = ["feed", "manure"];
// What the default ranges usually are, to help sellers choose ("min-max").
const WEIGHT_HINTS = {
  cattle: { "0-100": "young calves", "100-200": "weaners", "200-350": "young stock, heifers", "350-500": "cows", "500-700": "large cows, steers", "700-": "bulls, oxen" },
  goat: { "0-10": "kids", "10-20": "young goats", "20-30": "does", "30-45": "grown goats", "45-60": "large goats, bucks", "60-": "large bucks" },
  sheep: { "0-15": "lambs", "15-25": "young sheep", "25-40": "ewes", "40-55": "grown sheep", "55-70": "rams", "70-": "large rams" },
  pig: { "0-15": "piglets", "15-40": "weaners", "40-70": "growers", "70-100": "porkers", "100-150": "baconers", "150-": "sows, boars" },
  poultry: { "0-0.5": "chicks", "0.5-1.5": "growers, village chickens", "1.5-2.5": "broilers, layers", "2.5-4": "large broilers, ducks", "4-": "turkeys, geese" },
  equipment: { "0-50": "hand tools, sprayers", "50-200": "chaff cutters, small pumps", "200-500": "hammer mills, feed mixers", "500-1000": "large mills, small trailers", "1000-3000": "trailers, small tractors", "3000-": "tractors" },
  "feed:bale": { "0-25": "small square bale", "25-250": "large square bale", "250-600": "round bale", "600-": "large round bale" },
  "manure:load": { "0-1000": "pickup load", "1000-3000": "small truck load", "3000-7000": "truck load", "7000-15000": "large truck load", "15000-": "trailer load" },
};
// The weight-choice lists there are: each kind's, plus "kind:unit" ones.
const WEIGHT_KEYS = () => [...LOAD_CLASSES.map((c) => c.key), "feed:bale", "manure:load"];
// Names for the admin page.
const WEIGHT_LIST_NAMES = { "feed:bale": "Hay bales", "manure:load": "Manure truck loads" };
const DEFAULT_MAX_KG = { bike: 10, small: 1000, medium: 4000, large: 10000, extra_large: 30000 };
// A listing without a weight is counted at a typical weight for its kind.
const DEFAULT_UNIT_KG = { cattle: 400, goat: 35, sheep: 40, pig: 80, poultry: 2.5, other: 100, feed: 50, manure: 50, equipment: 300, bulk: 1000 };

const DEFAULT_SETTINGS = {
  enabled: "1",
  // How transport is priced: "bands" (distance bands x each vehicle type's
  // %) or "rates" (each vehicle type's own base fee, per km, per minute and
  // per kg rates, with a minimum charge).
  pricing_mode: "bands",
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

// ------------------------------------------------------- vehicle types
// Providers give each vehicle a type (size); buyers' orders are matched to
// one. Frontier manages them (Admin > Transport pricing): name, picture,
// weight limit, price and room. Ordered by weight limit, lightest first:
// that order is what "bigger" means. Hidden types aren't offered for new
// vehicles or orders; their vehicles get no requests until moved.
// SIZES / SIZE_KEYS: the types offered now, kept up to date in place (the
// same arrays everywhere); ALL_TYPES: every type, hidden ones too.
const ARTS = ["bike", "small", "medium", "large", "extra_large"];
const DEFAULT_TYPES = [
  { key: "bike", label: "Bike", art: "bike" },
  { key: "small", label: "Small", art: "small" },
  { key: "medium", label: "Medium", art: "medium" },
  { key: "large", label: "Large", art: "large" },
  { key: "extra_large", label: "Extra Large", art: "extra_large" },
];
const SIZES = [];
const SIZE_KEYS = [];
const ALL_TYPES = new Map();
let typesAt = 0;
const sizeLabel = (k) => (ALL_TYPES.get(k) || {}).label || null;

// Room per kind of load: what was saved, else the defaults (a new type's
// missing kinds count as 0 = doesn't carry them).
function capacityOf(saved, key) {
  return Object.fromEntries(LOAD_CLASSES.map(({ key: c }) => {
    const v = saved && saved[c] !== undefined ? Number(saved[c]) : NaN;
    return [c, Number.isFinite(v) && v >= 0 ? v : (DEFAULT_CAPACITY[key] || {})[c] || 0];
  }));
}
function useTypes(list) {
  const sorted = [...list].sort((a, b) => a.max_kg - b.max_kg || a.label.localeCompare(b.label));
  ALL_TYPES.clear();
  SIZES.length = 0;
  SIZE_KEYS.length = 0;
  sorted.forEach((t) => {
    ALL_TYPES.set(t.key, t);
    if (t.active) { SIZES.push(t); SIZE_KEYS.push(t.key); }
  });
}
const typeOfRow = (r) => {
  let cap = {};
  try { cap = r.capacity ? JSON.parse(r.capacity) : {}; } catch { cap = {}; }
  return { key: r.type_key, label: r.label, art: ARTS.includes(r.art) ? r.art : "small", max_kg: Number(r.max_kg), price_pct: Number(r.price_pct), rates: ratesOfRow(r), capacity: capacityOf(cap, r.type_key), active: Boolean(r.is_active), hint: "" };
};
// A type's rates (0 when not set, or before the columns exist).
const RATE_KEYS = ["base_fee", "per_km", "per_min", "per_kg", "min_fee"];
function ratesOfRow(r) {
  return Object.fromEntries(RATE_KEYS.map((k) => [k, Number.isFinite(Number(r[k])) ? Number(r[k]) : 0]));
}
// The first time: the five built-in types, with what was set for them before.
async function seedTypes(conn) {
  const [rows] = await conn.query("SELECT name, value FROM transport_settings WHERE name LIKE 'size\\_%'");
  const old = Object.fromEntries(rows.map((r) => [r.name, r.value]));
  let cap = {};
  let kg = {};
  try { cap = old.size_capacity ? JSON.parse(old.size_capacity) : {}; } catch { cap = {}; }
  try { kg = old.size_max_kg ? JSON.parse(old.size_max_kg) : {}; } catch { kg = {}; }
  for (const t of DEFAULT_TYPES) {
    const pct = Number(old[`size_pct_${t.key}`]);
    const max = Number(kg[t.key]);
    await conn.query(
      "INSERT IGNORE INTO transport_vehicle_types (type_key, label, art, max_kg, price_pct, capacity) VALUES (?, ?, ?, ?, ?, ?)",
      [t.key, t.label, t.art, Number.isFinite(max) && max > 0 ? max : DEFAULT_MAX_KG[t.key], Number.isFinite(pct) && pct > 0 ? pct : 100, JSON.stringify(capacityOf(cap[t.key], t.key))],
    );
  }
}
// Reads the types (at most every 10 seconds unless forced). Without the
// table (not created yet), the built-in five are used.
async function loadTypes(conn = pool, { force = false } = {}) {
  if (!force && typesAt && Date.now() - typesAt < 10000) return SIZES;
  try {
    let [rows] = await conn.query("SELECT * FROM transport_vehicle_types");
    if (!rows.length) {
      await seedTypes(conn);
      [rows] = await conn.query("SELECT * FROM transport_vehicle_types");
    }
    useTypes(rows.map(typeOfRow));
    typesAt = Date.now();
  } catch (error) {
    if (error.code !== "ER_NO_SUCH_TABLE") throw error;
  }
  return SIZES;
}
useTypes(DEFAULT_TYPES.map((t) => ({ ...t, max_kg: DEFAULT_MAX_KG[t.key], price_pct: 100, rates: ratesOfRow({}), capacity: capacityOf({}, t.key), active: true, hint: "" })));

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
  return Object.fromEntries(WEIGHT_KEYS().map((key) => {
    const list = saved && !Array.isArray(saved) ? cleanBounds(saved[key]) : [];
    return [key, list.length ? list : [...DEFAULT_WEIGHT_BOUNDS[key]]];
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
  if (EXACT_SIZES.includes(kind)) {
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
    // By the tonne: 1,000 kg each, whatever was saved.
    const each = it.price_unit === "tonne" ? 1000 : known ? unitKg(it.weight_min, it.weight_max) : DEFAULT_UNIT_KG[classOfKey(key, ctx.labels)] || 100;
    kg += Number(it.quantity || 0) * each;
  }
  return Math.round(kg);
}
// Each size's weight range for buyers and transporters: "Up to 10 kg", "10 kg - 1 t", ...
function sizeRanges(maxKg) {
  return Object.fromEntries(SIZE_KEYS.map((k, i) => {
    const prev = i ? maxKg[SIZE_KEYS[i - 1]] : 0;
    return [k, prev ? `${kgText(prev)} – ${kgText(maxKg[k])}` : `Up to ${kgText(maxKg[k])}`];
  }));
}
// The sizes with what each carries by weight, for the pages.
async function sizesWithRanges(conn = pool) {
  const ranges = sizeRanges((await getSettings(conn)).max_kg);
  return SIZES.map((x) => ({ key: x.key, label: x.label, art: x.art, range: ranges[x.key] }));
}

// Frontier's changes to the types' limits and prices: { key: { price_pct, max_kg, capacity } }.
async function saveTypeLimits(changes, conn = pool) {
  for (const [key, c] of Object.entries(changes)) {
    const sets = [];
    const vals = [];
    if (c.price_pct !== undefined) { sets.push("price_pct = ?"); vals.push(c.price_pct); }
    if (c.max_kg !== undefined) { sets.push("max_kg = ?"); vals.push(c.max_kg); }
    if (c.capacity !== undefined) { sets.push("capacity = ?"); vals.push(JSON.stringify(c.capacity)); }
    if (c.rates) RATE_KEYS.forEach((k) => { if (c.rates[k] !== undefined) { sets.push(`${k} = ?`); vals.push(c.rates[k]); } });
    if (sets.length) await conn.query(`UPDATE transport_vehicle_types SET ${sets.join(", ")} WHERE type_key = ?`, [...vals, key]);
  }
  await loadTypes(conn, { force: true });
}

async function getSettings(conn = pool) {
  await loadTypes(conn);
  const all = [...ALL_TYPES.values()];
  const [rows] = await conn.query("SELECT name, value FROM transport_settings");
  const out = { ...DEFAULT_SETTINGS };
  rows.forEach((r) => { if (r.name in out) out[r.name] = r.value ?? ""; });
  const num = (v, d) => (Number.isFinite(Number(v)) && String(v) !== "" ? Number(v) : d);
  return {
    enabled: out.enabled === "1",
    pricing_mode: out.pricing_mode === "rates" ? "rates" : "bands",
    accept_window_minutes: Math.max(5, num(out.accept_window_minutes, 60)),
    gps_stale_minutes: Math.max(2, num(out.gps_stale_minutes, 15)),
    commission_pct: Math.min(100, Math.max(0, num(out.commission_pct, 0))),
    auto_complete_hours: Math.min(168, Math.max(0, Math.round(num(out.auto_complete_hours, 24)))),
    // Per vehicle type (hidden ones too, for vehicles and orders that have them).
    size_pct: Object.fromEntries(all.map((t) => [t.key, t.price_pct])),
    rates: Object.fromEntries(all.map((t) => [t.key, t.rates || ratesOfRow({})])),
    capacity: Object.fromEntries(all.map((t) => [t.key, t.capacity])),
    weight_bounds: readBounds(out.weight_bounds),
    weight_ranges: rangesByKind(readBounds(out.weight_bounds)),
    max_kg: Object.fromEntries(all.map((t) => [t.key, t.max_kg])),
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

// ------------------------------------------------------- rates per type
// A type has rates when anything at all would be charged.
const hasRates = (r) => Boolean(r) && RATE_KEYS.some((k) => Number(r[k]) > 0);
// Minutes for a journey: the route's time, else about 50 km/h.
const journeyMinutes = (km, minutes) => (Number.isFinite(Number(minutes)) && Number(minutes) > 0 ? Math.round(Number(minutes)) : Math.max(1, Math.round((Number(km) / 50) * 60)));

// The fee with a vehicle type's rates, with each part shown.
function priceByRates({ km, minutes, kg }, rates, commissionPct = 0, label = "Vehicle rates") {
  if (!hasRates(rates)) return null;
  const mins = journeyMinutes(km, minutes);
  const parts = {
    base: round2(rates.base_fee),
    distance: round2(rates.per_km * km),
    time: round2(rates.per_min * mins),
    weight: round2(rates.per_kg * (Number(kg) || 0)),
  };
  const sum = round2(parts.base + parts.distance + parts.time + parts.weight);
  const fee = round2(Math.max(sum, Number(rates.min_fee) || 0));
  const commission = round2((fee * commissionPct) / 100);
  return {
    mode: "rates",
    // Stored on the booking in the band's place.
    band: { id: null, min_km: 0, max_km: null, base_fee: round2(rates.base_fee), per_km: round2(rates.per_km), label },
    rates: { ...rates },
    minutes: mins,
    kg: Math.round(Number(kg) || 0),
    parts,
    minimum_applied: fee > sum,
    fee,
    commission,
    earning: round2(fee - commission),
  };
}

// The price of one journey in a vehicle type, the way Frontier prices now.
// journey: { km, minutes, kg }. Returns null when it can't be priced.
function quote(settings, bands, journey, typeKey) {
  if (settings.pricing_mode === "rates") {
    if (!typeKey) return null;
    const t = ALL_TYPES.get(typeKey);
    return priceByRates(journey, settings.rates[typeKey], settings.commission_pct, `${t ? t.label : "Vehicle"} rates`);
  }
  const pct = typeKey ? settings.size_pct[typeKey] || 100 : 100;
  const p = priceFor(journey.km, bands, settings.commission_pct, pct);
  return p ? { ...p, mode: "bands", size_pct: pct } : null;
}
// Types that can be priced now (rates mode: those with rates).
const pricedTypes = (settings) => (settings.pricing_mode === "rates" ? SIZE_KEYS.filter((k) => hasRates(settings.rates[k])) : [...SIZE_KEYS]);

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
const cargoKeyOf = (o) => {
  if (BULK_UNITS.includes(o.price_unit) && o.animal_kind && o.animal_kind !== "livestock") return "bulk";
  if (["feed", "manure", "equipment"].includes(o.animal_kind)) return o.animal_kind;
  return o.animal_id ? `a${o.animal_id}` : null;
};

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
const classOfKey = (key, labels) => (["feed", "manure", "equipment", "bulk"].includes(key) ? key : classOfName(((labels || []).find((l) => l.key === key) || {}).label));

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
    if (!Number(qty) || key === "bulk") continue; // bulk: by weight only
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
  return [
    ...animals.map((a) => ({ key: `a${a.id}`, label: a.name, unit: a.name === "Poultry" ? "birds" : "head" })),
    { key: "feed", label: "Feed", unit: "bags" },
    { key: "manure", label: "Manure & compost", unit: "bags" },
    { key: "equipment", label: "Equipment", unit: "items" },
    { key: "bulk", label: "Bulk goods", unit: "tonnes or loads" },
  ];
}

function loadText(load, labels) {
  return Object.entries(load).map(([k, q]) => {
    const l = labels.find((x) => x.key === k);
    const plural = (one, many) => (q === 1 ? one : many);
    if (k === "feed") return `${q} ${plural("bag", "bags")} of feed`;
    if (k === "manure") return `${q} ${plural("bag", "bags")} of manure or compost`;
    if (k === "equipment") return `${q} ${plural("item", "items")} of equipment`;
    if (k === "bulk") return `${q} ${plural("tonne or load", "tonnes or loads")} of bulk goods`;
    return `${q} ${l ? `${l.unit === "birds" ? plural("bird", "birds") : "head"} of ${l.label.toLowerCase()}` : k}`;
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
  RATE_KEYS, hasRates, priceByRates, quote, pricedTypes, journeyMinutes,
  STATUS_LABELS, TRANSITIONS, GROUPS, VEHICLE_BUSY, BEFORE_COLLECTION,
  logEvent, transition, withBooking, conflict,
  cargoKeyOf, loadOf, vehicleFits, cargoLabels, loadText, bookingOrders,
  LOAD_CLASSES, DEFAULT_CAPACITY, WEIGHT_KEYS, BULK_UNITS, WEIGHT_LIST_NAMES, fitContext, loadShare, sizeFits, smallestSize, sizeRank, vehicleSuits, classOfName,
  ARTS, ALL_TYPES, loadTypes, saveTypeLimits, capacityOf,
  DEFAULT_MAX_KG, DEFAULT_WEIGHT_BOUNDS, rangesFrom, parseRange, rangeLabel, loadKg, kgText, sizeRanges, sizesWithRanges, cleanBounds,
  bookingRef, point, placeText, pickupPlace, destPlace,
  SIZES, SIZE_KEYS, sizeLabel,
};
