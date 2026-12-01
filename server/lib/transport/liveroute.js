// The way from where the transport provider is now to where they're going
// next (the pickup, then the delivery point): the fastest route with live
// traffic, worked out again as they go.
//
// Recalculated when (and only when) it's worth it, to keep the cost down:
//   - they left the route (more than OFF_ROUTE_M from it): straight away
//     (at most every 30 seconds);
//   - they moved more than MOVED_M since the last one: after MIN_GAP_MS;
//   - traffic may have changed: after MAX_AGE_MS while they're moving;
//   - where they're going changed (collected: now the delivery point).
// In between, the line is cut to start where they are, and the distance and
// time left are scaled to what remains.
const pool = require("../../db");
const routing = require("../../services/routing");

const APPROACH = ["provider_accepted", "vehicle_selected", "awaiting_collection", "collection_submitted"];
const DELIVERING = ["collection_confirmed", "in_transit", "arrived"];
const OFF_ROUTE_M = 300;
const MOVED_M = 500;
const MIN_GAP_MS = 2 * 60 * 1000;
const OFF_ROUTE_GAP_MS = 30 * 1000;
const MAX_AGE_MS = 5 * 60 * 1000;
const LIVE_FOR_MS = 30 * 60 * 1000;
// Buyers don't see the seller's exact pickup point: the way there stops short of it.
const PICKUP_PRIVACY_M = 1000;
// The route given up when it was recalculated is shown (red) for a while,
// when the new one really takes other roads.
const SHOW_OLD_MS = 10 * 60 * 1000;
const DIFFERENT_M = 150; // a point this far from the new route is "other roads"

const cache = new Map(); // bookingId -> { target, from, at, value }

