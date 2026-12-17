// Road distances for transport (never straight-line).
//
// One of three routing services, chosen in .env:
//   ROUTING_PROVIDER=ors     OpenRouteService   ORS_API_KEY=...
//   ROUTING_PROVIDER=google  Google Routes API  GOOGLE_MAPS_API_KEY=...
//   ROUTING_PROVIDER=osrm    an OSRM server     OSRM_URL=https://your-osrm-server
// With none set up, routing is "off": the checkout does not offer transport,
// because the fee cannot be worked out without a real road distance.
//
//   route(from, to)      -> { km, minutes, geometry: [[lat, lng], ...], provider }
//   matrix(sources, dests) -> km[sourceIndex][destIndex] (null = no road route)
// Points are { lat, lng }. Results are cached for 30 minutes per point pair.
const TIMEOUT_MS = 15000;
const CACHE_MS = 30 * 60 * 1000;
const cache = new Map();

function provider() {
  const name = String(process.env.ROUTING_PROVIDER || "").trim().toLowerCase();
  if (name === "ors" && process.env.ORS_API_KEY) return "ors";
  if (name === "google" && process.env.GOOGLE_MAPS_API_KEY) return "google";
  if (name === "osrm" && process.env.OSRM_URL) return "osrm";
  return null;
}
const enabled = () => Boolean(provider());

// What is wrong with the setup, for the admin pages.
function problem() {
  const name = String(process.env.ROUTING_PROVIDER || "").trim().toLowerCase();
  if (!name) return "No road-distance service is set up (ROUTING_PROVIDER in .env).";
  if (name === "ors" && !process.env.ORS_API_KEY) return "ROUTING_PROVIDER is ors but ORS_API_KEY is empty.";
  if (name === "google" && !process.env.GOOGLE_MAPS_API_KEY) return "ROUTING_PROVIDER is google but GOOGLE_MAPS_API_KEY is empty.";
  if (name === "osrm" && !process.env.OSRM_URL) return "ROUTING_PROVIDER is osrm but OSRM_URL is empty.";
  if (!["ors", "google", "osrm"].includes(name)) return `Unknown ROUTING_PROVIDER "${name}" (use ors, google or osrm).`;
  return null;
}

// OpenRouteService (run by HeiGIT). api.openrouteservice.org was switched off
// on 2026-11-24; routing is now under /openrouteservice and place search
// under /pelias on api.heigit.org. ORS_BASE_URL overrides it if it moves again.
const ORS_BASE = (process.env.ORS_BASE_URL || "https://api.heigit.org").replace(/\/+$/, "");

class RoutingError extends Error {
  constructor(message, { noRoute = false } = {}) {
    super(message);
    this.noRoute = noRoute;
  }
}

function validPoint(p) {
  return p && Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng))
    && Math.abs(Number(p.lat)) <= 90 && Math.abs(Number(p.lng)) <= 180;
}
const key = (p) => `${Number(p.lat).toFixed(5)},${Number(p.lng).toFixed(5)}`;

// One retry for network failures (timeouts, resets): never for answers.
async function request(url, options = {}) {
  try {
    return await requestOnce(url, options);
  } catch (error) {
    if (error.network) return requestOnce(url, options);
    throw error;
  }
}

async function requestOnce(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeout || TIMEOUT_MS);
  try {
    const { timeout, ...fetchOptions } = options;
    const res = await fetch(url, { ...fetchOptions, signal: controller.signal });
    const raw = await res.text();
    let body = null;
    try {
      body = raw ? JSON.parse(raw) : null;
    } catch {
      body = null;
    }
    if (!res.ok) {
      // An HTML error page (Google's "Error 403 (Forbidden)"): its text, in one line.
      const page = !body && /^\s*</.test(raw)
        ? raw.replace(/<(style|script)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/gi, " ").replace(/\s+/g, " ").trim().slice(0, 200)
        : "";
      const message = (body && (body.error?.message || body.error || body.message)) || page || raw.slice(0, 200) || `HTTP ${res.status}`;
      throw new RoutingError(`Map service error (HTTP ${res.status}): ${typeof message === "string" ? message : JSON.stringify(message)}`, { noRoute: res.status === 404 });
    }
    return body;
  } catch (error) {
    if (error instanceof RoutingError) throw error;
    const e = new RoutingError(error.name === "AbortError" ? "The road-distance service did not answer in time." : `Road-distance service unreachable: ${error.message}${error.cause && error.cause.code ? ` (${error.cause.code})` : ""}`);
    e.network = true;
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

// Google's encoded polyline -> [[lat, lng], ...]
function decodePolyline(str) {
  const out = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  while (index < str.length) {
    for (const axis of [0, 1]) {
      let result = 0;
      let shift = 0;
      let b;
      do {
        b = str.charCodeAt(index++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20);
      const delta = result & 1 ? ~(result >> 1) : result >> 1;
      if (axis === 0) lat += delta;
      else lng += delta;
    }
    out.push([lat / 1e5, lng / 1e5]);
  }
  return out;
}

// Keeps the stored route small: at most ~400 points.
function thin(points, max = 400) {
  if (points.length <= max) return points.map(([a, b]) => [Number(a.toFixed(5)), Number(b.toFixed(5))]);
  const step = (points.length - 1) / (max - 1);
  const out = [];
  for (let i = 0; i < max; i++) out.push(points[Math.round(i * step)]);
  return out.map(([a, b]) => [Number(a.toFixed(5)), Number(b.toFixed(5))]);
}

const providers = {
  async ors(from, to) {
    const body = await request(`${ORS_BASE}/openrouteservice/v2/directions/driving-car/geojson`, {
      method: "POST",
      headers: { Authorization: process.env.ORS_API_KEY, "Content-Type": "application/json", Accept: "application/json, application/geo+json" },
      // radiuses -1: snap each point to the nearest road however far it is
      // (a pin in a field or a yard still gets a route).
      body: JSON.stringify({ coordinates: [[Number(from.lng), Number(from.lat)], [Number(to.lng), Number(to.lat)]], radiuses: [-1, -1] }),
    });
    const feature = body && body.features && body.features[0];
    if (!feature) throw new RoutingError("No road route was found between these points.", { noRoute: true });
    const summary = feature.properties && feature.properties.summary;
    return {
      meters: Number(summary && summary.distance),
      seconds: Number(summary && summary.duration),
      geometry: (feature.geometry.coordinates || []).map(([lng, lat]) => [lat, lng]),
    };
  },
  async osrm(from, to) {
    const base = String(process.env.OSRM_URL).replace(/\/+$/, "");
    const body = await request(`${base}/route/v1/driving/${Number(from.lng)},${Number(from.lat)};${Number(to.lng)},${Number(to.lat)}?overview=full&geometries=geojson`);
    const route = body && body.code === "Ok" && body.routes && body.routes[0];
    if (!route) throw new RoutingError("No road route was found between these points.", { noRoute: true });
    return {
      meters: Number(route.distance),
      seconds: Number(route.duration),
      geometry: (route.geometry.coordinates || []).map(([lng, lat]) => [lat, lng]),
    };
  },
  async google(from, to) {
    const body = await request("https://routes.googleapis.com/directions/v2:computeRoutes", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": process.env.GOOGLE_MAPS_API_KEY,
        "X-Goog-FieldMask": "routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline",
      },
      body: JSON.stringify({
        origin: { location: { latLng: { latitude: Number(from.lat), longitude: Number(from.lng) } } },
        destination: { location: { latLng: { latitude: Number(to.lat), longitude: Number(to.lng) } } },
        travelMode: "DRIVE",
      }),
    });
    const route = body && body.routes && body.routes[0];
    if (!route || !route.distanceMeters) throw new RoutingError("No road route was found between these points.", { noRoute: true });
    return {
      meters: Number(route.distanceMeters),
      seconds: Number(String(route.duration || "0").replace(/s$/, "")),
      geometry: route.polyline && route.polyline.encodedPolyline ? decodePolyline(route.polyline.encodedPolyline) : [],
    };
  },
};

