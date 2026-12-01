// Transport providers on the maps.
//
//   near(point)  for the checkout map: the providers available now whose
//                coverage reaches the delivery point, as vehicle icons. Only an
//                approximate spot (about 1-2 km from their base, the same
//                each time) and the vehicle sizes they have free: no names,
//                phone numbers or exact addresses.
//   all()        for the admin map: every provider with a base, exactly, with
//                their status, vehicles, and where they are when on a delivery.
//
// Idle providers don't share their location: the map shows their base
// (operating location). On a delivery, the last position from their phone.
const crypto = require("crypto");
const pool = require("../../db");
const core = require("./core");

const MOVING = ["provider_accepted", "vehicle_selected", "awaiting_collection", "collection_submitted", "collection_confirmed", "in_transit", "arrived"];
const NEAR_LIMIT_KM = 150;

// Straight-line km (the road is never shorter, so this never hides anyone
// who could reach the point).
function km(a, b) {
  const r = (d) => (d * Math.PI) / 180;
  const dLat = r(b.lat - a.lat);
  const dLng = r(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

// About 1-2 km away from the base, in a direction fixed for each provider
// (from a keyed hash, so it can't be worked back to the base).
const SALT = process.env.SESSION_SECRET || "frontier-fleet-map";
function blur(id, point) {
  const h = crypto.createHmac("sha256", SALT).update(`fleet:${id}`).digest();
  const angle = (h.readUInt16BE(0) / 65535) * 2 * Math.PI;
  const dist = 1 + (h.readUInt16BE(2) / 65535); // 1-2 km
  const lat = point.lat + (dist / 111) * Math.cos(angle);
  const lng = point.lng + (dist / (111 * Math.cos((point.lat * Math.PI) / 180))) * Math.sin(angle);
  return { lat: Number(lat.toFixed(3)), lng: Number(lng.toFixed(3)) };
}

async function vehiclesOf(ids) {
  if (!ids.length) return new Map();
  const [rows] = await pool.query(
    `SELECT v.id, v.provider_id, v.registration, v.vehicle_type, v.size_class, v.status,
            EXISTS (SELECT 1 FROM transport_bookings b WHERE b.vehicle_id = v.id AND b.status IN (?)) AS busy
     FROM transport_vehicles v WHERE v.provider_id IN (?) AND v.removed_at IS NULL ORDER BY v.id`,
    [core.VEHICLE_BUSY, ids],
  );
  const out = new Map();
  rows.forEach((v) => {
    if (!out.has(v.provider_id)) out.set(v.provider_id, []);
    out.get(v.provider_id).push({ ...v, busy: Boolean(v.busy) });
  });
  return out;
}

const SIZE_ORDER = core.SIZE_KEYS;
const sortSizes = (list) => [...new Set(list.filter(Boolean))].sort((a, b) => SIZE_ORDER.indexOf(a) - SIZE_ORDER.indexOf(b));

async function near(point) {
  const at = core.point(point && point.lat, point && point.lng);
  if (!at) return [];
  const [providers] = await pool.query(
    `SELECT id, base_lat, base_lng, coverage_km FROM transport_providers
     WHERE status = 'approved' AND is_active = 1 AND is_available = 1 AND coverage_active = 1
       AND coverage_km > 0 AND base_lat IS NOT NULL AND base_lng IS NOT NULL`,
  );
  const inReach = providers
    .map((p) => ({ ...p, base: { lat: Number(p.base_lat), lng: Number(p.base_lng) } }))
    .map((p) => ({ ...p, km: km(p.base, at) }))
    .filter((p) => p.km <= Math.min(Number(p.coverage_km), NEAR_LIMIT_KM));
  const vehicles = await vehiclesOf(inReach.map((p) => p.id));
  return inReach
    .map((p) => {
      const free = (vehicles.get(p.id) || []).filter((v) => v.status === "active" && !v.busy);
      return { ...blur(p.id, p.base), sizes: sortSizes(free.map((v) => v.size_class)), km: Math.round(p.km) };
    })
    .filter((p) => p.sizes.length)
    .sort((a, b) => a.km - b.km)
    .slice(0, 60)
    .map(({ lat, lng, sizes }) => ({ lat, lng, sizes, size_labels: sizes.map((k) => core.sizeLabel(k) || k) }));
}

async function all() {
  const [providers] = await pool.query(
    `SELECT id, kind, name, phone, district, province, base_label, base_lat, base_lng, status, is_active, is_available, coverage_km, coverage_active
     FROM transport_providers WHERE base_lat IS NOT NULL AND base_lng IS NOT NULL ORDER BY name`,
  );
  const ids = providers.map((p) => p.id);
  const vehicles = await vehiclesOf(ids);
  // On a delivery now: the booking and the last position from the phone.
  const [moving] = ids.length
    ? await pool.query(
      `SELECT id, provider_id, status, last_lat, last_lng, last_location_at FROM transport_bookings
       WHERE provider_id IN (?) AND status IN (?) ORDER BY id DESC`,
      [ids, MOVING],
    )
    : [[]];
  return providers.map((p) => {
    const list = vehicles.get(p.id) || [];
    const job = moving.find((b) => b.provider_id === p.id);
    const available = p.status === "approved" && Boolean(p.is_active) && Boolean(p.is_available) && Boolean(p.coverage_active) && Number(p.coverage_km) > 0;
    const free = list.filter((v) => v.status === "active" && !v.busy);
    return {
      id: p.id,
      kind: p.kind,
      name: p.name,
      phone: p.phone,
      place: [p.district, p.province].filter(Boolean).join(", "),
      base_label: p.base_label,
      lat: Number(p.base_lat),
      lng: Number(p.base_lng),
      status: p.status,
      is_active: Boolean(p.is_active),
      is_available: Boolean(p.is_available),
      coverage_km: p.coverage_active && Number(p.coverage_km) > 0 ? Number(p.coverage_km) : null,
      // available: can be offered deliveries now (free vehicle); busy: all on deliveries.
      state: !available ? "off" : free.length ? "available" : list.some((v) => v.status === "active") ? "busy" : "off",
      sizes_free: sortSizes(free.map((v) => v.size_class)),
      vehicles: list.map((v) => ({ type: v.vehicle_type, registration: v.registration, size: v.size_class, size_label: core.sizeLabel(v.size_class), active: v.status === "active", busy: v.busy })),
      on_delivery: job
        ? {
          reference: `TR-${1000 + Number(job.id)}`,
          booking_id: job.id,
          status: job.status,
          last: job.last_lat !== null ? { lat: Number(job.last_lat), lng: Number(job.last_lng), at: job.last_location_at } : null,
        }
        : null,
    };
  });
}

module.exports = { near, all, blur };
