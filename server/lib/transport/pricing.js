// Transport at checkout: where the goods are picked up, how far they travel
// by road, and what that costs: Frontier's distance bands, or each vehicle
// type's own rates (per km, per minute, per kg), as set in Admin > Transport pricing.
//
// A cart is split by pickup point: one journey (and later one booking) per
// seller, from that seller's pickup point to the buyer's destination. Frontier's
// own stock is picked up from Frontier's pickup point (Admin > Transport
// pricing). Journeys are never combined: each one is priced and carried on
// its own.
//
// Nothing the browser sends is trusted: the server works out every distance
// and fee itself, both for the quote and again when the order is placed.
const pool = require("../../db");
const routing = require("../../services/routing");
const core = require("./core");
const matching = require("./matching");
const { PROVINCES, text, isPhone } = require("../validate");
const zambia = require("../../../public/js/zambia-districts");
const where = (pk) => core.placeText(pk.address, pk.district, pk.province) || "the pickup point";

// Roughly Zambia, with a margin: a pin far outside is a mistake.
const ZAMBIA = { minLat: -18.3, maxLat: -8.0, minLng: 21.8, maxLng: 33.9 };
function inZambia(p) {
  return p && p.lat >= ZAMBIA.minLat && p.lat <= ZAMBIA.maxLat && p.lng >= ZAMBIA.minLng && p.lng <= ZAMBIA.maxLng;
}

// The buyer's delivery details from the checkout form.
function cleanDestination(body = {}) {
  const province = text(body.dest_province, 50);
  const district = text(body.dest_district, 80);
  const address = text(body.dest_address, 255);
  const notes = text(body.dest_notes, 255);
  const contactName = text(body.contact_name, 120);
  const contactPhone = text(body.contact_phone, 30);
  const point = core.point(body.dest_lat, body.dest_lng);
  const errors = {};
  if (!province || !PROVINCES.includes(province)) errors.dest_province = "Please choose the province.";
  if (!district || district.length < 2) errors.dest_district = district === undefined ? "District must be 80 characters or fewer." : "Please choose the district.";
  else if (province && PROVINCES.includes(province) && !zambia.match(province, district)) errors.dest_district = `Please choose one of ${province} Province's districts.`;
  if (!address || address.length < 3) errors.dest_address = address === undefined ? "Address must be 255 characters or fewer." : "Please enter the delivery address or directions.";
  if (notes === undefined) errors.dest_notes = "Notes must be 255 characters or fewer.";
  if (!point) errors.dest_point = "Please mark the delivery point on the map.";
  else if (!inZambia(point)) errors.dest_point = "The delivery point must be in Zambia.";
  if (!contactName || contactName.length < 2) errors.contact_name = "Please enter the name of the person receiving the delivery.";
  if (!contactPhone || !isPhone(contactPhone)) errors.contact_phone = "Please enter a valid phone number, e.g. 0977 123 456.";
  return {
    errors,
    dest: { province, district: (province && zambia.match(province, district)) || district, address, notes: notes || null, lat: point && point.lat, lng: point && point.lng, contact_name: contactName, contact_phone: contactPhone },
  };
}

// A point saved with latitude and longitude the wrong way round lands
// outside Zambia: put back the right way when that brings it into Zambia.
function fixSwapped(p) {
  if (!p || inZambia(p)) return p;
  const swapped = { lat: p.lng, lng: p.lat };
  return inZambia(swapped) ? swapped : p;
}

// One journey per pickup point: the seller and their store branch (0: main).
const journeyKey = (g) => `${Number(g.seller_id || 0)}:${g.seller_id ? Number(g.pickup_id || 0) : 0}`;