const matrices = {
  async ors(sources, dests) {
    const locations = [...sources, ...dests].map((p) => [Number(p.lng), Number(p.lat)]);
    const body = await request(`${ORS_BASE}/openrouteservice/v2/matrix/driving-car`, {
      method: "POST",
      headers: { Authorization: process.env.ORS_API_KEY, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        locations,
        sources: sources.map((_, i) => i),
        destinations: dests.map((_, i) => sources.length + i),
        metrics: ["distance"],
        resolve_locations: false,
      }),
    });
    return (body.distances || []).map((row) => row.map((m) => (m === null || m === undefined ? null : Number(m))));
  },
  async osrm(sources, dests) {
    const base = String(process.env.OSRM_URL).replace(/\/+$/, "");
    const coords = [...sources, ...dests].map((p) => `${Number(p.lng)},${Number(p.lat)}`).join(";");
    const src = sources.map((_, i) => i).join(";");
    const dst = dests.map((_, i) => sources.length + i).join(";");
    const body = await request(`${base}/table/v1/driving/${coords}?sources=${src}&destinations=${dst}&annotations=distance`);
    if (!body || body.code !== "Ok") throw new RoutingError(`Road-distance service error: ${(body && body.message) || "no answer"}`);
    return (body.distances || []).map((row) => row.map((m) => (m === null || m === undefined ? null : Number(m))));
  },
  async google(sources, dests) {
    const wp = (p) => ({ waypoint: { location: { latLng: { latitude: Number(p.lat), longitude: Number(p.lng) } } } });
    const body = await request("https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": process.env.GOOGLE_MAPS_API_KEY,
        "X-Goog-FieldMask": "originIndex,destinationIndex,distanceMeters,condition",
      },
      body: JSON.stringify({ origins: sources.map(wp), destinations: dests.map(wp), travelMode: "DRIVE" }),
    });
    const out = sources.map(() => dests.map(() => null));
    for (const cell of Array.isArray(body) ? body : []) {
      if (cell.condition === "ROUTE_EXISTS" && cell.distanceMeters !== undefined) {
        out[cell.originIndex || 0][cell.destinationIndex || 0] = Number(cell.distanceMeters);
      }
    }
    return out;
  },
};

function cached(k) {
  const hit = cache.get(k);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  if (hit) cache.delete(k);
  return undefined;
}
function remember(k, value) {
  if (cache.size > 2000) cache.delete(cache.keys().next().value);
  cache.set(k, { at: Date.now(), value });
}