const num = (v) => (v === null || v === undefined ? null : Number(v));
const pointOf = (lat, lng) => (num(lat) === null || num(lng) === null ? null : { lat: Number(lat), lng: Number(lng) });
function metres(a, b) {
  const r = (d) => (d * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 6371000 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}
// Distance from a point to a line of [lat, lng] points, and the index of the
// segment it's closest to (flat projection: fine over a few kilometres).
function nearestOnLine(p, line) {
  const kx = 111320 * Math.cos((p.lat * Math.PI) / 180);
  const ky = 110540;
  let best = { m: Infinity, i: 0 };
  for (let i = 0; i + 1 < line.length; i++) {
    const ax = (line[i][1] - p.lng) * kx;
    const ay = (line[i][0] - p.lat) * ky;
    const bx = (line[i + 1][1] - p.lng) * kx;
    const by = (line[i + 1][0] - p.lat) * ky;
    const dx = bx - ax;
    const dy = by - ay;
    const len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
    const m = Math.hypot(ax + t * dx, ay + t * dy);
    if (m < best.m) best = { m, i };
  }
  return best;
}
const lineMetres = (line) => line.reduce((sum, pt, i) => (i ? sum + metres({ lat: line[i - 1][0], lng: line[i - 1][1] }, { lat: pt[0], lng: pt[1] }) : 0), 0);

function targetOf(b) {
  if (APPROACH.includes(b.status)) return "pickup";
  if (DELIVERING.includes(b.status)) return "destination";
  return null;
}

// Where the line starts: the phone's last position (if recent), else the
// provider's base (on the way to collect) or the pickup (delivering).
async function startOf(b, target) {
  const last = pointOf(b.last_lat, b.last_lng);
  if (last && b.last_location_at && Date.now() - new Date(b.last_location_at).getTime() < LIVE_FOR_MS) return { from: last, live: true };
  if (target === "pickup" && b.provider_id) {
    const [[p]] = await pool.query("SELECT base_lat, base_lng FROM transport_providers WHERE id = ?", [b.provider_id]);
    const base = p && pointOf(p.base_lat, p.base_lng);
    return base ? { from: base, live: false } : null;
  }
  const pickup = pointOf(b.pickup_lat, b.pickup_lng);
  return pickup ? { from: pickup, live: false } : null;
}

// The part of a route still ahead from a point (from the closest spot on it).
function remainingFrom(line, p) {
  if (!line || line.length < 2) return [];
  const near = nearestOnLine(p, line);
  return near.m <= OFF_ROUTE_M * 3 ? [[p.lat, p.lng], ...line.slice(near.i + 1)] : line;
}

// Brings the live route up to date if needed. -> the cached entry or null.
async function refresh(b) {
  const target = targetOf(b);
  if (!target) { cache.delete(b.id); return null; }
  const to = target === "pickup" ? pointOf(b.pickup_lat, b.pickup_lng) : pointOf(b.dest_lat, b.dest_lng);
  const start = to && (await startOf(b, target));
  if (!start) return cache.get(b.id) || null;
  const hit = cache.get(b.id);
  const now = Date.now();
  let reason = null;
  if (!hit || hit.target !== target) reason = "new";
  else {
    const age = now - hit.at;
    const off = start.live && hit.value.geometry.length > 1 ? nearestOnLine(start.from, hit.value.geometry).m : 0;
    if (off > OFF_ROUTE_M && age > OFF_ROUTE_GAP_MS) reason = "off_route";
    else if (metres(hit.from, start.from) > MOVED_M && age > MIN_GAP_MS) reason = "moved";
    else if (start.live && age > MAX_AGE_MS) reason = "traffic";
  }
  if (reason) {
    try {
      const value = await routing.fastest(start.from, to);
      // What was given up: the old route from where they are now, if it
      // really differs from the new one (same target only).
      let replaced = hit && hit.target === target ? hit.replaced : null;
      if (hit && hit.target === target && reason !== "new") {
        const old = remainingFrom(hit.value.geometry, start.from);
        const apart = old.filter((pt) => nearestOnLine({ lat: pt[0], lng: pt[1] }, value.geometry).m > DIFFERENT_M).length;
        if (old.length > 1 && apart / old.length > 0.2) {
          const left = Math.min(1, lineMetres(old) / (lineMetres(hit.value.geometry) || 1));
          replaced = { geometry: old, minutes: Math.max(1, Math.round(hit.value.minutes * left)), new_minutes: value.minutes, reason, at: now };
        }
      }
      cache.set(b.id, { target, from: start.from, live: start.live, at: now, reason, value, replaced });
    } catch {
      // Keep the last one if there is one.
    }
  }
  const entry = cache.get(b.id);
  return entry ? { ...entry, now: start.from, live: start.live } : null;
}

// What a page is shown: the line from where they are now to where they're
// going, with the distance and time left and the arrival time.
// role "customer" going to the pickup: the line stops a kilometre short of it.
async function view(b, role) {
  const e = await refresh(b);
  if (!e || !e.value.geometry || e.value.geometry.length < 2) return null;
  let line = e.value.geometry;
  // Cut to start where they are now (the part behind them is done).
  if (e.live) {
    const near = nearestOnLine(e.now, line);
    if (near.m <= OFF_ROUTE_M) line = [[e.now.lat, e.now.lng], ...line.slice(near.i + 1)];
  }
  const full = lineMetres(e.value.geometry) || 1;
  const left = Math.min(1, lineMetres(line) / full);
  const minutes = Math.max(1, Math.round(e.value.minutes * left));
  if (role === "customer" && e.target === "pickup") {
    const pickup = { lat: Number(b.pickup_lat), lng: Number(b.pickup_lng) };
    let end = line.length;
    while (end > 1 && metres({ lat: line[end - 1][0], lng: line[end - 1][1] }, pickup) < PICKUP_PRIVACY_M) end -= 1;
    const kept = line.slice(0, end);
    // Finish exactly a kilometre out, along the part cut off.
    if (end < line.length && kept.length) {
      const a = kept[kept.length - 1];
      const c = line[end];
      let lo = 0;
      let hi = 1;
      for (let i = 0; i < 20; i++) {
        const mid = (lo + hi) / 2;
        const pt = { lat: a[0] + (c[0] - a[0]) * mid, lng: a[1] + (c[1] - a[1]) * mid };
        if (metres(pt, pickup) > PICKUP_PRIVACY_M) lo = mid; else hi = mid;
      }
      kept.push([a[0] + (c[0] - a[0]) * lo, a[1] + (c[1] - a[1]) * lo]);
    }
    line = kept.length >= 2 ? kept : null;
  }
  // The route given up at the last recalculation, for SHOW_OLD_MS: why, and
  // how much quicker the new one is.
  const r = e.replaced && Date.now() - e.replaced.at < SHOW_OLD_MS && !(role === "customer" && e.target === "pickup") ? e.replaced : null;
  const replaced = r ? {
    geometry: r.geometry,
    reason: r.reason,
    minutes_saved: Math.max(0, r.minutes - r.new_minutes),
    at: new Date(r.at).toISOString(),
  } : null;
  return {
    replaced,
    target: e.target,
    geometry: line,
    km: Math.round(e.value.km * left * 10) / 10,
    minutes,
    eta: new Date(Date.now() + minutes * 60000).toISOString(),
    traffic: Boolean(e.value.traffic),
    live: e.live,
    updated_at: new Date(e.at).toISOString(),
    recalculated_because: e.reason,
  };
}

// After a new position: recalculate now if it's needed (left the route...).
async function onLocation(bookingId) {
  const [[b]] = await pool.query("SELECT * FROM transport_bookings WHERE id = ?", [bookingId]);
  if (b) await refresh(b);
}

module.exports = { view, onLocation, refresh, nearestOnLine, OFF_ROUTE_M };