// Where a seller's goods are picked up: one of their store branches when
// pickupId is given (and still theirs), else their main pickup point.
// null when it hasn't been set.
async function pickupFor(sellerId, settings, conn = pool, pickupId = null) {
  if (sellerId && pickupId) {
    const [[b]] = await conn.query(
      `SELECT sp.name AS branch, sp.address, sp.district, sp.province, sp.lat, sp.lng, s.name, s.business_name, s.phone
       FROM seller_pickups sp JOIN sellers s ON s.id = sp.seller_id WHERE sp.id = ? AND sp.seller_id = ?`,
      [pickupId, sellerId],
    );
    const p = b && fixSwapped(core.point(b.lat, b.lng));
    if (p) {
      return {
        label: `${b.business_name ? `${b.business_name} (${b.name})` : b.name} - ${b.branch || b.district || b.province || "branch"}`,
        address: b.address || null,
        district: b.district || null,
        province: b.province || null,
        phone: b.phone || null,
        ...p,
      };
    }
  }
  if (!sellerId) {
    const fp = settings.frontier_pickup;
    const p = fixSwapped(core.point(fp.lat, fp.lng));
    if (!p) return null;
    return { label: fp.label, address: fp.address || null, district: fp.district || null, province: fp.province || null, phone: fp.phone || null, ...p };
  }
  const [[s]] = await conn.query(
    "SELECT id, name, business_name, phone, province, address, pickup_district, pickup_address, pickup_lat, pickup_lng FROM sellers WHERE id = ?",
    [sellerId],
  );
  if (!s) return null;
  const p = fixSwapped(core.point(s.pickup_lat, s.pickup_lng));
  if (!p) return null;
  return {
    label: s.business_name ? `${s.business_name} (${s.name})` : s.name,
    address: s.pickup_address || s.address || null,
    district: s.pickup_district || null,
    province: s.province || null,
    phone: s.phone || null,
    ...p,
  };
}

const sellerLabelOf = (item) => item.seller_label || "Frontier Farms";

// Why transport can't be offered at all right now (shown to the buyer), or null.
async function unavailableReason() {
  const settings = await core.getSettings();
  if (!settings.enabled) return { reason: "Transport isn't available at the moment. Please choose self-collection.", settings };
  if (!routing.enabled()) return { reason: "Transport isn't available at the moment. Please choose self-collection.", admin: routing.problem(), settings };
  if (settings.pricing_mode === "rates") {
    if (!core.pricedTypes(settings).length) return { reason: "Transport isn't available at the moment. Please choose self-collection.", admin: "No vehicle type has rates.", settings };
    return { reason: null, settings, bands: [] };
  }
  const bands = await core.activeBands();
  if (!bands.length) return { reason: "Transport isn't available at the moment. Please choose self-collection.", admin: "No active transport price bands.", settings };
  return { reason: null, settings, bands };
}