// When the main service can't give a road distance (no route found from a
// point, refused, down), the others set up are tried, then an estimate.
// ORS_API_KEY / OSRM_URL set alongside Google act as backups.
// ROUTING_ESTIMATE=off turns the estimate off.
const ROAD_FACTOR = 1.3; // roads are about 30% longer than a straight line
function backupsFor(name) {
  const out = [];
  if (name !== "ors" && process.env.ORS_API_KEY) out.push("ors");
  if (name !== "osrm" && process.env.OSRM_URL) out.push("osrm");
  if (name !== "google" && process.env.GOOGLE_MAPS_API_KEY && String(process.env.ROUTING_PROVIDER || "").toLowerCase() === "google") out.push("google");
  return out;
}
const estimateOn = () => !/^(off|0|false|no)$/i.test(String(process.env.ROUTING_ESTIMATE || "").trim());
function straightKm(a, b) {
  const r = (d) => (d * Math.PI) / 180;
  const dLat = r(b.lat - a.lat);
  const dLng = r(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}
const estimateKm = (a, b) => Math.round(straightKm({ lat: Number(a.lat), lng: Number(a.lng) }, { lat: Number(b.lat), lng: Number(b.lng) }) * ROAD_FACTOR * 100) / 100;
let lastFallbackWarn = 0;
function noteFallback(what, error, used) {
  if (Date.now() - lastFallbackWarn < 60 * 1000) return;
  lastFallbackWarn = Date.now();
  console.error(`Road distance (${what}) failed: ${error.message}. Used ${used} instead.`);
}

async function route(from, to) {
  const name = provider();
  if (!name) throw new RoutingError(problem() || "Road distances are not available.");
  if (!validPoint(from) || !validPoint(to)) throw new RoutingError("A location is missing or not valid.");
  const k = `route:${name}:${key(from)}>${key(to)}`;
  const hit = cached(k);
  if (hit) return hit;
  if (key(from) === key(to)) throw new RoutingError("The pickup point and the delivery point are the same place.", { noRoute: true });
  let value = null;
  let firstError = null;
  for (const used of [name, ...backupsFor(name)]) {
    try {
      const r = await providers[used](from, to);
      if (!Number.isFinite(r.meters) || r.meters <= 0) throw new RoutingError("No road route was found between these points.", { noRoute: true });
      value = {
        km: Math.round(r.meters / 10) / 100,
        minutes: Number.isFinite(r.seconds) ? Math.max(1, Math.round(r.seconds / 60)) : null,
        geometry: thin(r.geometry || []),
        provider: used,
      };
      if (firstError) noteFallback(name, firstError, used);
      break;
    } catch (error) {
      firstError = firstError || error;
    }
  }
  // Last resort: the straight line x 1.3, marked as an estimate.
  if (!value && estimateOn()) {
    const km = estimateKm(from, to);
    if (km > 0 && km < 2500) {
      noteFallback(name, firstError, "an estimate");
      value = { km, minutes: Math.max(1, Math.round((km / 50) * 60)), geometry: [[Number(from.lat), Number(from.lng)], [Number(to.lat), Number(to.lng)]], provider: "estimate", estimated: true };
    }
  }
  if (!value) throw firstError || new RoutingError("No road route was found between these points.", { noRoute: true });
  remember(k, value);
  return value;
}

// Road km from each source to each destination. A pair the main service
// can't do is filled from the backups, then estimated, so a provider in
// reach is never left out for want of a route.
async function matrix(sources, dests) {
  const name = provider();
  if (!name) throw new RoutingError(problem() || "Road distances are not available.");
  if (!sources.length || !dests.length) return sources.map(() => dests.map(() => null));
  if (![...sources, ...dests].every(validPoint)) throw new RoutingError("A location is missing or not valid.");
  const k = `matrix:${name}:${sources.map(key).join("|")}>${dests.map(key).join("|")}`;
  const hit = cached(k);
  if (hit) return hit;
  const toKm = (m) => (m === null || m === undefined || !Number.isFinite(m) ? null : Math.round(m / 10) / 100);
  let value = sources.map(() => dests.map(() => null));
  let firstError = null;
  for (const used of [name, ...backupsFor(name)]) {
    if (value.every((row) => row.every((v) => v !== null))) break;
    try {
      const meters = await matrices[used](sources, dests);
      value = value.map((row, i) => row.map((v, j) => (v !== null ? v : toKm(meters[i] && meters[i][j]))));
      if (firstError) noteFallback(name, firstError, used);
    } catch (error) {
      firstError = firstError || error;
    }
  }
  if (estimateOn()) {
    value = value.map((row, i) => row.map((v, j) => {
      if (v !== null) return v;
      const km = estimateKm(sources[i], dests[j]);
      return km < 2500 ? km : null;
    }));
  } else if (firstError && value.every((row) => row.every((v) => v === null))) {
    throw firstError;
  }
  remember(k, value);
  return value;
}

// The fastest way right now, with live traffic (Google: its alternative
// routes compared by travel time). For showing the way and the arrival
// time, not for prices (those use route(), which doesn't change with
// traffic). Kept for 2 minutes. Without Google (or when it can't answer):
// route(), and traffic: false.
const fastCache = new Map();
const FAST_MS = 2 * 60 * 1000;
async function fastest(from, to) {
  if (!validPoint(from) || !validPoint(to)) throw new RoutingError("A location is missing or not valid.");
  const k = `${key(from)}>${key(to)}`;
  const hit = fastCache.get(k);
  if (hit && Date.now() - hit.at < FAST_MS) return hit.value;
  let value = null;
  if (provider() === "google") {
    try {
      const body = await request("https://routes.googleapis.com/directions/v2:computeRoutes", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": process.env.GOOGLE_MAPS_API_KEY,
          "X-Goog-FieldMask": "routes.distanceMeters,routes.duration,routes.staticDuration,routes.polyline.encodedPolyline",
        },
        body: JSON.stringify({
          origin: { location: { latLng: { latitude: Number(from.lat), longitude: Number(from.lng) } } },
          destination: { location: { latLng: { latitude: Number(to.lat), longitude: Number(to.lng) } } },
          travelMode: "DRIVE",
          routingPreference: "TRAFFIC_AWARE",
          computeAlternativeRoutes: true,
        }),
      });
      const secs = (d) => Number(String(d || "0").replace(/s$/, ""));
      const best = ((body && body.routes) || [])
        .filter((r) => r.distanceMeters > 0)
        .sort((a, b) => secs(a.duration) - secs(b.duration))[0];
      if (best) {
        value = {
          km: Math.round(best.distanceMeters / 10) / 100,
          minutes: Math.max(1, Math.round(secs(best.duration) / 60)),
          minutes_without_traffic: best.staticDuration ? Math.max(1, Math.round(secs(best.staticDuration) / 60)) : null,
          geometry: thin(best.polyline && best.polyline.encodedPolyline ? decodePolyline(best.polyline.encodedPolyline) : []),
          provider: "google",
          traffic: true,
        };
      }
    } catch (error) {
      noteFallback("google traffic", error, "the usual route");
    }
  }
  if (!value) value = { ...(await route(from, to)), traffic: false };
  if (fastCache.size > 1000) fastCache.delete(fastCache.keys().next().value);
  fastCache.set(k, { at: Date.now(), value });
  return value;
}

// Place search for the maps (delivery, pickup and operating points), limited
// to Zambia. The main geocoder is the routing service's own (ORS or Google),
// or a Nominatim server when NOMINATIM_URL is set. OpenStreetMap's Photon
// search (no key needed) backs it up: it answers when the main geocoder fails
// or finds nothing, and on its own when no geocoder is set up, so an address
// typed at checkout always has a chance of placing the pin.
// PLACE_SEARCH_FALLBACK=off turns the backup off; PHOTON_URL points it at
// your own Photon server. Each result: { label, name, lat, lng, province, district }
// (province / district only when they match Zambia's lists).
const zambia = require("../../public/js/zambia-districts");
const ZAMBIA_BBOX = "21.8,-18.3,33.9,-8.0";
const plain = (s) => String(s || "").replace(/\s+(province|district)$/i, "").trim();
const provinceOfName = (s) => zambia.province(plain(s));
const districtIn = (province, s) => (province ? zambia.match(province, plain(s)) : null);

// Which service finds the places people type. Its own choice, separate from
// what works out road routes (ROUTING_PROVIDER):
//   GEOCODER=google|ors|nominatim   use that one (if its key / URL is set);
//   otherwise Google whenever its server key is set (it knows Zambian
//   suburbs, farms and landmarks best, reads plus codes and forgives
//   misspellings), else NOMINATIM_URL, else the routing provider's search.
function chosenGeocoder() {
  const want = String(process.env.GEOCODER || "").trim().toLowerCase();
  const has = {
    google: Boolean(String(process.env.GOOGLE_MAPS_API_KEY || "").trim()),
    ors: Boolean(String(process.env.ORS_API_KEY || "").trim()),
    nominatim: Boolean(String(process.env.NOMINATIM_URL || "").trim()),
  };
  if (has[want]) return want;
  if (has.google) return "google";
  if (has.nominatim) return "nominatim";
  const name = provider();
  return name === "ors" || name === "google" ? name : null;
}
function geocoderName() {
  return chosenGeocoder() || (fallbackOn() ? "photon" : null);
}
// The OpenStreetMap backup. Off by default with Google search (everything on
// the maps then comes from Google, as its terms expect); PLACE_SEARCH_FALLBACK
// =on turns it on anyway, =off turns it off for the others.
function fallbackOn() {
  const v = String(process.env.PLACE_SEARCH_FALLBACK || "").trim();
  if (/^(off|0|false|no)$/i.test(v)) return false;
  if (/^(on|1|true|yes)$/i.test(v)) return true;
  return chosenGeocoder() !== "google";
}
// PLACE_SEARCH_FALLBACK=off set on purpose.
const backupOff = () => /^(off|0|false|no)$/i.test(String(process.env.PLACE_SEARCH_FALLBACK || "").trim());
// The backup is also used with Google when Google itself fails (key not
// allowed to use the Places API, quota, outage): OpenStreetMap results then,
// rather than none or "Zambia". Only PLACE_SEARCH_FALLBACK=off stops that.
const rescueOn = (name, failed) => fallbackOn() || (name === "google" && failed && !backupOff());

// The main geocoder's last failure, logged at most every 10 minutes so the
// reason shows in the server log without flooding it.
const lastWarned = new Map();
function warn(name, error, role = "main") {
  if (Date.now() - (lastWarned.get(name) || 0) < 10 * 60 * 1000) return;
  lastWarned.set(name, Date.now());
  const rescued = role === "main" && rescueOn(String(name).startsWith("google") ? "google" : name, true);
  console.error(`Place search (${name}${role === "backup" ? ", backup" : ""}) failed${rescued ? ", using the OpenStreetMap backup" : ""}: ${error.message}`);
}
const UA = "FrontierMarketplace/2.0 (marketplace.frontierfc.co.zm)";
const BACKUP_TIMEOUT_MS = 6000;

async function photon(q, { limit = 6, focus = null } = {}) {
  const base = String(process.env.PHOTON_URL || "https://photon.komoot.io").replace(/\/+$/, "");
  const params = { q, limit: String(limit + 4), bbox: ZAMBIA_BBOX, lang: "en" };
  if (focus && validPoint(focus)) Object.assign(params, { lat: String(focus.lat), lon: String(focus.lng) });
  const body = await requestOnce(`${base}/api/?${new URLSearchParams(params)}`, { timeout: BACKUP_TIMEOUT_MS, headers: { "User-Agent": UA, Accept: "application/json" } });
  return ((body && body.features) || [])
    .filter((f) => !f.properties || !f.properties.countrycode || f.properties.countrycode === "ZM")
    .map((f) => {
      const p = f.properties || {};
      const province = provinceOfName(p.state);
      const district = districtIn(province, p.county) || districtIn(province, p.city) || districtIn(province, p.district);
      const same = (a) => plain(a).toLowerCase() === plain(p.name).toLowerCase();
      const town = p.city && !same(p.city) ? p.city : p.county && !same(p.county) ? plain(p.county) : null;
      const name = [p.name || p.street, p.name && p.street && p.street !== p.name ? p.street : null, town].filter(Boolean).join(", ");
      const label = [name, p.state, "Zambia"].filter(Boolean).join(", ");
      return { label, name: name || label, lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], province, district };
    })
    .filter((r, i, all) => r.name && validPoint(r) && all.findIndex((x) => x.label === r.label) === i)
    .slice(0, limit);
}

// OpenStreetMap's own search (Nominatim): the second backup, for when Photon
// is down. Its public server allows light use only (about one search a
// second), which the cache and the browser's pause while typing keep to.
async function osmSearch(q, { limit = 6 } = {}) {
  const base = String(process.env.OSM_SEARCH_URL || "https://nominatim.openstreetmap.org").replace(/\/+$/, "");
  const body = await requestOnce(`${base}/search?${new URLSearchParams({ q, format: "jsonv2", countrycodes: "zm", limit: String(limit), addressdetails: "1" })}`, { timeout: BACKUP_TIMEOUT_MS, headers: { "User-Agent": UA, Accept: "application/json" } });
  return (Array.isArray(body) ? body : []).map((r) => {
    const a = r.address || {};
    const province = provinceOfName(a.state || a.province);
    const district = districtIn(province, a.county) || districtIn(province, a.state_district) || districtIn(province, a.city || a.town);
    const name = String(r.display_name || "").replace(/,\s*Zambia$/i, "").split(",").slice(0, 3).map((x) => x.trim()).join(", ");
    return { label: r.display_name, name, lat: Number(r.lat), lng: Number(r.lon), province, district };
  }).filter((r) => r.label && validPoint(r));
}

// The backups in turn: Photon, then Nominatim. Never throws.
// backupDown: both backups failed on the last search (not just found nothing),
// so the looser searches below aren't tried against servers that are down.
let backupDown = false;
async function backup(q, opts = {}) {
  let failed = 0;
  for (const [name, fn] of [["Photon", photon], ["OpenStreetMap search", osmSearch]]) {
    try {
      const out = await fn(q, opts);
      backupDown = false;
      if (out.length) return out;
    } catch (error) {
      failed += 1;
      warn(name, error, "backup");
    }
  }
  backupDown = failed === 2;
  return [];
}

// Google's plus codes ("H87R+HHF, Chindo Rd, ...") mean nothing to people.
const PLUS_CODE = /^[23456789CFGHJMPQRVWX]{2,8}\+[23456789CFGHJMPQRVWX]{0,3}(?:,\s*|\s+|$)/i;
const noPlusCode = (s) => String(s || "").replace(PLUS_CODE, "").trim();

const AREA_TYPES = new Set(["political", "country", "administrative_area_level_1", "administrative_area_level_2", "administrative_area_level_3", "locality", "sublocality", "sublocality_level_1", "sublocality_level_2", "neighborhood", "colloquial_area", "postal_code"]);
// Google's address search answers a place it doesn't know with the area
// around it ("Kabulonga Girls School" -> "Lusaka", "Manda Hil" -> "Zambia").
// That area isn't what was searched unless its name was typed.
function vague(r, q) {
  if (!r.area) return false;
  const first = noCountry(r.label).split(",")[0].trim().toLowerCase();
  return !first || !String(q).toLowerCase().includes(first);
}