// Prices transport for priced cart items (from checkout.quote: available
// items with seller_id, animal_id, animal_kind, quantity) to `dest`.
// Returns { available, reason, groups, transport_total }; each group is one
// journey: { seller_id, seller_label, pickup, distance_km, fee, ... , problem }.
// checkProviders: also checks that at least one provider could take it now.
// size: the vehicle size the buyer chose (small ... extra_large); when it isn't
// given or can't be had, the smallest size that every journey can have is used.
async function plan(items, dest, { checkProviders = true, size = null } = {}) {
  const base = await unavailableReason();
  if (base.reason) return { available: false, reason: base.reason, admin_reason: base.admin || null, groups: [], transport_total: 0 };
  const { settings, bands } = base;
  const fit = await core.fitContext();
  const destPoint = { lat: Number(dest.lat), lng: Number(dest.lng) };
  // One journey per pickup point (a seller's main one or a store branch).
  const bySeller = new Map();
  for (const it of items) {
    const key = journeyKey(it);
    if (!bySeller.has(key)) bySeller.set(key, { seller_id: it.seller_id ? Number(it.seller_id) : null, pickup_id: it.seller_id && it.pickup_id ? Number(it.pickup_id) : null, seller_label: sellerLabelOf(it), items: [] });
    bySeller.get(key).items.push(it);
  }
  const groups = [];
  for (const g of bySeller.values()) {
    const out = { ...g, pickup: null, distance_km: null, duration_min: null, geometry: null, routing_provider: null, band: null, fee: null, commission: null, earning: null, load: core.loadOf(g.items), cargo_summary: "", providers: null, problem: null };
    groups.push(out);
    out.pickup = await pickupFor(g.seller_id, settings, pool, g.pickup_id);
    if (!out.pickup) {
      out.problem = g.seller_id
        ? `${g.seller_label} hasn't set a pickup point for transport yet.`
        : "Frontier's pickup point for transport hasn't been set yet.";
      continue;
    }
    if (!Object.keys(out.load).length) {
      out.problem = "These items can't be carried by our transport providers.";
      continue;
    }
    // The smallest vehicle that carries this load (Admin > Transport pricing).
    out.kg = core.loadKg(g.items, fit);
    out.min_size = core.smallestSize(out.load, fit, out.kg);
    if (!out.min_size) {
      out.problem = `The order from ${g.seller_label} is more than one vehicle carries. Please order a smaller quantity at a time, or contact us.`;
      continue;
    }
    let r;
    try {
      r = await routing.route(out.pickup, destPoint);
    } catch (error) {
      out.problem = error.noRoute
        ? `There's no road route from ${where(out.pickup)} to the delivery point.`
        : "We couldn't work out the road distance just now. Please try again in a moment.";
      out.routing_error = error.message;
      // Logged so the team can see why (quota, timeout, a pickup point off the road...).
      console.error(`Transport quote: road distance failed for ${g.seller_label} (pickup ${out.pickup.lat},${out.pickup.lng} → ${destPoint.lat},${destPoint.lng}): ${error.message}`);
      continue;
    }
    out.distance_km = r.km;
    out.duration_min = r.minutes;
    out.geometry = r.geometry;
    out.routing_provider = r.provider;
    // The buyer's map shows the fastest way right now (live traffic); the
    // price stays on the road distance above.
    try {
      out.fast = await routing.fastest(out.pickup, destPoint);
    } catch {
      out.fast = null;
    }
    out.commission_pct = settings.commission_pct;
    // Distance bands: the journey must fall in one. (Rates are applied once
    // the vehicle type is known, below.)
    if (settings.pricing_mode !== "rates") {
      const price = core.priceFor(r.km, bands, settings.commission_pct);
      if (!price) {
        out.problem = `Transport isn't priced for a ${r.km} km journey. Please choose self-collection or contact us.`;
        continue;
      }
      out.band = price.band;
      out.fee = price.fee;
      out.commission = price.commission;
      out.earning = price.earning;
    }
  }
  const labels = await core.cargoLabels();
  groups.forEach((g) => { g.cargo_summary = `${core.loadText(g.load, labels)}${g.kg ? ` (about ${core.kgText(g.kg)})` : ""}`; });
  if (checkProviders) {
    for (const g of groups.filter((x) => !x.problem)) {
      const found = await matching.assess(pool, { pickup: g.pickup, dest: destPoint, load: g.load, kg: g.kg });
      const eligible = found.filter((x) => x.eligible);
      g.providers = eligible.length;
      // Vehicle sizes a provider covering this journey has free, able to carry the load.
      g.sizes = [...new Set(eligible.flatMap((x) => x.sizes || []))];
      if (found.some((x) => x.reasons.some((rr) => rr.startsWith("Road distance unavailable")))) {
        g.problem = "We couldn't check which transport providers are free just now. Please try again in a moment.";
      } else if (!g.providers || !g.sizes.length) {
        g.problem = `No transport provider covers the journey from ${where(g.pickup)} to your delivery point with a vehicle big enough (${core.sizeLabel(g.min_size)}${g.min_size === core.SIZE_KEYS[core.SIZE_KEYS.length - 1] ? "" : " or bigger"}) right now. Please choose self-collection or contact us.`;
      }
    }
  }
  // Sizes the whole order can have (one size for every journey), and the size used.
  const priced = groups.filter((g) => !g.problem);
  // Only sizes that carry every journey's load (and, when checked, that a
  // provider covering each journey has free), and that have a price.
  const priceable = core.pricedTypes(settings);
  const possible = (checkProviders
    ? core.SIZE_KEYS.filter((k) => priced.length && priced.every((g) => (g.sizes || []).includes(k)))
    : core.SIZE_KEYS.filter((k) => priced.every((g) => core.sizeFits(k, g.load, fit, g.kg)))).filter((k) => priceable.includes(k));
  if (checkProviders && priced.length === groups.length && groups.length && !possible.length) {
    groups[0].problem = "There isn't one vehicle size that can collect from every seller in your cart right now. Please order from one seller at a time, or choose self-collection.";
  }
  const chosen = possible.includes(size) ? size : possible[0] || null;
  const journey = (g) => ({ km: g.distance_km, minutes: g.duration_min, kg: g.kg });
  for (const g of groups.filter((x) => !x.problem && x.distance_km !== null)) {
    const p = core.quote(settings, bands, journey(g), chosen);
    if (!p) {
      g.problem = "There isn't a vehicle type priced for this order right now. Please choose self-collection or contact us.";
      continue;
    }
    Object.assign(g, { band: p.band, fee: p.fee, commission: p.commission, earning: p.earning, size_pct: p.size_pct || null, pricing: p });
  }
  const ok = groups.length > 0 && groups.every((g) => !g.problem);
  const totalFor = (k) => core.round2(priced.reduce((s, g) => s + ((core.quote(settings, bands, journey(g), k) || {}).fee || 0), 0));
  return {
    available: ok,
    reason: ok ? null : (groups.find((g) => g.problem) || {}).problem || "Transport isn't available for this cart.",
    groups,
    vehicle_size: ok ? chosen : null,
    // Every type, with why one can't be chosen: too small for the load, or
    // no transporter covering the journey has one free.
    // Rates: only the types that have rates are offered.
    size_options: core.SIZES.filter((x) => priceable.includes(x.key)).map((x) => {
      const can = ok && possible.includes(x.key);
      const fits = priced.length > 0 && priced.every((g) => core.sizeFits(x.key, g.load, fit, g.kg));
      return {
        key: x.key,
        label: x.label,
        art: x.art,
        range: core.sizeRanges(settings.max_kg)[x.key],
        available: can,
        fee_total: can ? totalFor(x.key) : null,
        why_not: can ? null : !fits ? "Too small for this order" : "No vehicle free nearby",
      };
    }),
    transport_total: ok ? core.round2(groups.reduce((s, g) => s + g.fee, 0)) : 0,
  };
}