async function mainGeocode(name, q) {
  if (name === "ors") {
    const body = await request(`${ORS_BASE}/pelias/v1/search?${new URLSearchParams({ api_key: process.env.ORS_API_KEY, text: q, "boundary.country": "ZM", size: "6" })}`);
    return ((body && body.features) || []).map((f) => ({ label: f.properties && f.properties.label, lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }));
  }
  if (name === "google") {
    const body = await request(`https://maps.googleapis.com/maps/api/geocode/json?${new URLSearchParams({ address: q, components: "country:ZM", key: process.env.GOOGLE_MAPS_API_KEY })}`);
    // Google answers 200 even when the key isn't allowed to geocode.
    if (body && body.status && !["OK", "ZERO_RESULTS"].includes(body.status)) {
      throw new RoutingError(`Google Geocoding: ${body.status}${body.error_message ? ` (${body.error_message})` : ""}`);
    }
    return ((body && body.results) || []).slice(0, 6).map((r) => {
      const part = (type) => ((r.address_components || []).find((c) => (c.types || []).includes(type)) || {}).long_name || null;
      const province = provinceOfName(part("administrative_area_level_1"));
      return {
        label: noPlusCode(r.formatted_address),
        lat: r.geometry.location.lat,
        lng: r.geometry.location.lng,
        partial: Boolean(r.partial_match),
        // Only an area (the country, a province, a town): see vague().
        area: (r.types || []).length > 0 && r.types.every((t) => AREA_TYPES.has(t)),
        // The building itself (not just the street or area), and its number.
        precise: (r.types || []).some((t) => ["street_address", "premise", "subpremise"].includes(t)),
        number: part("street_number"),
        province,
        district: districtIn(province, part("administrative_area_level_2")) || districtIn(province, part("locality")),
      };
    });
  }
  const base = String(process.env.NOMINATIM_URL).replace(/\/+$/, "");
  const body = await request(`${base}/search?${new URLSearchParams({ q, format: "jsonv2", countrycodes: "zm", limit: "6" })}`, { headers: { "User-Agent": UA, Accept: "application/json" } });
  return (Array.isArray(body) ? body : []).map((r) => ({ label: r.display_name, lat: Number(r.lat), lng: Number(r.lon) }));
}

// "Plot 123, Kabulonga Road", "Stand 45 Great East Rd", "House No. 7, ...",
// "12 Chindo Road", "Kabulonga Road plot 5": the plot / house part, and the rest.
// Maps rarely know plot numbers in Zambia, so when the whole address isn't
// found the street is searched, and the pin goes on the street for the
// person to drag to the plot.
const DETAIL = "(?:plot|stand|house|flat|apartment|apt|shop|unit|farm|lot|block|subdivision|sub|erf)\\s*(?:no\\.?|number|#)?\\s*[a-z]?[\\d][\\w/-]*|(?:no\\.?|number|#)\\s*\\d[\\w/-]*|\\d+[a-z]?(?=\\s+[a-z])";
const LEADING = new RegExp(`^\\s*(${DETAIL})\\s*[,;-]?\\s*(.+)$`, "i");
const TRAILING = new RegExp(`^(.+?)\\s*[,;-]?\\s+((?:plot|stand|house|flat|apartment|apt|shop|unit|farm|lot|block)\\s*(?:no\\.?|number|#)?\\s*[a-z]?\\d[\\w/-]*)\\s*(,.*)?$`, "i");
function splitDetail(q) {
  let m = String(q).match(LEADING);
  if (m && m[2].replace(/[^a-z]/gi, "").length >= 3) return { detail: m[1].trim(), rest: m[2].trim() };
  m = String(q).match(TRAILING);
  if (m && m[1].replace(/[^a-z]/gi, "").length >= 3) return { detail: m[2].trim(), rest: `${m[1].trim()}${m[3] || ""}` };
  return null;
}
// Less and less of the address: without the plot number, then without its
// first part ("Shop 3, Arcades, Great East Rd, Lusaka" -> "Great East Rd, Lusaka").
function looser(q) {
  const out = [];
  const split = splitDetail(q);
  let rest = split ? split.rest : q;
  if (split) out.push(rest);
  let parts = rest.split(",").map((x) => x.trim()).filter(Boolean);
  while (parts.length > 2) {
    parts = parts.slice(1);
    out.push(parts.join(", "));
  }
  return { detail: split ? split.detail : null, tries: [...new Set(out)].filter((x) => x.toLowerCase() !== q.toLowerCase()) };
}

// Runs the main geocoder, then the backup when it failed or found nothing.
// { strict: true } (the check script) throws the main geocoder's error instead.
async function geocode(query, { strict = false, loose = true } = {}) {
  const q = String(query || "").trim().slice(0, 120);
  const name = geocoderName();
  if (!q || !name) return [];
  const k = `geo:${name}:${q.toLowerCase()}`;
  const hit = !strict && cached(k);
  if (hit) return hit;
  if (!strict) {
    const exact = await precise(q, name);
    if (exact.length) {
      remember(k, exact);
      return exact;
    }
  }
  let out = [];
  let failed = false;
  if (name !== "photon") {
    try {
      out = (await mainGeocode(name, q)).filter((r) => r.label && validPoint(r)).map((r) => ({ ...r, name: String(r.label).replace(/,\s*Zambia$/i, ""), province: r.province || null, district: r.district || null }));
    } catch (error) {
      if (strict || !rescueOn(name, true)) throw error;
      failed = true;
      warn(name, error);
    }
  }
  // Google: the address search knows streets and areas; farms, schools,
  // lodges, shops and misspelt names are found by its place search.
  const weak = (r) => r.partial || vague(r, q);
  if (name === "google" && !strict && (!out.length || out.every(weak))) {
    try {
      const found = await googleSearch(q);
      if (found.length) out = found;
    } catch (error) {
      failed = true;
      warn("google place search", error);
    }
  }
  if ((!out.length || (name === "google" && !strict && out.every(weak))) && rescueOn(name, failed)) {
    const osm = await backup(q);
    if (osm.length) out = osm;
  }
  // Still only the area around it: the pin goes there, and the address
  // keeps what was typed (approx: the person drags the pin to the place).
  if (name === "google" && !strict) out = out.map((r) => (vague(r, q) ? { ...r, name: noCountry(q), approx: true, found: noCountry(r.label) } : r));
  // Not found as typed: the street without the plot number, and so on. These
  // results are marked approx (with the plot part, to show the person).
  if (!out.length && !strict && loose) {
    const { detail, tries } = looser(q);
    for (const t of tries) {
      if (backupDown && name === "photon") break;
      out = (await geocode(t, { loose: false })).map((r) => ({ ...r, approx: true, detail }));
      if (out.length) break;
    }
  }
  if (!strict) out = markPlot(out, plotOf(q));
  if (out.length) remember(k, out);
  return out;
}

// ------------------------------------------------- exact points and plots
// GPS coordinates typed in ("-15.4357, 28.3416"; the minus is often left
// out, and Zambia is south of the equator).
function typedPoint(q) {
  const m = String(q).match(/^\s*(?:gps\s*)?(-?\d{1,2}\.\d{2,})\s*[,;\s]\s*(-?\d{1,3}\.\d{2,})\s*$/i);
  if (!m) return null;
  let lat = Number(m[1]);
  const lng = Number(m[2]);
  if (lat > 0) lat = -lat;
  if (!(lat >= -18.3 && lat <= -8.0 && lng >= 21.8 && lng <= 33.9)) return null;
  const text = `GPS ${lat.toFixed(6)}, ${lng.toFixed(6)}`;
  return { label: `${text} (exact point)`, name: text, lat, lng, province: null, district: null, exact: true };
}

// A Google plus code ("H87R+HHF Lusaka", or the long "5GH87R+HHF"): the
// Google Maps app shows one for any spot, so it pins farms and plots exactly.
const PLUS_IN = /(?:^|\s)([23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3})(?=[\s,]|$)/i;

// "Plot 12, Kabulonga Road" -> { detail: "Plot 12", rest: "Kabulonga Road", number: "12" }
function plotOf(q) {
  const split = splitDetail(q);
  if (!split) return null;
  const m = split.detail.match(/\d+[a-z]?/i);
  return m && split.rest.replace(/[^a-z]/gi, "").length >= 4 ? { ...split, number: m[0].toLowerCase() } : null;
}

// Results that aren't the plot itself keep the plot in their name (so the
// address field keeps it) and are marked approx: the pin is on the street or
// area, for the person to drag to the plot.
function markPlot(rows, plot) {
  if (!plot) return rows;
  const has = (text) => new RegExp(`(^|[^\\d])${plot.number}([^\\d]|$)`, "i").test(String(text || ""));
  return rows.map((r) => {
    if (r.exact || r.approx || (r.precise && String(r.number || "").toLowerCase() === plot.number)) return r;
    return { ...r, name: has(r.name) ? r.name : `${plot.detail}, ${r.name}`, approx: true, detail: plot.detail };
  });
}

// Exact points: typed coordinates, a plus code, or a plot / house number that
// Google knows (searched as "12 Kabulonga Road", the way Google writes it).
// [] when there is none. Never throws.
async function precise(q, name) {
  const pt = typedPoint(q);
  if (pt) return [pt];
  if (name !== "google") return [];
  try {
    const code = q.match(PLUS_IN);
    if (code) {
      const rows = (await mainGeocode("google", q)).filter((r) => validPoint(r));
      const place = rows[0] ? noCountry(rows[0].label) : "";
      return rows.slice(0, 1).map((r) => ({
        ...r,
        label: [code[1].toUpperCase(), place, "Zambia"].filter(Boolean).join(", "),
        name: noCountry(q),
        exact: true,
      }));
    }
    const plot = plotOf(q);
    if (plot) {
      const rows = await mainGeocode("google", `${plot.number} ${plot.rest}`);
      return rows
        .filter((r) => r.precise && String(r.number || "").toLowerCase() === plot.number && validPoint(r))
        .slice(0, 3)
        .map((r) => ({ ...r, label: `${plot.detail}, ${String(r.label).replace(new RegExp(`^${plot.number}\\s+`, "i"), "")}`, name: noCountry(q), exact: true }));
    }
  } catch (error) {
    warn("google exact place", error);
  }
  return [];
}

// Google Places (New) suggestions while typing, in Zambia, favouring the area
// around the map's pin. They carry no point: placeDetails() looks it up once
// one is picked. session: the browser's search session (a random token), so
// Google bills the typing and the pick together as one search.
const PLACES = "https://places.googleapis.com/v1";
// After Google Places fails (key not allowed, quota...), it isn't asked again
// for 2 minutes: each keystroke would otherwise wait for the same error.
// A place that isn't there (404) doesn't count.
let placesDownUntil = 0;
let placesError = null;
async function placesRequest(url, options) {
  if (Date.now() < placesDownUntil && placesError) throw placesError;
  try {
    return await request(url, options);
  } catch (error) {
    if (!error.noRoute) {
      placesDownUntil = Date.now() + 2 * 60 * 1000;
      placesError = error;
    }
    throw error;
  }
}
const goodSession = (s) => /^[A-Za-z0-9_-]{8,36}$/.test(String(s || ""));
const noCountry = (s) => String(s || "").replace(/,\s*Zambia$/i, "").trim();
async function googleSuggest(q, focus, session) {
  const body = {
    input: q,
    includedRegionCodes: ["zm"],
    languageCode: "en",
    regionCode: "zm",
    locationBias: focus && validPoint(focus)
      ? { circle: { center: { latitude: Number(focus.lat), longitude: Number(focus.lng) }, radius: 50000 } }
      : { rectangle: { low: { latitude: -18.3, longitude: 21.8 }, high: { latitude: -8.0, longitude: 33.9 } } },
  };
  if (goodSession(session)) body.sessionToken = session;
  const res = await placesRequest(`${PLACES}/places:autocomplete`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": process.env.GOOGLE_MAPS_API_KEY,
      "X-Goog-FieldMask": "suggestions.placePrediction.placeId,suggestions.placePrediction.text.text,suggestions.placePrediction.structuredFormat",
    },
    body: JSON.stringify(body),
  });
  return ((res && res.suggestions) || [])
    .map((x) => x.placePrediction)
    .filter((p) => p && p.placeId)
    .slice(0, 7)
    .map((p) => {
      const full = (p.text && p.text.text) || "";
      const main = p.structuredFormat && p.structuredFormat.mainText ? p.structuredFormat.mainText.text : full;
      const second = p.structuredFormat && p.structuredFormat.secondaryText ? noCountry(p.structuredFormat.secondaryText.text) : "";
      return {
        label: full || [main, second].filter(Boolean).join(", "),
        name: noCountry([main, second.split(",")[0].trim()].filter((x, i, all) => x && all.indexOf(x) === i).join(", ")) || noCountry(full),
        place_id: p.placeId,
        lat: null,
        lng: null,
        province: null,
        district: null,
      };
    })
    .filter((r) => r.label);
}

// Google's full place search (Places Text Search), as in the Google Maps
// app: finds what the suggestions miss. Asked only when the suggestions (or
// the address search) found nothing, as it costs more. Results carry the point.
async function googleSearch(q) {
  const body = {
    textQuery: q,
    regionCode: "zm",
    languageCode: "en",
    pageSize: 7,
    locationRestriction: { rectangle: { low: { latitude: -18.3, longitude: 21.8 }, high: { latitude: -8.0, longitude: 33.9 } } },
  };
  const res = await placesRequest(`${PLACES}/places:searchText`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": process.env.GOOGLE_MAPS_API_KEY,
      "X-Goog-FieldMask": "places.id,places.displayName,places.formattedAddress,places.shortFormattedAddress,places.location,places.addressComponents",
    },
    body: JSON.stringify(body),
  });
  return ((res && res.places) || []).map((p) => {
    const title = p.displayName && p.displayName.text ? p.displayName.text : "";
    const address = noCountry(noPlusCode(p.formattedAddress || p.shortFormattedAddress));
    const part = (type) => ((p.addressComponents || []).find((c) => (c.types || []).includes(type)) || {}).longText || null;
    const province = provinceOfName(part("administrative_area_level_1"));
    const label = title && !address.toLowerCase().startsWith(title.toLowerCase()) ? `${title}, ${address}` : address || title;
    return {
      label: label ? `${label}, Zambia` : "",
      name: noCountry(title && address && !address.toLowerCase().startsWith(title.toLowerCase()) ? `${title}, ${address.split(",")[0].trim()}` : label),
      place_id: p.id,
      lat: p.location ? Number(p.location.latitude) : null,
      lng: p.location ? Number(p.location.longitude) : null,
      province,
      district: districtIn(province, part("administrative_area_level_2")) || districtIn(province, part("locality")),
    };
  }).filter((r, i, all) => r.label && validPoint(r) && all.findIndex((x) => x.label === r.label) === i);
}