// The route for the buyer's map, without its first kilometre: the line
// starts in the pickup's area, not at the seller's gate. [[lat, lng], ...] or null.
const PICKUP_PRIVACY_KM = 1;
function kmBetween(a, b) {
  const r = (d) => (d * Math.PI) / 180;
  const h = Math.sin(r(b[0] - a[0]) / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(r(b[1] - a[1]) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}
function buyerRoute(g) {
  const line = ((g.fast && g.fast.geometry && g.fast.geometry.length > 1 ? g.fast.geometry : g.geometry) || []).map(([a, b]) => [Number(a), Number(b)]).filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b));
  if (line.length < 2 || !g.pickup) return null;
  const start = [Number(g.pickup.lat), Number(g.pickup.lng)];
  const end = line[line.length - 1];
  const total = kmBetween(start, end);
  if (total <= PICKUP_PRIVACY_KM * 1.5) return null;
  let out;
  if (line.length === 2) {
    // A straight (estimated) line: start it a kilometre along.
    const f = PICKUP_PRIVACY_KM / total;
    out = [[start[0] + (end[0] - start[0]) * f, start[1] + (end[1] - start[1]) * f], end];
  } else {
    const i = line.findIndex((pt) => kmBetween(start, pt) >= PICKUP_PRIVACY_KM);
    out = i < 0 ? null : line.slice(i);
  }
  return out && out.length >= 2 ? out.map(([a, b]) => [Math.round(a * 1e5) / 1e5, Math.round(b * 1e5) / 1e5]) : null;
}

// What the buyer's browser is shown: no pickup addresses or coordinates
// (the route on the map starts in the pickup's area, not at the gate).
function publicPlan(p) {
  return {
    available: p.available,
    reason: p.reason,
    transport_total: p.transport_total,
    vehicle_size: p.vehicle_size || null,
    size_options: p.size_options || [],
    journeys: p.groups.map((g) => ({
      seller: g.seller_label,
      from: g.pickup ? where(g.pickup) : null,
      items: g.items.map((i) => i.title),
      distance_km: g.distance_km,
      duration_min: g.fast && g.fast.minutes ? g.fast.minutes : g.duration_min,
      traffic: Boolean(g.fast && g.fast.traffic),
      band: g.band ? g.band.label : null,
      // Rates: how the fee was made up (base, distance, time, weight).
      price_parts: g.pricing && g.pricing.mode === "rates" ? { ...g.pricing.parts, minutes: g.pricing.minutes, kg: g.pricing.kg, minimum: g.pricing.minimum_applied ? g.pricing.rates.min_fee : null } : null,
      fee: g.fee,
      problem: g.problem,
      route: g.problem ? null : buyerRoute(g),
      // How many transport providers covering this journey are free now.
      providers: g.problem ? null : g.providers,
      estimated: g.routing_provider === "estimate",
    })),
  };
}

module.exports = { cleanDestination, pickupFor, journeyKey, plan, publicPlan, unavailableReason, inZambia };