// Where a picked Google suggestion is: { label, name, lat, lng, province,
// district } or null. Only basic fields are asked for (Google's cheapest
// Place Details tier).
async function placeDetails(id, session) {
  if (geocoderName() !== "google") return null;
  const placeId = String(id || "");
  if (!/^[A-Za-z0-9_-]{10,300}$/.test(placeId)) return null;
  const k = `place:${placeId}`;
  const hit = cached(k);
  if (hit) return hit;
  const params = new URLSearchParams({ languageCode: "en", regionCode: "zm" });
  if (goodSession(session)) params.set("sessionToken", session);
  const p = await placesRequest(`${PLACES}/places/${encodeURIComponent(placeId)}?${params}`, {
    headers: { "X-Goog-Api-Key": process.env.GOOGLE_MAPS_API_KEY, "X-Goog-FieldMask": "id,formattedAddress,shortFormattedAddress,location,addressComponents" },
  });
  if (!p || !p.location) return null;
  const part = (type) => ((p.addressComponents || []).find((c) => (c.types || []).includes(type)) || {}).longText || null;
  const province = provinceOfName(part("administrative_area_level_1"));
  const district = districtIn(province, part("administrative_area_level_2")) || districtIn(province, part("locality"));
  const out = {
    label: noPlusCode(p.formattedAddress || p.shortFormattedAddress || ""),
    name: noCountry(noPlusCode(p.shortFormattedAddress || p.formattedAddress)),
    lat: Number(p.location.latitude),
    lng: Number(p.location.longitude),
    province,
    district,
  };
  if (!validPoint(out)) return null;
  remember(k, out);
  return out;
}

// Address suggestions while typing: Google Places, ORS autocomplete, or
// Photon (which is made for it), or a normal search; near the map's pin when
// there is one.
// Shorter and shorter versions of what was typed, to find something close:
// without the plot number, without the first part ("Shop 3, Arcades, Great
// East Rd" -> "Arcades, Great East Rd"), without the first or last words
// ("Kalimba poultry farm Kasisi" -> "poultry farm Kasisi", "Kalimba poultry farm").
function shorter(q) {
  const { tries } = looser(q);
  const out = [...tries];
  const split = splitDetail(q);
  const base = split ? split.rest : q;
  if (!base.includes(",")) {
    const words = base.split(/\s+/).filter(Boolean);
    for (let i = 1; i < words.length && i <= 2; i++) out.push(words.slice(i).join(" "));
    if (words.length > 2) out.push(words.slice(0, -1).join(" "));
  }
  const letters = (t) => t.replace(/[^a-z]/gi, "").length;
  // Only words like "farm" or "road" left would match any farm or road.
  const GENERIC = new Set(["farm", "farms", "road", "rd", "street", "st", "avenue", "ave", "close", "drive", "lane", "way", "plot", "house", "area", "lodge", "school", "shop", "shops", "market", "compound", "township", "village", "poultry", "the", "of", "and", "near", "behind", "opposite", "off", "next", "to"]);
  const specific = (t) => t.toLowerCase().split(/[^a-z0-9]+/).some((w) => w.length >= 3 && !GENERIC.has(w));
  return [...new Set(out.map((t) => t.trim()))].filter((t) => letters(t) >= 4 && specific(t) && t.toLowerCase() !== q.toLowerCase()).slice(0, 5);
}

// Keeps looking until something is found (the person stopped typing and the
// quick suggestions had nothing):
//   1. Google's full place search, in the district typed in the form;
//   2. shorter versions of what was typed;
//   3. the area itself (the form's district, or the last part typed).
// What steps 2 and 3 find is marked approx: the address field keeps what was
// typed, and the pin goes to what was found, for the person to drag.
async function deepGoogle(q, area, focus, session) {
  const safe = async (fn, what) => {
    try { return await fn(); } catch (error) { warn(what, error); return []; }
  };
  const inArea = (t) => (area && !t.toLowerCase().includes(area.split(",")[0].trim().toLowerCase()) ? `${t}, ${area}` : t);
  const plot = splitDetail(q);
  const near = (rows, dropped) => rows.map((r) => ({ ...r, name: noCountry(q), approx: true, detail: dropped || null, found: noCountry(r.label) }));

  let rows = await safe(() => googleSearch(inArea(q)), "google place search");
  if (rows.length) return rows;
  const tries = shorter(q);
  for (const [i, t] of tries.entries()) {
    rows = await safe(() => googleSuggest(t, focus, session), "google suggestions");
    // The full search for the first two only (it costs more).
    if (!rows.length && i < 2) rows = await safe(() => googleSearch(inArea(t)), "google place search");
    if (rows.length) return near(rows.slice(0, 5), plot && t === plot.rest ? plot.detail : null);
  }
  const parts = q.split(",").map((x) => x.trim()).filter(Boolean);
  const where = area || (parts.length > 1 ? parts[parts.length - 1] : "");
  if (where) {
    rows = (await safe(() => mainGeocode("google", where), "google area")).filter((r) => validPoint(r)).slice(0, 1);
    if (rows.length) return near(rows.map((r) => ({ ...r, name: noCountry(r.label) })), null);
  }
  return [];
}

// deep: the person has stopped typing and the quick suggestions found
// nothing: keep looking (deepGoogle). context: the district and province from
// the form ("Chongwe, Lusaka"), to look in the right area.
async function suggest(query, focus = null, session = null, { deep = false, context = "" } = {}) {
  const q = String(query || "").trim().slice(0, 120);
  const name = geocoderName();
  if (q.length < 3 || !name) return [];
  const area = String(context || "").trim().slice(0, 120);
  const k = `suggest:${name}:${q.toLowerCase()}:${focus && validPoint(focus) ? key(focus) : ""}${deep ? `:deep:${area.toLowerCase()}` : ""}`;
  const hit = cached(k);
  if (hit) return hit;
  const exact = await precise(q, name);
  if (exact.length) {
    remember(k, exact);
    return exact;
  }
  let out = [];
  try {
    if (name === "ors") {
      const params = { api_key: process.env.ORS_API_KEY, text: q, "boundary.country": "ZM", size: "7" };
      if (focus && validPoint(focus)) Object.assign(params, { "focus.point.lat": String(focus.lat), "focus.point.lon": String(focus.lng) });
      const body = await request(`${ORS_BASE}/pelias/v1/autocomplete?${new URLSearchParams(params)}`);
      out = ((body && body.features) || []).map((f) => {
        const p = f.properties || {};
        const province = provinceOfName(p.region);
        return {
          label: p.label,
          name: [p.name, p.locality && p.locality !== p.name ? p.locality : null].filter(Boolean).join(", ") || p.label,
          lng: f.geometry.coordinates[0],
          lat: f.geometry.coordinates[1],
          province,
          district: districtIn(province, p.county),
        };
      }).filter((r) => r.label && validPoint(r));
    } else if (name === "google") {
      try {
        out = await googleSuggest(q, focus, session);
      } catch (error) {
        // Places not enabled for the key, quota reached...: OpenStreetMap's
        // search made for typing (near the map's pin), then a normal search.
        warn("google suggestions", error);
        if (!backupOff()) out = await backup(q, { limit: 7, focus });
        if (!out.length) out = await geocode(q);
      }
      if (!out.length && deep) out = await deepGoogle(q, area, focus, session);
    } else if (name !== "photon") {
      out = await geocode(q);
    }
  } catch (error) {
    if (!fallbackOn()) throw error;
    warn(name, error);
  }
  if (!out.length && fallbackOn()) out = await backup(q, { limit: 7, focus });
  // "Plot 5 Kabulonga Road": suggest the street, keeping the plot in the name
  // so the address field keeps it.
  // (The deep search has already tried the street without the plot.)
  if (!out.length && !(backupDown && name === "photon") && !(deep && name === "google")) {
    const split = splitDetail(q);
    if (split) out = (await suggest(split.rest, focus, session, { deep, context: area })).map((r) => (r.approx ? r : { ...r, name: `${split.detail}, ${r.name}`, approx: true, detail: split.detail }));
  }
  out = markPlot(out, plotOf(q));
  if (out.length) remember(k, out);
  return out;
}

// What is at a point (where the pin is): the road and area, for the line
// under the map, and to fill an empty address after "Use My Current Location".
// -> { label, road, area, district, province } or null. Never throws.
async function reverse(point) {
  const google = geocoderName() === "google";
  if (!validPoint(point) || (!google && !fallbackOn())) return null;
  const lat = Number(point.lat);
  const lng = Number(point.lng);
  const k = `rev:${google ? "g:" : ""}${lat.toFixed(4)},${lng.toFixed(4)}`;
  const hit = cached(k);
  if (hit !== undefined && hit !== null) return hit;
  const tidy = ({ road, house, area, town, county, state }) => {
    const province = provinceOfName(state);
    const district = districtIn(province, county) || districtIn(province, town);
    const parts = [house && road ? `${house} ${road}` : road, area && area !== road ? area : null, town && town !== area ? town : district].filter(Boolean);
    return parts.length ? { label: [...new Set(parts)].join(", "), road: road || null, area: area || null, district, province } : null;
  };
  let out = null;
  let failed = false;
  if (google) {
    // Google Geocoding, the most precise result first (a street address, a
    // road, then the area).
    try {
      const body = await request(`https://maps.googleapis.com/maps/api/geocode/json?${new URLSearchParams({ latlng: `${lat},${lng}`, language: "en", key: process.env.GOOGLE_MAPS_API_KEY })}`);
      if (body && body.status && !["OK", "ZERO_RESULTS"].includes(body.status)) throw new RoutingError(`Google Geocoding: ${body.status}${body.error_message ? ` (${body.error_message})` : ""}`);
      const results = (body && body.results) || [];
      const all = (type) => {
        for (const r of results) {
          const c = (r.address_components || []).find((x) => (x.types || []).includes(type));
          if (c) return c.long_name;
        }
        return null;
      };
      // "Unnamed Road" and plus codes ("XX7C+2F") aren't useful as an address.
      const road = all("route");
      out = tidy({
        road: road && !/^unnamed/i.test(road) ? road : null,
        house: all("street_number"),
        area: all("sublocality") || all("sublocality_level_1") || all("neighborhood"),
        town: all("locality") || all("postal_town"),
        county: all("administrative_area_level_2"),
        state: all("administrative_area_level_1"),
      });
    } catch (error) {
      failed = true;
      warn("google reverse", error, "backup");
    }
    if (out) remember(k, out);
    if (out || !rescueOn("google", failed)) return out;
  }
  try {
    const base = String(process.env.PHOTON_URL || "https://photon.komoot.io").replace(/\/+$/, "");
    const body = await requestOnce(`${base}/reverse?${new URLSearchParams({ lat: String(lat), lon: String(lng), lang: "en", limit: "1" })}`, { timeout: BACKUP_TIMEOUT_MS, headers: { "User-Agent": UA, Accept: "application/json" } });
    const f = body && body.features && body.features[0];
    if (f) {
      const pr = f.properties || {};
      const road = pr.street || (pr.osm_key === "highway" ? pr.name : null);
      out = tidy({ road, house: pr.housenumber, area: pr.district || pr.locality || (road ? null : pr.name), town: pr.city, county: pr.county, state: pr.state });
    }
  } catch (error) {
    warn("Photon reverse", error, "backup");
  }
  if (!out) {
    try {
      const base = String(process.env.OSM_SEARCH_URL || "https://nominatim.openstreetmap.org").replace(/\/+$/, "");
      const body = await requestOnce(`${base}/reverse?${new URLSearchParams({ lat: String(lat), lon: String(lng), format: "jsonv2", zoom: "18", addressdetails: "1" })}`, { timeout: BACKUP_TIMEOUT_MS, headers: { "User-Agent": UA, Accept: "application/json" } });
      const a = (body && body.address) || {};
      out = tidy({ road: a.road, house: a.house_number, area: a.suburb || a.neighbourhood || a.quarter || a.village || a.hamlet, town: a.city || a.town, county: a.county || a.state_district, state: a.state || a.province });
    } catch (error) {
      warn("OpenStreetMap reverse", error, "backup");
    }
  }
  if (out) remember(k, out);
  return out;
}

module.exports = { provider, enabled, problem, route, matrix, fastest, estimateKm, RoutingError, decodePolyline, validPoint, geocode, geocoderName, fallbackOn, suggest, placeDetails, googleSuggest, googleSearch, photon, osmSearch, reverse, splitDetail };
