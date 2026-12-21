// Transport in the browser, shared by the checkout, the buyer and seller
// accounts, the transport provider dashboard and the admin pages:
//   maps (pick a point, follow a delivery), the delivery's status and
//   progress, each party's photos and quantities, the history, star ratings.
// Needs main.js (escapeHtml, apiRequest), icons.js (uiIcon) and, for maps,
// /vendor/leaflet-1.9.4/leaflet.js + leaflet.css.

// From acceptance to delivery the provider's phone shares its position.
const TR_MOVING = ["provider_accepted", "vehicle_selected", "awaiting_collection", "collection_submitted", "collection_confirmed", "in_transit", "arrived"];
const TR_PILL = { unpaid: "so-off", pending: "so-open", accepted: "so-act", active: "so-act", completed: "so-done", disputed: "tr-pill-alert", closed: "so-off" };
function trPill(d, large = false) {
  return `<span class="so-pill ${TR_PILL[d.group] || "so-off"}${large ? " so-pill-lg" : ""}">${escapeHtml(d.status_label || d.status)}</span>`;
}
const trRef = (id) => `TR-${1000 + Number(id)}`;
const trWhen = (v) => (v ? new Date(v).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
const trKm = (km) => (km === null || km === undefined ? "-" : `${Number(km).toLocaleString("en-GB", { maximumFractionDigits: 1 })} km`);
function trDuration(min) {
  if (min === null || min === undefined || min === "") return "";
  if (Number(min) < 1) return "under 1 min";
  const h = Math.floor(min / 60);
  return h ? `${h} h ${String(min % 60).padStart(2, "0")} min` : `${min} min`;
}

// ------------------------------------------------------------- progress
// Paid → Provider assigned → Collected → On the way → Delivered → Confirmed
const TR_STEPS = ["Paid", "Provider assigned", "Collected", "On the way", "Delivered", "Confirmed"];
const TR_STAGE_OF = {
  pending_payment: [-1, 0], payment_confirmed: [0, 1], awaiting_provider: [0, 1], awaiting_reassignment: [0, 1],
  provider_accepted: [1, 2], vehicle_selected: [1, 2], awaiting_collection: [1, 2], collection_submitted: [1, 2],
  collection_confirmed: [2, 3], in_transit: [2, 3], arrived: [3, 4], delivery_submitted: [3, 4],
  awaiting_confirmation: [4, 5], completed: [5, -1], disputed: [4, 5],
};
function trProgressHtml(status) {
  const closed = ["cancelled", "refund_pending", "refunded"].includes(status);
  const [done, now] = TR_STAGE_OF[status] || [-1, -1];
  const mark = { done: "✓", fail: "!", now: "…" };
  return `<ol class="tx-path tr-path" aria-label="Delivery progress">${TR_STEPS.map((label, i) => {
    const st = closed ? (i <= done ? "done" : "todo") : i <= done ? "done" : i === now ? (status === "disputed" ? "fail" : "now") : "todo";
    return `<li class="tx-step is-${st}"><span class="tx-dot">${mark[st] || i + 1}</span><span class="tx-step-label">${label}</span></li>`;
  }).join("")}</ol>`;
}

// --------------------------------------------------------------- maps
let trMapCfg = null;
async function trMapConfig() {
  if (!trMapCfg) {
    try {
      trMapCfg = (await apiRequest("/api/map-config")).data;
    } catch {
      trMapCfg = { google: null };
    }
  }
  return trMapCfg;
}
// Google Geolocation API: an approximate position (from the internet
// connection and the Wi-Fi networks Google knows), for when the device
// can't give one (location refused, switched off, or no fix in time).
// Uses the browser map key, which needs "Geolocation API" allowed on it in
// Google Cloud. Only a position inside Zambia is used. -> { lat, lng, acc } or null.
const TR_ZAMBIA_BOUNDS = { south: -18.2, north: -8.1, west: 21.9, east: 33.8 };
async function trApproxLocation() {
  const cfg = await trMapConfig();
  const key = cfg.google && cfg.google.key;
  if (!key) return null;
  try {
    const r = await fetch(`https://www.googleapis.com/geolocation/v1/geolocate?key=${encodeURIComponent(key)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ considerIp: true }),
    });
    if (!r.ok) return null;
    const d = await r.json();
    const lat = d && d.location && Number(d.location.lat);
    const lng = d && d.location && Number(d.location.lng);
    const b = TR_ZAMBIA_BOUNDS;
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < b.south || lat > b.north || lng < b.west || lng > b.east) return null;
    return { lat, lng, acc: Math.max(Number(d.accuracy) || 5000, 100), n: 1, approx: true };
  } catch {
    return null;
  }
}

const ZAMBIA_CENTER = [-13.4, 27.8];
const TR_START_CENTER = [-15.4167, 28.2833]; // Lusaka

async function trBaseMap(el, { center = ZAMBIA_CENTER, zoom = 6, scroll = false } = {}) {
  const cfg = await trMapConfig();
  if (!window.L) {
    el.innerHTML = `<p class="tr-map-off">The map couldn't load.</p>`;
    return null;
  }
  const map = L.map(el, { scrollWheelZoom: scroll, attributionControl: true });
  // Only the map data's credit (required by Google); no "Leaflet" credit
  // for the map library (its licence doesn't ask for one).
  map.attributionControl.setPrefix(false);
  map.setView(center, zoom);
  // Google's map couldn't load: say so on the map (the pin still works).
  const noMap = () => {
    const note = L.control({ position: "topright" });
    note.onAdd = () => {
      const d = L.DomUtil.create("div", "tr-map-note");
      d.textContent = "The map couldn't load. Refresh the page to try again.";
      return d;
    };
    note.addTo(map);
  };
  if (cfg.google && cfg.google.key) trGoogleBase(map, cfg.google.key, noMap);
  else noMap();
  // Maps inside views that were hidden while building need a size check,
  // and so does any map whose box changes size later (layout, rotation).
  setTimeout(() => map.invalidateSize(), 60);
  if (window.ResizeObserver) {
    let seen = "";
    new ResizeObserver(() => {
      const size = `${el.offsetWidth}x${el.offsetHeight}`;
      if (el.offsetWidth && size !== seen) { seen = size; map.invalidateSize({ animate: false }); }
    }).observe(el);
  }
  return map;
}

// Google's map (Map Tiles API), with a Map / Satellite switch. Each map type
// needs a session from Google; one is kept in this browser for up to a day
// (Google's last about two weeks) so pages don't ask for a new one each
// time. Google's rules: its logo at the bottom left and the copyright line
// for what is in view. If Google's map can't load (key, quota, network),
// fallback() says so on the map.
const trGoogleSessions = {};
const trHiDpi = () => (window.devicePixelRatio || 1) > 1.5;
function trGoogleSession(key, type, { fresh = false } = {}) {
  const store = `frontier.gmt.${type}.${trHiDpi() ? 2 : 1}`;
  const tag = key.slice(-8);
  if (fresh) {
    delete trGoogleSessions[store];
    try { localStorage.removeItem(store); } catch { /* storage off */ }
  }
  if (!trGoogleSessions[store]) {
    trGoogleSessions[store] = (async () => {
      try {
        const saved = JSON.parse(localStorage.getItem(store) || "null");
        if (saved && saved.tag === tag && saved.until > Date.now() && saved.session) return saved.session;
      } catch { /* storage off */ }
      const res = await fetch(`https://tile.googleapis.com/v1/createSession?key=${encodeURIComponent(key)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mapType: type,
          language: "en-GB",
          region: "ZM",
          // Satellite with road names and places on top.
          ...(type === "satellite" ? { layerTypes: ["layerRoadmap"] } : {}),
          ...(trHiDpi() ? { scale: "scaleFactor2x", highDpi: true } : {}),
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body || !body.session) throw new Error((body && body.error && body.error.message) || `Google map: HTTP ${res.status}`);
      const until = Math.min(Number(body.expiry) * 1000 - 3600000, Date.now() + 24 * 3600000);
      try { localStorage.setItem(store, JSON.stringify({ tag, session: body.session, until })); } catch { /* storage off */ }
      return body.session;
    })();
    trGoogleSessions[store].catch(() => { delete trGoogleSessions[store]; });
  }
  return trGoogleSessions[store];
}

function trGoogleBase(map, key, fallback) {
  let type = "roadmap";
  try { if (localStorage.getItem("frontier.mapType") === "satellite") type = "satellite"; } catch { /* storage off */ }
  let layer = null;
  let session = null;
  let gaveUp = false;
  let attr = "";
  const setCopyright = (text) => {
    if (attr) map.attributionControl.removeAttribution(attr);
    attr = text ? escapeHtml(text) : "";
    if (attr) map.attributionControl.addAttribution(attr);
  };
  const logo = L.control({ position: "bottomleft" });
  logo.onAdd = () => {
    const box = L.DomUtil.create("div", "tr-google-logo");
    box.innerHTML = `<img alt="Google" width="66" height="26">`;
    return box;
  };
  const switcher = L.control({ position: "topright" });
  switcher.onAdd = () => {
    const bar = L.DomUtil.create("div", "tr-maptype");
    bar.innerHTML = `<button type="button" data-t="roadmap">Map</button><button type="button" data-t="satellite">Satellite</button>`;
    L.DomEvent.disableClickPropagation(bar);
    L.DomEvent.disableScrollPropagation(bar);
    bar.addEventListener("click", (e) => {
      const b = e.target.closest("[data-t]");
      if (!b || b.dataset.t === type) return;
      try { localStorage.setItem("frontier.mapType", b.dataset.t); } catch { /* storage off */ }
      show(b.dataset.t);
    });
    return bar;
  };
  logo.addTo(map);
  switcher.addTo(map);
  const paint = () => {
    const img = logo.getContainer().querySelector("img");
    img.src = type === "satellite" ? "/images/google/google-white.png" : "/images/google/google-colour.png";
    switcher.getContainer().querySelectorAll("[data-t]").forEach((b) => {
      b.classList.toggle("is-on", b.dataset.t === type);
      b.setAttribute("aria-pressed", String(b.dataset.t === type));
    });
  };
  const giveUp = (why) => {
    if (gaveUp) return;
    gaveUp = true;
    if (window.console) console.warn(`Google map unavailable: ${why}`);
    if (layer) layer.remove();
    logo.remove();
    switcher.remove();
    setCopyright("");
    fallback();
  };
  // The copyright line for the area in view, from Google, once the map settles.
  let copyrightTimer = null;
  const refreshCopyright = () => {
    clearTimeout(copyrightTimer);
    copyrightTimer = setTimeout(async () => {
      if (!session || gaveUp) return;
      const b = map.getBounds();
      const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
      const params = new URLSearchParams({
        session, key, zoom: String(Math.round(map.getZoom())),
        north: clamp(b.getNorth(), -90, 90), south: clamp(b.getSouth(), -90, 90),
        east: clamp(b.getEast(), -180, 180), west: clamp(b.getWest(), -180, 180),
      });
      try {
        const res = await fetch(`https://tile.googleapis.com/tile/v1/viewport?${params}`);
        if (res.ok) {
          const body = await res.json();
          if (!gaveUp) setCopyright(body.copyright || "Map data ©Google");
        }
      } catch { /* keep the last line */ }
    }, 600);
  };
  map.on("moveend", refreshCopyright);
  const show = async (t, fresh = false) => {
    let s;
    try { s = await trGoogleSession(key, t, { fresh }); } catch (error) { return giveUp(error.message); }
    if (gaveUp) return;
    type = t;
    session = s;
    const next = L.tileLayer(`https://tile.googleapis.com/v1/2dtiles/{z}/{x}/{y}?session=${encodeURIComponent(s)}&key=${encodeURIComponent(key)}`, {
      maxZoom: 21,
      // Satellite photos stop at about this level in most of Zambia; closer
      // in, the last photo is enlarged rather than showing blank squares.
      maxNativeZoom: t === "satellite" ? 19 : 21,
    });
    let loaded = 0;
    let failed = 0;
    next.on("tileload", () => { loaded += 1; });
    next.on("tileerror", () => {
      if (loaded || layer !== next) return;
      failed += 1;
      if (failed === 4) {
        // A saved session may have expired: try once with a new one.
        if (!fresh) show(t, true);
        else giveUp("map tiles refused");
      }
    });
    next.addTo(map);
    if (layer) layer.remove();
    layer = next;
    if (!attr) setCopyright("Map data ©Google");
    paint();
    refreshCopyright();
  };
  show(type);
}

// Map markers. "finish" is a chequered flag on a pole planted at the
// delivery point (the pole's foot); "pickup" a location pin with its tip on
// the pickup point; the others are round dots.
let trFlagSeq = 0;
function trFlag(kind) {
  const id = `trchk${++trFlagSeq}`;
  const cloth = "M6 4C12 1.5 17 7 27 4V17C17 20 12 14.5 6 17Z";
  const fill = kind === "finish"
    ? `<defs><pattern id="${id}" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#fff"/><rect width="3" height="3" fill="#111827"/><rect x="3" y="3" width="3" height="3" fill="#111827"/></pattern></defs><path d="${cloth}" fill="url(#${id})" stroke="#111827" stroke-width="1"/>`
    : `<path d="${cloth}" fill="#16a34a" stroke="#fff" stroke-width="1.2"/>`;
  return `<svg class="tr-mapflag" viewBox="0 0 30 36" width="30" height="36" aria-hidden="true"><ellipse cx="5" cy="34" rx="4.5" ry="1.8" fill="rgba(0,0,0,.28)"/><line x1="5" y1="34" x2="5" y2="3.5" stroke="#1f2937" stroke-width="2.4" stroke-linecap="round"/>${fill}<circle cx="5" cy="3" r="2.1" fill="#1f2937"/></svg>`;
}
// The pickup point: a location pin, its tip on the point.
function trLocationPin() {
  return `<svg class="tr-mapflag" viewBox="0 0 28 38" width="28" height="38" aria-hidden="true"><ellipse cx="14" cy="36" rx="5" ry="1.8" fill="rgba(0,0,0,.28)"/><path d="M14 35.5C14 35.5 3 22.5 3 13.5a11 11 0 0 1 22 0c0 9-11 22-11 22Z" fill="#16a34a" stroke="#fff" stroke-width="1.6"/><circle cx="14" cy="13.5" r="4.6" fill="#fff"/></svg>`;
}
function trPin(kind, title = "") {
  if (kind === "pickup") {
    return L.divIcon({ className: "tr-flag-icon", html: `<span title="${escapeHtml(title)}">${trLocationPin()}</span>`, iconSize: [28, 38], iconAnchor: [14, 36], tooltipAnchor: [0, -30] });
  }
  if (kind === "start" || kind === "finish") {
    return L.divIcon({ className: "tr-flag-icon", html: `<span title="${escapeHtml(title)}">${trFlag(kind)}</span>`, iconSize: [30, 36], iconAnchor: [5, 34], tooltipAnchor: [12, -26] });
  }
  return L.divIcon({ className: "", html: `<span class="tr-pin tr-pin-${kind}" title="${escapeHtml(title)}"></span>`, iconSize: [22, 22], iconAnchor: [11, 11] });
}
// A point being chosen on a map: the delivery point is the finish flag;
// others (a pickup point, an operating location) a dot.
const trPickerPin = (kind) => (kind === "dest" ? "finish" : kind);

// Transport providers on a map: a round vehicle badge, coloured by state
// (available, busy, off, or "live" for the position on a delivery).
function trFleetIcon(state = "available", title = "") {
  return L.divIcon({
    className: "",
    html: `<span class="tr-fleet-pin is-${state}" title="${escapeHtml(title)}">${uiIcon("truck")}</span>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    tooltipAnchor: [0, -14],
  });
}

// The checkout map: transport providers available near the delivery point
// (approximate spots, no names). Returns { refresh(point) }; onCount(n) is
// told how many are shown.
function trNearbyFleet(map, { onCount } = {}) {
  const layer = L.layerGroup().addTo(map);
  let timer = null;
  let seq = 0;
  let lastKey = "";
  return {
    refresh(point) {
      clearTimeout(timer);
      if (!point) { layer.clearLayers(); if (onCount) onCount(0); return; }
      const k = `${point.lat.toFixed(2)},${point.lng.toFixed(2)}`;
      if (k === lastKey) return;
      timer = setTimeout(async () => {
        const mine = ++seq;
        let list = [];
        try { list = (await apiRequest(`/api/checkout/transporters?${new URLSearchParams({ lat: point.lat, lng: point.lng })}`)).data || []; } catch { return; }
        if (mine !== seq) return;
        lastKey = k;
        layer.clearLayers();
        list.forEach((t) => {
          L.marker([t.lat, t.lng], { icon: trFleetIcon("available"), interactive: true, keyboard: false, zIndexOffset: -100 })
            .bindTooltip(`Transporter available: ${escapeHtml((t.size_labels || []).join(", "))}`, { direction: "top" })
            .addTo(layer);
        });
        if (onCount) onCount(list.length);
      }, 600);
    },
    // Zooms out to show the delivery point and the nearest transporters.
    show(point) {
      const near = layer.getLayers().map((m) => m.getLatLng())
        .sort((a, b) => map.distance(a, point) - map.distance(b, point)).slice(0, 5);
      if (!near.length) return;
      map.fitBounds([[point.lat, point.lng], ...near.map((ll) => [ll.lat, ll.lng])], { padding: [36, 36], maxZoom: 14 });
    },
  };
}

// A map to choose a point (delivery point, pickup point, operating location).
// opts: { lat, lng, label, search: true|false, onChange(point) }
// Returns { get() -> {lat, lng} | null, set(lat, lng) }.
async function trPointPicker(holder, opts = {}) {
  // The address fields give place suggestions, so the map has no search box
  // of its own unless a page asks for one (opts.search).
  holder.innerHTML = `
    <div class="tr-picker">
      ${opts.search ? `<div class="tr-picker-tools"><div class="tr-search"><input type="search" class="field-input !py-2 !text-sm" placeholder="Search a place, e.g. Kabulonga, Lusaka" data-search aria-label="Search a place"><ul class="tr-search-list" data-results hidden></ul></div></div>` : ""}
      <div class="tr-map" data-map></div>
      <p class="tr-picker-hint" data-hint hidden></p>
    </div>`;
  // No point yet: open on Lusaka, at city level (the province and district
  // fields move it to the right area as they're filled in).
  const map = await trBaseMap(holder.querySelector("[data-map]"), { center: opts.lat ? [opts.lat, opts.lng] : TR_START_CENTER, zoom: opts.lat ? 15 : 12 });
  let marker = null;
  let point = opts.lat ? { lat: Number(opts.lat), lng: Number(opts.lng) } : null;
  // The line under the map: only for something to act on (address not
  // found, location only rough, plot not on the map); otherwise hidden.
  const hint = holder.querySelector("[data-hint]");
  const say = (text, warn = false) => { hint.textContent = text; hint.classList.toggle("tr-hint-warn", warn); hint.hidden = !warn; };
  // What is under the pin (road and area), looked up once the pin settles.
  // Tells everyone on the page (the address fields fill an empty address
  // from it after "Use My Current Location").
  let nearTimer = null;
  let nearSeq = 0;
  const lookNear = (source) => {
    clearTimeout(nearTimer);
    const at = point;
    nearTimer = setTimeout(async () => {
      const mine = ++nearSeq;
      let place = null;
      try { place = (await apiRequest(`/api/geocode/reverse?${new URLSearchParams({ lat: at.lat, lng: at.lng })}`)).data; } catch { place = null; }
      if (mine !== nearSeq || point !== at) return;
      if (place) holder.dispatchEvent(new CustomEvent("tr-pin-near", { bubbles: true, detail: { place, source } }));
    }, 500);
  };
  // Where the pin came from last: the person's own placing (their location,
  // a drag, a tap close in, or a point saved before) isn't moved by typing.
  let placedBy = point ? "start" : null;
  // Set while "Use my location" is still listening; a drag or tap stops it.
  let stopLocating = null;
  const set = (lat, lng, { pan = true, zoom = null, source = "set", quiet = false } = {}) => {
    point = { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6 };
    placedBy = source;
    if (!map) return;
    if (!marker) {
      marker = L.marker([point.lat, point.lng], { draggable: true, autoPan: true, icon: trPin(trPickerPin(opts.kind || "dest"), opts.label) }).addTo(map);
      marker.on("dragstart", () => { if (stopLocating) stopLocating(); });
      marker.on("dragend", () => { const p = marker.getLatLng(); clearAccuracy(); set(p.lat, p.lng, { pan: false, source: "drag" }); });
    } else marker.setLatLng([point.lat, point.lng]);
    if (pan) map.setView([point.lat, point.lng], zoom || Math.max(map.getZoom(), 15));
    if (!quiet) say(`Pin at ${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}.`);
    else hint.hidden = !hint.classList.contains("tr-hint-warn");
    lookNear(source);
    if (opts.onChange) opts.onChange(point);
  };
  if (map) {
    if (point) set(point.lat, point.lng, { pan: false, quiet: true, source: "start" });
    // A tap far out (the whole country showing) zooms in on that spot so the
    // pin can be put on the right street; closer in, it places the pin there.
    map.on("click", (e) => {
      const z = map.getZoom();
      if (stopLocating) stopLocating();
      set(e.latlng.lat, e.latlng.lng, { pan: z < 13, zoom: z < 10 ? 13 : z < 13 ? 16 : null, source: z < 13 ? "tap-far" : "tap" });
    });
    const Locate = L.Control.extend({
      options: { position: "topleft" },
      onAdd() {
        // A big labelled button: all of it can be tapped (no frame around it).
        const bar = L.DomUtil.create("div", "tr-locate");
        bar.innerHTML = `<button type="button" data-locate title="Go to my current location" aria-label="Go to my current location">${uiIcon("location")}<span>My location</span></button>`;
        L.DomEvent.disableClickPropagation(bar);
        return bar;
      },
    });
    // Above the + / − buttons (first in the top-left corner).
    const locateCtl = new Locate();
    map.addControl(locateCtl);
    const box = locateCtl.getContainer();
    if (box && box.parentNode) box.parentNode.prepend(box);
  }
  // "Use my location": listens for a few seconds and keeps the device's most
  // accurate fix (phones improve as GPS locks on), shows how accurate it is,
  // and explains what to do when it fails or is only approximate.
  let accuracyCircle = null;
  const clearAccuracy = () => { if (accuracyCircle) { accuracyCircle.remove(); accuracyCircle = null; } say(hint.textContent); };
  if (map) map.on("click", clearAccuracy);
  const describe = (m) => (m < 1000 ? `about ${Math.max(5, Math.round(m / 5) * 5)} m` : `about ${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`);
  const phone = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || "");
  let lastZoomTier = null;
  // fix: { lat, lng, acc }. The map zooms only when the accuracy moves to
  // another level (rough -> street -> exact), so it doesn't jump with every reading.
  const showFix = (fix, final) => {
    const acc = fix.acc;
    const tier = acc <= 150 ? 18 : acc <= 1500 ? 15 : acc <= 8000 ? 13 : 11;
    set(fix.lat, fix.lng, { pan: tier !== lastZoomTier || final, zoom: tier, source: "locate", quiet: true });
    lastZoomTier = tier;
    if (map) {
      if (accuracyCircle) accuracyCircle.setLatLng([fix.lat, fix.lng]).setRadius(acc);
      else accuracyCircle = L.circle([fix.lat, fix.lng], { radius: acc, color: "#2563eb", weight: 1, fillOpacity: 0.08, interactive: false }).addTo(map);
    }
    const rough = acc > 100;
    const help = phone
      ? "Turn on location and Precise Location for your browser in your phone's settings, step outside or near a window, then try again, or drag the pin to the exact spot."
      : "Computers estimate it from the internet connection. Use your phone for an exact location, or drag the pin to the exact spot.";
    say(acc > 1000
      ? `Your device only knows roughly where you are (within ${describe(acc)})${final ? "" : ", still trying…"}. ${help}`
      : rough
        ? `Your location is approximate (within ${describe(acc)})${final ? `. ${help}` : ", improving…"}`
        : `Pin placed at your location (accurate to ±${Math.round(acc)} m)${final ? "" : ", improving…"}. Drag it if needed.`, rough);
  };
  // Several good readings averaged, the more precise ones counting more
  // (GPS wanders a few metres from reading to reading).
  const blend = (fixes) => {
    const best = Math.min(...fixes.map((f) => f.acc));
    const good = fixes.filter((f) => f.acc <= Math.max(best * 1.5, best + 5)).slice(-6);
    let w = 0;
    let lat = 0;
    let lng = 0;
    good.forEach((f) => { const k = 1 / (f.acc * f.acc); w += k; lat += f.lat * k; lng += f.lng * k; });
    return { lat: lat / w, lng: lng / w, acc: best, n: good.length };
  };
  // No position from the device: put the pin in the approximate area from
  // Google (if it can tell), else explain why.
  const fallBack = async (why) => {
    const approx = await trApproxLocation();
    if (approx && !["drag", "tap"].includes(placedBy)) {
      lastZoomTier = null;
      showFix(approx, true);
      showNotification("We couldn't get your exact position, so the pin is in your approximate area. Drag it to the exact spot.", "warning");
      return;
    }
    showNotification(why, "error");
  };
  const locate = (btn) => {
    if (!window.isSecureContext) return fallBack("Your location can only be used on the secure (https) address of the site. Place the pin on the map instead.");
    if (!navigator.geolocation) return fallBack("This browser can't share your location. Place the pin on the map instead.");
    const label = btn.innerHTML;
    btn.disabled = true;
    const wide = "locateBtn" in btn.dataset;
    btn.innerHTML = wide ? `<span class="btn-spinner"></span><span>Finding Your Location…</span>` : `<span class="btn-spinner"></span><span>Locating…</span>`;
    if (!wide) btn.setAttribute("aria-label", "Finding your location…");
    const fixes = [];
    let unavailable = false;
    let done = false;
    let watch = null;
    lastZoomTier = null;
    const started = Date.now();
    const current = () => (fixes.length ? blend(fixes) : null);
    // keep: false when the person moved the pin themselves meanwhile.
    const finish = (keep = true) => {
      if (done) return;
      done = true;
      stopLocating = null;
      if (watch !== null) navigator.geolocation.clearWatch(watch);
      btn.disabled = false;
      btn.innerHTML = label;
      if (!wide) btn.setAttribute("aria-label", "Go to my current location");
      const fix = current();
      if (fix && keep) showFix(fix, true);
    };
    stopLocating = () => finish(false);
    // Good enough yet? Checked with each reading and every second (a still
    // phone may not send new readings).
    const check = () => {
      const fix = current();
      if (!fix || done) return;
      const t = Date.now() - started;
      if ((fix.acc <= 10 && fix.n >= 3) || (fix.acc <= 20 && t > 10000) || (fix.acc <= 35 && t > 20000)) finish();
    };
    const ticker = setInterval(() => { if (done) clearInterval(ticker); else check(); }, 1000);
    // Phones first give a rough position from the mobile network, then GPS
    // once it locks on (it can take 20 seconds or more); fresh readings only
    // (maximumAge 0). It stops once the position is exact
    // (10 m, from a few readings), or good enough after a while (20 m after
    // 10 s, 35 m after 20 s), and at the latest after 45 s.
    watch = navigator.geolocation.watchPosition(
      (pos) => {
        if (done) return;
        const acc = Number(pos.coords.accuracy) || 9999;
        fixes.push({ lat: pos.coords.latitude, lng: pos.coords.longitude, acc, at: pos.timestamp || Date.now() });
        showFix(current(), false);
        check();
      },
      (err) => {
        if (done) return;
        // "Position unavailable" / "timeout" can come between readings while
        // GPS locks on: keep listening (the 45 s limit still ends it). Only a
        // refusal (or nothing at all yet on a timeout) stops it here.
        if (err.code === 2 && !fixes.length) unavailable = true;
        if (err.code !== 1 && (fixes.length || err.code === 2)) return;
        if (fixes.length) return finish();
        finish();
        const why = {
          1: "Location is blocked for this site. Allow it in your browser (tap the lock or settings icon next to the address), then try again.",
          2: "Your device couldn't work out where it is. Turn on location (GPS) in your phone's settings, or place the pin on the map.",
          3: "Finding your location took too long. Step outside or near a window and try again, or place the pin on the map.",
        }[err.code] || "We couldn't get your location. Place the pin on the map instead.";
        fallBack(why);
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 45000 },
    );
    const noFix = () => {
      finish();
      fallBack(phone
        ? "Your phone couldn't work out where it is. Turn on location (GPS) and Precise Location for your browser, then try again, or place the pin on the map."
        : "This device couldn't work out where it is. Use your phone, or place the pin on the map.");
    };
    // Nothing at all after 15 s with the device saying it can't tell: stop.
    setTimeout(() => { if (!done && !fixes.length && unavailable) noFix(); }, 15000);
    setTimeout(() => {
      if (done) return;
      if (fixes.length) finish();
      else noFix();
    }, 45000);
  };
  holder.querySelector("[data-locate]")?.addEventListener("click", (e) => locate(e.currentTarget));
  const search = holder.querySelector("[data-search]");
  if (search) {
    const list = holder.querySelector("[data-results]");
    let timer = null;
    search.addEventListener("input", () => {
      clearTimeout(timer);
      const q = search.value.trim();
      if (q.length < 3) { list.hidden = true; return; }
      timer = setTimeout(async () => {
        let found = [];
        try { found = (await apiRequest(`/api/geocode?q=${encodeURIComponent(q)}`)).data; } catch { found = []; }
        if (!found.length) { list.hidden = true; list.innerHTML = ""; return; }
        list.innerHTML = found.map((r, i) => `<li><button type="button" data-i="${i}">${escapeHtml(r.label)}</button></li>`).join("");
        list.hidden = false;
        list.querySelectorAll("[data-i]").forEach((b) => b.addEventListener("click", () => {
          const r = found[Number(b.dataset.i)];
          list.hidden = true;
          search.value = r.label;
          set(r.lat, r.lng, { zoom: 16 });
        }));
      }, 350);
    });
    search.addEventListener("keydown", (e) => { if (e.key === "Enter") e.preventDefault(); });
  }
  return {
    get: () => point,
    // The pin is where the person put it (not just found from an address).
    placedByPerson: () => ["start", "locate", "drag", "tap"].includes(placedBy),
    // opts: { zoom, source }; the map moves to the point.
    set: (lat, lng, o = {}) => set(lat, lng, { ...o, quiet: Boolean(o.quiet) }),
    map,
    // A note under the map (e.g. where the pin came from); warn: highlighted.
    note(text, warn = false) { say(text, warn); },
  };
}

// Following a delivery: pickup, destination, the planned road route, the
// GPS trail and the last position (all from real data; nothing is drawn
// that wasn't recorded). Returns { addPoint(p), setTrail(list), fit() }.
async function trTrackingMap(holder, d, { trail = [] } = {}) {
  holder.innerHTML = `<div class="tr-map tr-map-track" data-map></div><p class="tr-map-note" data-note></p>`;
  const map = await trBaseMap(holder.querySelector("[data-map]"));
  const note = holder.querySelector("[data-note]");
  if (!map) return { addPoint() {}, setTrail() {}, setLive() {}, fit() {} };
  const bounds = [];
  const p = d.pickup && d.pickup.lat ? [d.pickup.lat, d.pickup.lng] : null;
  const q = d.destination && d.destination.lat ? [d.destination.lat, d.destination.lng] : null;
  if (p) { L.marker(p, { icon: trPin("pickup", "Pickup") }).addTo(map).bindTooltip("Pickup"); bounds.push(p); }
  if (q) { L.marker(q, { icon: trPin("finish", "Delivery point") }).addTo(map).bindTooltip("Delivery point (finish)"); bounds.push(q); }
  // The planned route (pickup to delivery point) stays faint underneath; the
  // live route on top is the fastest way from where the provider is now to
  // where they're going next, recalculated as they go (setLive).
  if (d.tracking && d.tracking.route && d.tracking.route.length > 1) {
    L.polyline(d.tracking.route, { color: "#64748b", weight: 4, opacity: 0.45, dashArray: "6 8", interactive: false }).addTo(map);
    d.tracking.route.forEach((pt) => bounds.push(pt));
  }
  // The route given up at the last recalculation: red, dashed, under the new one.
  const oldLine = L.polyline([], { color: "#dc2626", weight: 5, opacity: 0.75, dashArray: "8 8" }).addTo(map);
  const liveCasing = L.polyline([], { color: "#ffffff", weight: 9, opacity: 0.85, interactive: false }).addTo(map);
  const liveLine = L.polyline([], { color: "#16a34a", weight: 6, opacity: 0.95 }).addTo(map);
  let liveRoute = null;
  const setLive = (r) => {
    liveRoute = r && r.geometry && r.geometry.length > 1 ? r : null;
    const pts = liveRoute ? liveRoute.geometry : [];
    liveCasing.setLatLngs(pts);
    liveLine.setLatLngs(pts);
    const old = liveRoute && liveRoute.replaced && liveRoute.replaced.geometry && liveRoute.replaced.geometry.length > 1 ? liveRoute.replaced : null;
    oldLine.setLatLngs(old ? old.geometry : []);
    if (old) oldLine.bindTooltip("Route given up when it was recalculated", { sticky: true });
    // The current (new) route is green; the one given up shows red.
    liveLine.setStyle({ color: "#16a34a" });
    if (liveRoute) liveLine.bindTooltip(`${trKm(liveRoute.km)}, about ${trDuration(liveRoute.minutes)}${liveRoute.traffic ? " with traffic" : ""}`, { sticky: true });
    paintNote();
  };
  if (d.tracking && d.tracking.live && d.tracking.live.geometry) d.tracking.live.geometry.forEach((pt) => bounds.push(pt));
  const line = L.polyline([], { color: "#1d4ed8", weight: 4, opacity: 0.9 }).addTo(map);
  let live = null;
  let lastAt = d.tracking && d.tracking.last ? d.tracking.last.at : null;
  // Arrival: "Arriving at the delivery point in about 18 min (around 14:32),
  // 12.4 km, with live traffic. Route updated 1 min ago."
  const etaText = () => {
    if (!liveRoute) return "";
    const at = new Date(liveRoute.eta).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
    const where = liveRoute.target === "destination" ? "the delivery point" : "the pickup";
    const ago = Math.round((Date.now() - new Date(liveRoute.updated_at).getTime()) / 60000);
    // Why the route changed (the old one shows red for a few minutes).
    const r = liveRoute.replaced;
    let changed = "";
    if (r) {
      const mins = Math.round((Date.now() - new Date(r.at).getTime()) / 60000);
      const when = mins < 1 ? "just now" : `${mins} min ago`;
      const saved = r.minutes_saved >= 1 ? ` (about ${trDuration(r.minutes_saved)} quicker)` : "";
      const why = r.reason === "off_route"
        ? `the provider took another road, so the fastest way from there was worked out again${saved}`
        : r.reason === "traffic"
          ? `a faster way was found with current traffic${saved}`
          : `a faster way was found${saved}`;
      changed = `<span class="tr-rerouted"><i aria-hidden="true"></i>Route changed ${when}: ${escapeHtml(why)}. The red dashed line is the route given up.</span>`;
    }
    return `<span class="tr-eta"><b>Arriving at ${where} in about ${escapeHtml(trDuration(liveRoute.minutes))}</b> (around ${escapeHtml(at)}), ${escapeHtml(trKm(liveRoute.km))}${liveRoute.traffic ? ", with live traffic" : ""}. <small>Fastest route, updated ${ago < 1 ? "just now" : `${ago} min ago`}.</small></span>${changed}`;
  };
  const paintNote = () => {
    if (!lastAt) {
      note.innerHTML = `${etaText()}${TR_MOVING.includes(d.status) ? `Waiting for the first position from the provider's phone.` : ""}`;
      return;
    }
    const mins = Math.round((Date.now() - new Date(lastAt).getTime()) / 60000);
    note.innerHTML = `${etaText()}Last position from the provider's phone: <b>${escapeHtml(trWhen(lastAt))}</b>${mins >= 2 ? ` (${mins < 120 ? `${mins} min` : `${Math.round(mins / 60)} h`} ago)` : ""}.${mins >= 15 && TR_MOVING.includes(d.status) ? " No newer position has been received." : ""}`;
  };
  const moveLive = (pt) => {
    if (!live) live = L.marker([pt.lat, pt.lng], { icon: trPin("live", "Provider"), zIndexOffset: 1000 }).addTo(map).bindTooltip("Provider (last position)");
    else live.setLatLng([pt.lat, pt.lng]);
  };
  const setTrail = (list) => {
    line.setLatLngs(list.map((pt) => [pt.lat, pt.lng]));
    if (list.length) { moveLive(list[list.length - 1]); lastAt = list[list.length - 1].at; }
    else if (d.tracking && d.tracking.last) moveLive(d.tracking.last);
    paintNote();
  };
  setTrail(trail);
  setLive(d.tracking && d.tracking.live);
  const fit = () => {
    const all = [...bounds, ...line.getLatLngs().map((ll) => [ll.lat, ll.lng])];
    if (all.length > 1) map.fitBounds(all, { padding: [28, 28], maxZoom: 15, animate: false });
    else if (all.length) map.setView(all[0], 13, { animate: false });
  };
  fit();
  // The map may have been built before its box had a size (a view still
  // being laid out): fit again once it has one.
  let fittedAt = holder.offsetWidth;
  if (window.ResizeObserver) {
    const ro = new ResizeObserver(() => {
      if (!holder.isConnected) return ro.disconnect();
      if (holder.offsetWidth && holder.offsetWidth !== fittedAt) { fittedAt = holder.offsetWidth; map.invalidateSize({ animate: false }); fit(); }
    });
    ro.observe(holder);
  }
  setTimeout(() => { map.invalidateSize({ animate: false }); fit(); }, 120);
  setInterval(paintNote, 60000);
  return {
    map,
    addPoint(pt) { line.addLatLng([pt.lat, pt.lng]); moveLive(pt); lastAt = pt.at; paintNote(); },
    setTrail,
    setLive,
    fit,
  };
}

// Loads the trail and keeps it current: live updates from the page's event
// stream call .push(), and it re-checks every 30 s in case one was missed.
// The live route (.../route) is asked for with them, at most every 20 s:
// the server works it out again only when needed (left the route, moved on,
// traffic).
async function trFollow(holder, d, trackUrl, api) {
  let trail = [];
  try { trail = (await api(trackUrl)).data; } catch { trail = []; }
  const view = await trTrackingMap(holder, d, { trail });
  let lastId = trail.length ? trail[trail.length - 1].id : 0;
  const routeUrl = trackUrl.replace(/\/track$/, "/route");
  let routeAt = Date.now();
  const pollRoute = async () => {
    if (Date.now() - routeAt < 20000) return;
    routeAt = Date.now();
    try { view.setLive((await api(routeUrl)).data); } catch { /* keep the last one */ }
  };
  const poll = async () => {
    try {
      const more = (await api(`${trackUrl}?after=${lastId}`)).data;
      more.forEach((pt) => view.addPoint(pt));
      if (more.length) lastId = more[more.length - 1].id;
    } catch {
    }
    pollRoute();
  };
  const timer = TR_MOVING.includes(d.status) ? setInterval(() => { if (!holder.isConnected) clearInterval(timer); else poll(); }, 30000) : null;
  return { push: () => poll(), route: () => pollRoute(), view };
}

// ------------------------------------------------- photos and quantities
// Only the provider's collection is recorded with photos; delivery is a tap.
const TR_STAGES = [
  ["provider_collection", "Provider's collection record", "provider_collected"],
];
const TR_PARTY = { seller: "Seller", provider: "Transport provider", customer: "Customer", admin: "Frontier (for the seller)" };

// Each party's record of each step, as they submitted it: who, when, note,
// quantities per order, and their own photos.
function trEvidenceHtml(d, { only = null } = {}) {
  const parts = TR_STAGES.filter(([stage]) => !only || only.includes(stage)).map(([stage, title, qtyStage]) => {
    const sub = (d.submissions || []).find((s) => s.stage === stage);
    const photos = (d.photos || []).filter((p) => p.stage === stage);
    if (!sub && !photos.length) return "";
    const qty = qtyStage ? (d.quantities || []).filter((x) => x.stage === qtyStage) : [];
    const qtyRows = qty.map((x) => {
      const o = (d.orders || []).find((oo) => Number(oo.id) === Number(x.order_id));
      const differs = o && Number(x.quantity) !== Number(o.quantity);
      return `<li><span>${escapeHtml(o ? `${o.reference} · ${o.title}` : `Order ${x.order_id}`)}</span><b class="${differs ? "tr-diff" : ""}">${x.quantity}${o ? ` of ${o.quantity}` : ""}</b>${x.id_details ? `<small>ID: ${escapeHtml(x.id_details)}</small>` : ""}</li>`;
    }).join("");
    return `<section class="tr-ev">
      <header><b>${title}</b><span>${escapeHtml(sub ? `${TR_PARTY[sub.party] || sub.party}${sub.actor_name ? ` · ${sub.actor_name}` : ""} · ${trWhen(sub.created_at)}` : "")}</span></header>
      ${sub && sub.discrepancy ? `<p class="tr-flag">${uiIcon("alert")}<span>Difference reported</span></p>` : ""}
      ${sub && sub.note ? `<p class="tr-ev-note">"${escapeHtml(sub.note)}"</p>` : ""}
      ${qtyRows ? `<ul class="tr-qty">${qtyRows}</ul>` : ""}
      ${photos.length ? `<div class="acc-photos tr-photos">${photos.map((p) => `<a href="${escapeHtml(p.image_path)}" target="_blank" rel="noopener" title="${escapeHtml(`${TR_PARTY[p.party] || p.party}, ${trWhen(p.created_at)}`)}"><img src="${escapeHtml(p.thumb_path)}" alt="${escapeHtml(`${TR_PARTY[p.party] || p.party}'s photo`)}" loading="lazy"></a>`).join("")}</div>` : ""}
    </section>`;
  }).filter(Boolean);
  return parts.length ? parts.join("") : `<p class="text-sm text-gray-500">No collection record yet.</p>`;
}

function trTimelineHtml(events = [], { admin = false } = {}) {
  if (!events.length) return "";
  return `<ol class="tr-timeline">${events.slice().reverse().map((e) => `
    <li><span class="tr-tl-dot"></span><div><b>${escapeHtml(e.label)}</b><small>${escapeHtml(trWhen(e.at))}${admin && e.actor_name ? ` · ${escapeHtml(e.actor_name)}` : ""}</small>${e.detail ? `<p>${escapeHtml(e.detail)}</p>` : ""}</div></li>`).join("")}</ol>`;
}

// Quantity fields per order: qty_<id> (and id_<id> for livestock IDs).
function trQtyFields(orders, { start = (o) => o.quantity, ids = false, label = "Quantity" } = {}) {
  return `<div class="tr-qty-fields">${orders.filter((o) => !o.cancelled).map((o) => `
    <div class="tr-qty-field">
      <label class="field-label" for="qty_${o.id}">${escapeHtml(o.reference)} · ${escapeHtml(o.title)} <span class="text-gray-400 font-normal">(ordered ${escapeHtml(o.units)})</span></label>
      <div class="tr-qty-row"><input id="qty_${o.id}" name="qty_${o.id}" type="number" min="0" max="${start(o)}" step="1" inputmode="numeric" class="field-input" value="${start(o)}" aria-label="${escapeHtml(label)}"><span>${escapeHtml(label.toLowerCase())}</span></div>
      <p class="field-error hidden" data-error-for="qty_${o.id}"></p>
      ${ids && (!o.kind || o.kind === "livestock") ? `<label class="field-label mt-2" for="id_${o.id}">Ear Tags / Brands / Markings <span class="text-gray-400 font-normal">(optional)</span></label><input id="id_${o.id}" name="id_${o.id}" class="field-input" maxlength="500">` : ""}
    </div>`).join("")}</div>`;
}

// ---------------------------------------------------------------- ratings
// idPrefix keeps the ids unique when the same rating appears twice on a page.
function trStarsInput(name = "stars", idPrefix = name) {
  return `<div class="tr-stars" role="radiogroup" aria-label="Rating out of 5">${[5, 4, 3, 2, 1].map((n) => `
    <input type="radio" id="${idPrefix}-${n}" name="${name}" value="${n}"><label for="${idPrefix}-${n}" title="${n} star${n === 1 ? "" : "s"}">★</label>`).join("")}</div>`;
}
function trStarsHtml(n, count = null) {
  if (n === null || n === undefined) return `<span class="text-gray-400 text-sm">No ratings yet</span>`;
  const v = Math.round(Number(n));
  return `<span class="tr-stars-show" aria-label="${n} out of 5"><span>${"★".repeat(v)}</span><span class="tr-stars-off">${"★".repeat(5 - v)}</span> <b>${Number(n).toFixed(1)}</b>${count !== null ? `<small> (${count})</small>` : ""}</span>`;
}

// A rating form. onSubmit({ stars, feedback }) -> Promise.
function trRatingForm(holder, { title, hint, name, onSubmit }) {
  holder.innerHTML = `<form class="tr-rate" novalidate>
      <b>${escapeHtml(title)}</b>
      ${hint ? `<p class="text-sm text-gray-600 mt-1">${escapeHtml(hint)}</p>` : ""}
      ${trStarsInput(name)}
      <p class="field-error hidden" data-error-for="${name}"></p>
      <label class="field-label mt-3" for="${name}-feedback">Comment <span class="text-gray-400 font-normal">(optional)</span></label>
      <textarea id="${name}-feedback" name="feedback" rows="2" maxlength="1000" class="field-input"></textarea>
      <button type="submit" class="acc-btn mt-3">Submit Rating</button>
    </form>`;
  const form = holder.querySelector("form");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const stars = form.querySelector(`input[name="${name}"]:checked`);
    if (!stars) return showFieldErrors(form, { errors: { [name]: "Please choose 1 to 5 stars." } });
    try {
      await withBusy(form.querySelector("button[type=submit]"), "Sending…", () => onSubmit({ stars: Number(stars.value), feedback: form.feedback.value.trim() }));
    } catch (error) {
      showNotification(error.message, "error");
    }
  });
}

// Facts about a delivery shown to everyone involved.
// opts.brief: show only where it's going and the fee, the rest under "More details".
function trFactsHtml(d, { role, brief = false } = {}) {
  const rows = [
    ["Delivery", d.reference],
    ["From", [d.pickup.label, d.pickup.place].filter(Boolean).join(", ")],
    ...(d.pickup.phone ? [["Seller phone", `<a href="tel:${escapeHtml(d.pickup.phone.replace(/[^\d+]/g, ""))}">${escapeHtml(d.pickup.phone)}</a>`, true]] : []),
    ["To", d.destination.place || [d.destination.address, d.destination.district, d.destination.province].filter(Boolean).join(", ")],
    ...(d.destination.notes ? [["Directions", d.destination.notes]] : []),
    ...(d.destination.contact_name ? [["Receiver", `${escapeHtml(d.destination.contact_name)} · <a href="tel:${escapeHtml(d.destination.contact_phone.replace(/[^\d+]/g, ""))}">${escapeHtml(d.destination.contact_phone)}</a>`, true]] : []),
    ["Road distance", `${trKm(d.distance_km)}${d.duration_min ? ` · about ${trDuration(d.duration_min)}` : ""}`],
    ["Load", d.cargo_summary || "-"],
    ...(d.vehicle_size_label ? [["Vehicle size", d.vehicle_size_label]] : []),
    ...(d.fee !== undefined && d.fee !== null ? [["Transport fee", kwacha(d.fee)]] : []),
    ...(d.provider_earning !== undefined && d.provider_earning !== null && role === "provider" ? [["Your earning", kwacha(d.provider_earning)]] : []),
  ];
  const list = (items) => items.map(([k, v, raw]) => `<div><dt>${k}</dt><dd>${raw ? v : escapeHtml(v)}</dd></div>`).join("");
  if (!brief) return `<dl class="sv-facts tr-facts">${list(rows)}</dl>`;
  const main = rows.filter(([k]) => ["To", "Transport fee"].includes(k));
  const more = rows.filter((r) => !main.includes(r));
  return `<dl class="sv-facts tr-facts">${list(main)}</dl>
    <details class="acc-more"><summary>More details</summary><dl class="sv-facts tr-facts">${list(more)}</dl></details>`;
}

function trProviderHtml(d) {
  if (!d.provider) return `<p class="text-sm text-gray-600">${["payment_confirmed", "awaiting_provider", "awaiting_reassignment"].includes(d.status) ? "We're finding a transport provider. You'll be told as soon as one accepts." : "No transport provider assigned."}</p>`;
  const p = d.provider;
  return `<div class="tr-provider">
    <span class="acc-av">${escapeHtml(String(p.name).split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase())}</span>
    <div class="min-w-0">
      <p class="font-bold text-gray-900">${escapeHtml(p.name)}</p>
      <p class="text-sm text-gray-600">${trStarsHtml(p.rating, p.ratings)} · ${p.completed} deliver${p.completed === 1 ? "y" : "ies"}</p>
      ${d.vehicle ? `<p class="text-sm text-gray-700 mt-1">${uiIcon("truck")} ${escapeHtml(d.vehicle.registration)} · ${escapeHtml(d.vehicle.type)}</p>` : ""}
      ${d.driver ? `<p class="text-sm text-gray-700 mt-1">Driver <b>${escapeHtml(d.driver.name)}</b> · <a class="acc-link" href="tel:${escapeHtml(String(d.driver.phone).replace(/[^\d+]/g, ""))}">${escapeHtml(d.driver.phone)}</a></p>` : ""}
    </div>
    ${p.phone ? `<a class="tbl-icon" href="tel:${escapeHtml(p.phone.replace(/[^\d+]/g, ""))}" title="Call ${escapeHtml(p.phone)}" aria-label="Call the provider">${uiIcon("phone")}</a>` : ""}
  </div>`;
}

// Asks for a short text (a reason, a reference) on its own page. Resolves
// the text, or null when cancelled. opts: { title, label, help, confirmText,
// required, placeholder, maxLength, danger }
function trPrompt({ title, label, help = "", confirmText = "OK", required = false, placeholder = "", maxLength = 500, danger = false, multiline = true }) {
  return new Promise((resolve) => {
    let done = false;
    const field = multiline
      ? `<textarea id="trp-text" name="text" rows="3" maxlength="${maxLength}" class="field-input" placeholder="${escapeHtml(placeholder)}"></textarea>`
      : `<input id="trp-text" name="text" maxlength="${maxLength}" class="field-input" placeholder="${escapeHtml(placeholder)}">`;
    const view = openAdminView({
      title,
      params: {},
      onClose: () => { if (!done) resolve(null); },
      html: `<form class="admin-form-page" novalidate>
        <h1 class="admin-view-title">${escapeHtml(title)}</h1>
        <div class="admin-form-card"><label class="field-label" for="trp-text">${escapeHtml(label)}${required ? "" : ' <span class="text-gray-400 font-normal">(optional)</span>'}</label>
          ${help ? `<p class="text-sm text-gray-600 mb-2">${escapeHtml(help)}</p>` : ""}${field}<p class="field-error hidden" data-error-for="text"></p></div>
        <div class="admin-form-actions">
          <button type="button" data-cancel class="px-4 py-2 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 font-medium bg-white">Cancel</button>
          <button type="submit" class="inline-flex items-center gap-2 px-5 py-2 rounded-lg ${danger ? "bg-red-600 hover:bg-red-700 text-white" : "btn-grad"} font-semibold">${escapeHtml(confirmText)}</button>
        </div></form>`,
    });
    const form = view.el.querySelector("form");
    form.querySelector("[data-cancel]").addEventListener("click", () => view.close(true));
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const v = form.text.value.trim();
      if (required && !v) return showFieldErrors(form, { errors: { text: "This is required." } });
      done = true;
      resolve(v);
      view.close(true);
    });
    setTimeout(() => form.text.focus(), 50);
  });
}

// A form someone has started filling in (typed, chose photos) is marked, so
// live updates don't redraw the page under them.
function trMarkDirty(e) {
  const f = e.target && e.target.closest ? e.target.closest("form") : null;
  if (f) f.dataset.dirty = "1";
}
document.addEventListener("input", trMarkDirty, true);
document.addEventListener("change", trMarkDirty, true);
function trEditing(root) {
  return Boolean(root && root.querySelector("form[data-dirty]"));
}

// ---------------------------------------------------- district and address
// A district field that only offers the districts of the chosen province,
// with type-to-search. `input` keeps its name, so forms post it as before.
// province(): the province now chosen. Needs zambia-districts.js.
function trDistrictField(input, province, { onPick } = {}) {
  if (!input || input.dataset.districtField) return null;
  input.dataset.districtField = "1";
  input.setAttribute("autocomplete", "off");
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-expanded", "false");
  const wrap = document.createElement("div");
  wrap.className = "tr-combo";
  input.parentNode.insertBefore(wrap, input);
  wrap.appendChild(input);
  const list = document.createElement("ul");
  list.className = "tr-combo-list";
  list.setAttribute("role", "listbox");
  list.hidden = true;
  wrap.appendChild(list);
  let items = [];
  let active = -1;
  const districts = () => (window.ZambiaDistricts ? ZambiaDistricts.list(province()) : []);
  const paintPlaceholder = () => {
    const p = province();
    input.placeholder = "";
    input.disabled = !p && !input.value;
  };
  const close = () => { list.hidden = true; input.setAttribute("aria-expanded", "false"); active = -1; };
  const open = () => {
    const all = districts();
    if (!all.length) { close(); return; }
    const q = input.value.trim().toLowerCase();
    // A district already chosen: show the whole list (to change it), with it marked.
    const chosen = all.findIndex((d) => d.toLowerCase() === q);
    items = q && chosen < 0 ? [...all.filter((d) => d.toLowerCase().startsWith(q)), ...all.filter((d) => !d.toLowerCase().startsWith(q) && d.toLowerCase().includes(q))] : all;
    if (chosen >= 0 && active < 0) active = chosen;
    list.innerHTML = items.length
      ? items.map((d, i) => `<li role="option" data-i="${i}" class="${i === active ? "is-active" : ""}">${escapeHtml(d)}</li>`).join("")
      : `<li class="tr-combo-none">No district in ${escapeHtml(province())} Province matches "${escapeHtml(input.value.trim())}".</li>`;
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
  };
  const pick = (d) => {
    input.value = d;
    close();
    input.classList.remove("has-error");
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    if (onPick) onPick(d);
  };
  input.addEventListener("focus", open);
  input.addEventListener("input", (e) => { if (e.isTrusted) { active = -1; open(); } });
  input.addEventListener("keydown", (e) => {
    if (list.hidden && ["ArrowDown", "ArrowUp"].includes(e.key)) open();
    if (e.key === "ArrowDown") { e.preventDefault(); active = Math.min(items.length - 1, active + 1); open(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); active = Math.max(0, active - 1); open(); }
    else if (e.key === "Enter" && !list.hidden && items.length) { e.preventDefault(); pick(items[Math.max(0, active)]); }
    else if (e.key === "Escape") close();
  });
  list.addEventListener("mousedown", (e) => {
    const li = e.target.closest("[data-i]");
    if (!li) return;
    e.preventDefault();
    pick(items[Number(li.dataset.i)]);
  });
  // Leaving the field: keep a district typed in full (any spelling), else clear it.
  input.addEventListener("blur", () => setTimeout(() => {
    close();
    if (!input.value.trim()) return;
    const exact = window.ZambiaDistricts ? ZambiaDistricts.match(province(), input.value) : null;
    if (exact) { if (exact !== input.value) pick(exact); return; }
    if (items.length === 1) return pick(items[0]);
    input.value = "";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }, 120));
  paintPlaceholder();
  return {
    // The province changed: a district from another province is cleared.
    refresh() {
      if (input.value && !(window.ZambiaDistricts && ZambiaDistricts.match(province(), input.value))) {
        input.value = "";
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }
      paintPlaceholder();
    },
    set(d) { input.value = d || ""; paintPlaceholder(); },
  };
}

// Address suggestions while typing (Google Places). Picking one fills the address and calls
// onPick({ label, name, lat, lng, province, district }) so the page can move
// the map pin and fill the province and district (lat is null when the
// place couldn't be looked up). near(): a point to favour (the map pin).
// Google suggestions carry no point: it is looked up when one is picked,
// in the same search session as the typing (Google bills them as one).
function trSearchSession() {
  try {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  } catch { /* not a secure page */ }
  return `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}
// context(): the district and province already filled in ("Chongwe, Lusaka"),
// so a search that finds nothing at first keeps looking in that area.
function trAddressSuggest(input, { onPick, near, context } = {}) {
  if (!input || input.dataset.addressSuggest) return;
  input.dataset.addressSuggest = "1";
  input.setAttribute("autocomplete", "off");
  const wrap = document.createElement("div");
  wrap.className = "tr-combo";
  input.parentNode.insertBefore(wrap, input);
  wrap.appendChild(input);
  const list = document.createElement("ul");
  list.className = "tr-combo-list";
  list.hidden = true;
  wrap.appendChild(list);
  let timer = null;
  let seq = 0;
  let found = [];
  let active = -1;
  let session = trSearchSession();
  const close = () => { list.hidden = true; active = -1; seq++; };
  // Only real matches are shown: with none, the list stays closed.
  const paint = () => {
    if (!found.length) {
      list.hidden = true;
      list.innerHTML = "";
      return;
    }
    list.innerHTML = found.map((r, i) => `<li data-i="${i}" class="${i === active ? "is-active" : ""}">${uiIcon("location")}<span>${escapeHtml(r.name)}<small>${r.approx && r.found ? "Closest match: " : ""}${escapeHtml(r.found || r.label)}</small></span></li>`).join("")
      + (found.some((r) => r.place_id) ? `<li class="tr-combo-by" aria-hidden="true"><img src="/images/google/google-colour.png" alt="Google" width="50" height="20"></li>` : "");
    list.hidden = false;
  };
  const pick = async (r) => {
    input.value = r.name;
    close();
    input.dispatchEvent(new Event("input", { bubbles: true }));
    let place = r;
    if (r.place_id && (r.lat === null || r.lat === undefined)) {
      const used = session;
      session = trSearchSession();
      wrap.classList.add("is-busy");
      let found2 = null;
      try { found2 = (await apiRequest(`/api/geocode/place?${new URLSearchParams({ id: r.place_id, session: used })}`)).data; } catch { found2 = null; }
      wrap.classList.remove("is-busy");
      if (input.value !== r.name) return; // typed on meanwhile
      place = found2 ? { ...found2, name: r.name, label: r.label, approx: r.approx, detail: r.detail, found: r.found } : { ...r, lat: null, lng: null };
    }
    if (onPick) onPick(place);
  };
  input.addEventListener("input", (e) => {
    if (!e.isTrusted) return;
    clearTimeout(timer);
    const q = input.value.trim();
    if (q.length < 3) { close(); return; }
    // Quick suggestions while typing; when they find nothing, a deeper search
    // once the typing has paused (it keeps looking until it finds something).
    const ask = async (deep) => {
      const mine = ++seq;
      const p = near ? near() : null;
      const params = new URLSearchParams({ q, mode: "suggest", session });
      if (p && p.lat) { params.set("lat", p.lat); params.set("lng", p.lng); }
      if (deep) {
        params.set("deep", "1");
        const area = context ? context() : "";
        if (area) params.set("area", area);
        wrap.classList.add("is-busy");
      }
      let rows = [];
      try { rows = (await apiRequest(`/api/geocode?${params}`)).data || []; } catch { rows = []; }
      if (deep) wrap.classList.remove("is-busy");
      if (mine !== seq || document.activeElement !== input) return;
      found = rows;
      active = -1;
      paint();
      if (!rows.length && !deep && q.replace(/[^a-z0-9]/gi, "").length >= 4) timer = setTimeout(() => ask(true), 700);
    };
    timer = setTimeout(() => ask(false), 300);
  });
  input.addEventListener("keydown", (e) => {
    if (list.hidden || !found.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); active = Math.min(found.length - 1, active + 1); paint(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); active = Math.max(0, active - 1); paint(); }
    else if (e.key === "Enter" && active >= 0) { e.preventDefault(); pick(found[active]); }
    else if (e.key === "Escape") close();
  });
  // Escape before the list has opened: a reply still on its way stays closed.
  input.addEventListener("keydown", (e) => { if (e.key === "Escape") { clearTimeout(timer); close(); } });
  list.addEventListener("mousedown", (e) => {
    const li = e.target.closest("[data-i]");
    if (!li) return;
    e.preventDefault();
    pick(found[Number(li.dataset.i)]);
  });
  input.addEventListener("blur", () => { clearTimeout(timer); setTimeout(close, 150); });
}

// Wires a province select, district field, address field and map picker
// together. Picking an address sets the province, district and pin when the
// place search knows them. Returns { refresh() } for when the province changes.
function trPlaceFields({ province, district, address, picker, provinceValue, autoPin = true }) {
  const getProvince = () => (province ? province.value : provinceValue ? provinceValue() : "");
  const d = trDistrictField(district, getProvince);
  const pin = () => (picker ? picker() : null);
  // The map pin follows the address: a picked suggestion places it exactly;
  // a typed address is looked up once the person stops typing.
  let fromSuggestion = false;
  let lastKey = "";
  let timer = null;
  const where = () => [address.value.trim(), district && district.value, getProvince()].filter(Boolean);
  const inZambia = (r) => r && r.lat >= -18.3 && r.lat <= -8 && r.lng >= 21.8 && r.lng <= 33.9;
  async function placeFromAddress() {
    clearTimeout(timer);
    const p = pin();
    if (!autoPin || !p || fromSuggestion || address.value.trim().length < 3) return;
    const parts = where();
    const key = parts.join("|").toLowerCase();
    if (key === lastKey) return;
    lastKey = key;
    const find = async (q) => {
      try { return ((await apiRequest(`/api/geocode?${new URLSearchParams({ q })}`)).data || []).find(inZambia) || null; } catch { return null; }
    };
    const placed = p.placedByPerson && p.placedByPerson();
    let hit = await find(parts.join(", "));
    let rough = false;
    if (!hit && district && district.value && !placed) { hit = await find(`${district.value}, ${getProvince()}`); rough = Boolean(hit); }
    if (key !== lastKey || fromSuggestion) return; // changed meanwhile
    // The person put the pin there (their location, a drag or a tap): it
    // stays. Only say so when the typed address seems to be elsewhere.
    if (placed) {
      const at = p.get();
      if (hit && at && !hit.approx) {
        const km = Math.hypot((hit.lat - at.lat) * 111, (hit.lng - at.lng) * 107);
        if (km > 2) p.note(`The address you typed seems to be about ${km < 10 ? km.toFixed(1) : Math.round(km)} km from the pin. The pin hasn't moved: check it is on the right spot, or pick the address from the suggestions to move it there.`, true);
      }
      return;
    }
    if (!hit) {
      if (p.note) p.note("We couldn't find this address on the map. Tap the map where the delivery point is.", true);
      return;
    }
    p.set(hit.lat, hit.lng, { zoom: rough ? 13 : 17, source: "address" });
    if (p.note) {
      if (rough) p.note("We couldn't find this exact address, so the pin is in the district. Zoom in and drag it to the exact spot.", true);
      else if (hit.approx) p.note(`The map doesn't know ${hit.detail ? `"${hit.detail}"` : "this exact address"}, so the pin is at ${hit.name || hit.label}. Drag it to the exact ${hit.detail && /^(house|flat|apartment|apt|shop|unit|no|#|\d)/i.test(hit.detail) ? "building" : "plot"}.`, true);
      else p.note("Pin placed from the address. Drag it to the exact spot if needed.");
    }
  }
  // "Use My Current Location" with the address still empty: fill it (and the
  // district) from what is at the pin, for the person to check and add the plot.
  const form = address.form || address.closest("form");
  if (form) {
    // "Use my current location": the province and district are set from
    // where the person is; the address too when it's still empty.
    form.addEventListener("tr-pin-near", (e) => {
      const { place, source } = e.detail || {};
      if (source !== "locate" || !place || typeof place !== "object" || Array.isArray(place)) return;
      if (province && place.province && province.value !== place.province && [...province.options].some((o) => o.value === place.province || o.text === place.province)) {
        province.value = place.province;
        province.dispatchEvent(new Event("change", { bubbles: true }));
      }
      if (district && place.district && (!getProvince() || getProvince() === place.province)) {
        district.disabled = false;
        district.value = place.district;
        district.dispatchEvent(new Event("input", { bubbles: true }));
        district.dispatchEvent(new Event("change", { bubbles: true }));
      }
      if (d) d.refresh();
      const text = place.road ? [place.road, place.area].filter(Boolean).join(", ") : place.label;
      if (!address.value.trim() && text) {
        address.value = text;
        address.dispatchEvent(new Event("input", { bubbles: true }));
      }
      lastKey = where().join("|").toLowerCase();
    });
  }
  if (province) province.addEventListener("change", () => { if (d) d.refresh(); });
  // Province or district chosen and no pin yet: the map goes to that area.
  const areaCache = new Map();
  let areaSeq = 0;
  const showArea = async () => {
    const p = pin();
    if (!p || !p.map || p.get()) return;
    const prov = getProvince();
    const dist = district ? district.value.trim() : "";
    if (!prov && !dist) return;
    const q = dist ? `${dist}, ${prov ? `${prov} Province, ` : ""}Zambia` : `${prov} Province, Zambia`;
    const mine = ++areaSeq;
    let at = areaCache.get(q);
    if (at === undefined) {
      try { at = ((await apiRequest(`/api/geocode?${new URLSearchParams({ q })}`)).data || [])[0] || null; } catch { at = null; }
      areaCache.set(q, at);
    }
    if (mine !== areaSeq || !at || p.get()) return;
    p.map.setView([at.lat, at.lng], dist ? 12 : 8);
  };
  if (province) province.addEventListener("change", showArea);
  if (district) district.addEventListener("change", showArea);
  address.addEventListener("input", (e) => {
    if (!e.isTrusted) return;
    fromSuggestion = false;
    clearTimeout(timer);
    timer = setTimeout(placeFromAddress, 1200);
  });
  address.addEventListener("blur", () => setTimeout(placeFromAddress, 200));
  if (district) district.addEventListener("change", () => { if (!fromSuggestion && address.value.trim()) { clearTimeout(timer); timer = setTimeout(placeFromAddress, 300); } });
  trAddressSuggest(address, {
    near: () => (pin() ? pin().get() : null),
    context: () => [district && district.value.trim(), getProvince()].filter(Boolean).join(", "),
    onPick: (r) => {
      clearTimeout(timer);
      // The place couldn't be looked up: find the typed address instead.
      if (r.lat === null || r.lat === undefined) {
        fromSuggestion = false;
        lastKey = "";
        placeFromAddress();
        return;
      }
      fromSuggestion = true;
      if (province && r.province && province.value !== r.province) {
        province.value = r.province;
        province.dispatchEvent(new Event("change", { bubbles: true }));
      }
      if (district && r.district && (!province || getProvince() === r.province)) {
        district.disabled = false;
        district.value = r.district;
        district.dispatchEvent(new Event("input", { bubbles: true }));
        district.dispatchEvent(new Event("change", { bubbles: true }));
      }
      if (d) d.refresh();
      lastKey = where().join("|").toLowerCase();
      const p = pin();
      if (p) {
        p.set(r.lat, r.lng, { zoom: 17, source: "address" });
        if (p.note) {
          p.note(r.approx
            ? r.detail
              ? `The map doesn't know "${r.detail}", so the pin is ${r.found ? `at ${r.found}` : "on the street"}. Drag it to the exact plot.`
              : `This exact place isn't on the map, so the pin is at the closest match${r.found ? ` (${r.found})` : ""}. Drag it to the exact spot.`
            : `Pin placed at ${r.name}. Drag it to the exact spot if needed.`, Boolean(r.approx));
        }
      }
    },
  });
  return { refresh: () => d && d.refresh() };
}

// ------------------------------------------------------------ vehicle sizes
// A small side-on drawing of each vehicle size. The wheels turn and the body
// rocks while the card is chosen or hovered (see .tp-van in style.css).
function trVehicleArt(key) {
  const G = "#166534", G2 = "#15803d", G3 = "#14532d", GL = "#dcfce7", GLASS = "#e0f2fe", T = "#1f2937", LAMP = "#fde047";
  const wheel = (cx, r) => {
    const cy = 44 - r, h = (r * 0.45).toFixed(1);
    return `<g class="tp-van-wheel"><circle cx="${cx}" cy="${cy}" r="${r}" fill="${T}"/><circle cx="${cx}" cy="${cy}" r="${h}" fill="#d1d5db"/><path d="M${cx - h} ${cy}h${h * 2}M${cx} ${cy - h}v${h * 2}" stroke="#6b7280" stroke-width="1"/></g>`;
  };
  const arts = {
    bike: {
      body: `<rect x="35" y="17" width="14" height="11" rx="1.5" fill="${GL}" stroke="${G}" stroke-width="1.5"/>
        <path d="M44 38L52 30H66L74 38" fill="none" stroke="${G}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M57 30Q59 24 68 25.5L66 30Z" fill="${G2}"/><rect x="49" y="26" width="11" height="3" rx="1.5" fill="${T}"/>
        <path d="M74 38L69 23L74 21" fill="none" stroke="${T}" stroke-width="2" stroke-linecap="round"/><circle cx="72" cy="26" r="1.6" fill="${LAMP}"/>`,
      wheels: [[44, 6], [74, 6]],
    },
    small: {
      body: `<rect x="22" y="24" width="40" height="10" rx="1" fill="${G}"/>
        <path d="M60 34V16q0-2 2-2h16l10 9h8q2 0 2 2v9Z" fill="${G2}"/><path d="M64 17h13l7 6H64Z" fill="${GLASS}"/>
        <rect x="22" y="31" width="76" height="5" rx="2" fill="${G3}"/><rect x="95" y="26" width="3" height="2" fill="${LAMP}"/>`,
      wheels: [[36, 6.5], [84, 6.5]],
    },
    medium: {
      body: `<rect x="14" y="9" width="62" height="23" rx="2" fill="${GL}" stroke="${G}" stroke-width="1.5"/><rect x="14" y="23" width="62" height="3" fill="${G}"/>
        <path d="M78 32V12q0-2 2-2h12q4 0 6 6l4 8v8Z" fill="${G}"/><path d="M82 13h10q2 0 3 3l3 6H82Z" fill="${GLASS}"/>
        <rect x="12" y="31" width="92" height="4" rx="1.5" fill="${T}"/><rect x="99" y="26" width="3" height="2" fill="${LAMP}"/>`,
      wheels: [[30, 7], [90, 7]],
    },
    large: {
      body: `<rect x="4" y="4" width="80" height="28" rx="2" fill="${GL}" stroke="${G}" stroke-width="1.5"/><rect x="4" y="23" width="80" height="3" fill="${G}"/>
        <path d="M86 32V8q0-2 2-2h14q4 0 6 6l4 10v10Z" fill="${G}"/><path d="M90 9h12q2 0 3 3l3 8H90Z" fill="${GLASS}"/>
        <rect x="2" y="31" width="112" height="4" rx="1.5" fill="${T}"/><rect x="109" y="25" width="3" height="2" fill="${LAMP}"/>`,
      wheels: [[18, 7], [33, 7], [100, 7]],
    },
    extra_large: {
      body: `<rect x="6" y="15" width="22" height="11" rx="1" fill="${GL}" stroke="${G}" stroke-width="1.5"/>
        <rect x="30" y="10" width="26" height="16" rx="1" fill="${GL}" stroke="${G}" stroke-width="1.5"/>
        <rect x="58" y="17" width="22" height="9" rx="1" fill="${GL}" stroke="${G}" stroke-width="1.5"/>
        <rect x="2" y="26" width="84" height="5" rx="1" fill="${G}"/><rect x="8" y="31" width="36" height="3" fill="${T}"/>
        <rect x="88" y="3" width="2" height="12" rx="1" fill="#6b7280"/>
        <path d="M90 34V10q0-2 2-2h12q4 0 6 6l4 8v12Z" fill="${G2}"/><path d="M94 11h10q2 0 3 3l3 6H94Z" fill="${GLASS}"/>
        <rect x="82" y="29" width="34" height="5" rx="1.5" fill="${T}"/><rect x="111" y="25" width="3" height="2" fill="${LAMP}"/>`,
      wheels: [[13, 5.5], [25, 5.5], [37, 5.5], [93, 5.5], [106, 5.5]],
    },
  };
  const art = arts[key] || (key ? arts.small : null);
  if (!art) return "";
  return `<svg class="tp-van" viewBox="0 0 120 48" aria-hidden="true" focusable="false">
    <line class="tp-van-road" x1="0" y1="46" x2="120" y2="46"/>
    <g class="tp-van-body">${art.body}</g>${art.wheels.map(([cx, r]) => wheel(cx, r)).join("")}</svg>`;
}

// The size cards: one radio per size with its drawing. `name` is the radio
// group; the picked key is also copied into a [data-size-value] field inside
// the nearest [data-size-pick] (for forms that read fields by data-f).
function trSizeCards(sizes, { name = "size_class", current = "" } = {}) {
  return `<div class="tp-sizes" role="radiogroup" aria-label="Vehicle size">${(sizes || []).map((x) => `<label class="tp-size-opt"><input type="radio" name="${name}" value="${x.key}" ${x.key === current ? "checked" : ""}><span>${trVehicleArt(x.art || x.key)}<b>${escapeHtml(x.label)}</b>${x.range ? `<small>${escapeHtml(x.range)}</small>` : ""}</span></label>`).join("")}</div>`;
}
let trSizeSeq = 0;
const trSizeName = () => `size_pick_${++trSizeSeq}`;
document.addEventListener("change", (e) => {
  const pick = e.target.type === "radio" && e.target.closest("[data-size-pick]");
  const field = pick && pick.querySelector("[data-size-value]");
  if (field) field.value = e.target.value;
});

// Self-collection at checkout: a buyer carrying a crate away from the farm,
// drawn like the vehicles.
function trCollectArt() {
  const G = "#166534", G2 = "#15803d", GL = "#dcfce7", T = "#374151";
  return `<svg class="tp-van" viewBox="0 0 120 48" aria-hidden="true" focusable="false">
    <line class="tp-van-road" x1="0" y1="46" x2="120" y2="46"/>
    <rect x="16" y="20" width="32" height="24" fill="${GL}" stroke="${G}" stroke-width="1.5"/>
    <path d="M11 22L32 6l21 16Z" fill="${G}"/><rect x="27" y="31" width="10" height="13" fill="${G2}"/>
    <path d="M27 31l10 13M37 31L27 44" stroke="${GL}" stroke-width="1"/>
    <g class="tp-van-body">
      <circle cx="80" cy="11" r="4.2" fill="${T}"/>
      <rect x="76" y="16" width="8.5" height="14" rx="3.5" fill="${G2}"/>
      <path class="co-leg-a" d="M78.5 29L75 44" stroke="${T}" stroke-width="3" stroke-linecap="round"/>
      <path class="co-leg-b" d="M82 29l4 15" stroke="${T}" stroke-width="3" stroke-linecap="round"/>
      <path d="M82 19l7 5" stroke="${T}" stroke-width="2.4" stroke-linecap="round"/>
      <rect x="86" y="18" width="14" height="11" rx="1.5" fill="#fde68a" stroke="#b45309" stroke-width="1.3"/>
      <path d="M86 23.5h14" stroke="#b45309" stroke-width="1"/>
    </g></svg>`;
}

// Empty states on the transport pages: a friendly cartoon of the person's own
// kind of vehicle (size: bike, small, medium, large, extra_large) with a face,
// and a small scene for the case. kind: "waiting" (no requests right now),
// "offline", "road" (no active deliveries), "pending" (awaiting approval).
function trCartoon(kind = "waiting", size = "medium") {
  const G = "#166534", G2 = "#15803d", G3 = "#14532d", GL = "#dcfce7", LIME = "#bef264", T = "#1f2937", GLASS = "#e0f2fe", LAMP = "#fde047";
  const asleep = kind === "offline";
  // The face: an eye (open, or closed when asleep), a cheek and a smile.
  const face = (ex, ey, sx, sy, light = true) => `${asleep
    ? `<path d="M${ex - 5} ${ey + 2}q5 4 10 0" fill="none" stroke="${T}" stroke-width="2.6" stroke-linecap="round"/>`
    : `${light ? "" : `<circle cx="${ex}" cy="${ey}" r="6" fill="#fff"/>`}<circle cx="${ex}" cy="${ey}" r="4.2" fill="${T}"/><circle cx="${ex + 1.5}" cy="${ey - 1.5}" r="1.4" fill="#fff"/>`}
    <circle cx="${sx + 18}" cy="${sy - 2}" r="3.2" fill="#fca5a5" opacity=".85"/>
    <path d="M${sx} ${sy}q7 ${asleep ? 3 : 6} 14 0" fill="none" stroke="${LIME}" stroke-width="2.6" stroke-linecap="round"/>`;
  const wheel = (cx, cy, r) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${T}"/><circle cx="${cx}" cy="${cy}" r="${(r * 0.38).toFixed(1)}" fill="#d1d5db"/>`;
  const shadow = `<ellipse cx="112" cy="124" rx="92" ry="6" fill="#e5e7eb"/>`;
  const vehicles = {
    bike: `${shadow}
      <rect x="38" y="44" width="42" height="32" rx="7" fill="${GL}" stroke="${G}" stroke-width="3"/><rect x="39.5" y="62" width="39" height="6" fill="${LIME}"/>
      <path d="M60 106L82 82H130L152 106" fill="none" stroke="${G}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
      <rect x="80" y="72" width="38" height="9" rx="4.5" fill="${T}"/>
      <path d="M150 106L140 62L154 56" fill="none" stroke="${T}" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M112 82Q116 58 146 62L152 82Z" fill="${G2}"/>
      ${face(133, 70, 128, 78, false)}
      <circle cx="158" cy="74" r="4.5" fill="${LAMP}"/>
      ${wheel(60, 106, 16)}${wheel(150, 106, 16)}`,
    small: `${shadow}
      <rect x="22" y="64" width="98" height="26" rx="6" fill="${G}"/><rect x="26" y="60" width="90" height="7" rx="3.5" fill="${G3}"/>
      <path d="M116 92V52q0-8 8-8h30l22 24h12q8 0 8 8v16Z" fill="${G2}"/>
      <path d="M126 50h26l16 18h-42Z" fill="${GLASS}"/>
      ${face(146, 59, 168, 82)}
      <rect x="20" y="86" width="178" height="10" rx="5" fill="${G3}"/><rect x="190" y="74" width="7" height="6" rx="2" fill="${LAMP}"/>
      ${wheel(58, 104, 14)}${wheel(164, 104, 14)}`,
    medium: `${shadow}
      <rect x="30" y="40" width="100" height="60" rx="10" fill="${GL}" stroke="${G}" stroke-width="3"/><rect x="31.5" y="76" width="97" height="8" fill="${LIME}"/>
      <path d="M130 100V58q0-10 10-10h22q8 0 12 8l12 22q3 5 3 10v12Z" fill="${G}"/>
      <path d="M140 56h20q4 0 6 4l9 17h-35Z" fill="${GLASS}"/>
      ${face(156, 66, 157, 89)}
      <rect x="183" y="84" width="6" height="7" rx="2" fill="${LAMP}"/>
      <rect x="26" y="98" width="166" height="8" rx="4" fill="${T}"/>
      ${wheel(62, 108, 13)}${wheel(160, 108, 13)}`,
    large: `${shadow}
      <rect x="8" y="34" width="134" height="66" rx="10" fill="${GL}" stroke="${G}" stroke-width="3"/><rect x="9.5" y="76" width="131" height="8" fill="${LIME}"/>
      <path d="M142 100V52q0-10 10-10h22q8 0 12 8l14 26q3 5 3 10v14Z" fill="${G}"/>
      <path d="M152 50h20q4 0 6 4l11 21h-37Z" fill="${GLASS}"/>
      ${face(168, 61, 170, 89)}
      <rect x="196" y="82" width="6" height="7" rx="2" fill="${LAMP}"/>
      <rect x="4" y="98" width="200" height="8" rx="4" fill="${T}"/>
      ${wheel(36, 108, 13)}${wheel(68, 108, 13)}${wheel(174, 108, 13)}`,
    extra_large: `${shadow}
      <rect x="8" y="60" width="34" height="26" rx="3" fill="${GL}" stroke="${G}" stroke-width="2.5"/>
      <rect x="46" y="46" width="42" height="40" rx="3" fill="${GL}" stroke="${G}" stroke-width="2.5"/>
      <rect x="92" y="64" width="32" height="22" rx="3" fill="${GL}" stroke="${G}" stroke-width="2.5"/>
      <rect x="2" y="86" width="132" height="10" rx="3" fill="${G}"/><rect x="10" y="96" width="60" height="5" fill="${T}"/>
      <rect x="134" y="30" width="5" height="26" rx="2" fill="#6b7280"/>
      <path d="M140 104V52q0-8 8-8h22q8 0 12 8l12 22q3 5 3 10v20Z" fill="${G2}"/>
      <path d="M148 52h20q4 0 6 4l9 17h-35Z" fill="${GLASS}"/>
      ${face(163, 62, 166, 90)}
      <rect x="190" y="82" width="6" height="7" rx="2" fill="${LAMP}"/>
      <rect x="124" y="96" width="76" height="8" rx="4" fill="${T}"/>
      ${wheel(22, 108, 12)}${wheel(50, 108, 12)}${wheel(156, 108, 12)}${wheel(184, 108, 12)}`,
  };
  const bubble = (inner) => `<g class="tp-toon-float">
    <circle cx="196" cy="20" r="17" fill="#fff" stroke="#d1d5db" stroke-width="2"/>
    <circle cx="182" cy="38" r="4" fill="#fff" stroke="#d1d5db" stroke-width="2"/>
    <circle cx="176" cy="45" r="2.2" fill="#fff" stroke="#d1d5db" stroke-width="1.5"/>${inner}</g>`;
  const extra = {
    waiting: bubble(`<circle cx="196" cy="20" r="10" fill="none" stroke="${G}" stroke-width="2.5"/><path d="M196 14v6l4 3" fill="none" stroke="${G}" stroke-width="2.5" stroke-linecap="round"/>`),
    pending: bubble(`<path d="M190 10h12M190 30h12M191 10q0 8 5 10q-5 2-5 10M201 10q0 8-5 10q5 2 5 10" fill="none" stroke="${G}" stroke-width="2.2" stroke-linecap="round"/><path d="M193.5 27h5l-2.5-3Z" fill="${LIME}"/>`),
    offline: `<path d="M32 8a12 12 0 1 0 12 15a9 9 0 1 1-12-15Z" fill="#fde68a"/>
      <circle cx="62" cy="10" r="1.8" fill="#fde68a"/><circle cx="84" cy="22" r="1.4" fill="#fde68a"/><circle cx="12" cy="30" r="1.4" fill="#fde68a"/>
      <g class="tp-toon-float" fill="${G}" font-family="Arial, Helvetica, sans-serif" font-weight="800"><text x="180" y="34" font-size="16">Z</text><text x="196" y="20" font-size="12">z</text><text x="208" y="9" font-size="9">z</text></g>`,
    road: `<circle cx="198" cy="18" r="10" fill="${LAMP}"/><g stroke="${LAMP}" stroke-width="2.5" stroke-linecap="round"><path d="M198 2v3M198 31v3M182 18h3M211 18h3M187 7l2 2M207 27l2 2M209 7l-2 2M189 27l-2 2"/></g>
      <path d="M0 132h220" stroke="#d1d5db" stroke-width="3" stroke-dasharray="14 10"/>`,
  }[kind] || "";
  return `<svg class="tp-toon" viewBox="0 0 220 140" aria-hidden="true" focusable="false">${extra}${vehicles[size] || vehicles.medium}</svg>`;
}

// ------------------------------------------------------ search and pin
// A place as the app asks for it: a search box over the map (or My
// location, a tap, a drag). The province and district come from the pin;
// they're asked for only when the map can't tell. Used by sign-up, the
// seller's pickup point and Book Delivery at checkout.
//
//   const w = await trWhere(holder, { kind: "pickup" | "base" | "dest", label,
//     placeholder, lat, lng, province, district, name (the place's name, kept
//     while the pin stays), between (HTML under the search box), below (HTML
//     under the map), radiusKm: () => km, onChange(state) });
//   w.state()   -> { point, province, district, label, busy }
//   w.problem() -> what is missing, or ""
//   w.picker, w.map, w.paintRadius({ fit })
async function trWhere(holder, opts = {}) {
  const provinces = typeof ZAMBIA_PROVINCES !== "undefined" ? ZAMBIA_PROVINCES : Object.keys((window.ZambiaDistricts && ZambiaDistricts.DISTRICTS) || {});
  holder.innerHTML = `
    <div class="sp">
      <div class="sp-search"><span class="sp-search-icon" aria-hidden="true">${uiIcon("search")}</span><input type="search" class="field-input sp-input" data-sp-search placeholder="${escapeHtml(opts.placeholder || "Search a place, e.g. Kabulonga, Lusaka")}" aria-label="${escapeHtml(opts.placeholder || "Search a place")}" enterkeyhint="search"></div>
      ${opts.between || ""}
      <div data-sp-map></div>
      <p class="sp-area" data-sp-area hidden></p>
      <div class="sp-pick" data-sp-pick hidden>
        <p class="sp-pick-lead">We couldn't tell the district from the map. Please choose it.</p>
        <div class="sp-pick-row">
          <div><label class="field-label">Province</label><select class="field-input" data-sp-prov><option value="">Choose…</option>${provinces.map((p) => `<option>${escapeHtml(p)}</option>`).join("")}</select></div>
          <div><label class="field-label">District</label><select class="field-input" data-sp-dist disabled><option value="">Choose…</option></select></div>
        </div>
      </div>
      ${opts.below || ""}
    </div>`;
  const search = holder.querySelector("[data-sp-search]");
  const areaLine = holder.querySelector("[data-sp-area]");
  const pick = holder.querySelector("[data-sp-pick]");
  const provSel = holder.querySelector("[data-sp-prov]");
  const distSel = holder.querySelector("[data-sp-dist]");
  const known = (p) => provinces.find((x) => x.toLowerCase() === String(p || "").replace(/\s*province$/i, "").trim().toLowerCase()) || "";
  const s = {
    point: opts.lat ? { lat: Number(opts.lat), lng: Number(opts.lng) } : null,
    province: known(opts.province),
    district: "",
    label: opts.name || "",
    name: opts.name || "", // the place searched; dropped when the pin moves on
    busy: false,
    manual: false,
  };
  if (s.province && opts.district && window.ZambiaDistricts) s.district = ZambiaDistricts.match(s.province, opts.district) || "";
  let seq = 0;
  let timer = null;
  let circle = null;
  const changed = () => { if (opts.onChange) opts.onChange(api.state()); };

  const fillDistricts = () => {
    const list = window.ZambiaDistricts && s.province ? ZambiaDistricts.list(s.province) : [];
    distSel.innerHTML = `<option value="">Choose…</option>${list.map((d) => `<option${d === s.district ? " selected" : ""}>${escapeHtml(d)}</option>`).join("")}`;
    distSel.disabled = !list.length;
  };
  const paintArea = () => {
    const show = s.point && !s.busy;
    if (show && (s.manual || !s.province || !s.district)) {
      pick.hidden = false;
      areaLine.hidden = true;
      provSel.value = s.province;
      fillDistricts();
      return;
    }
    pick.hidden = true;
    areaLine.hidden = !(show && s.district);
    if (!areaLine.hidden) {
      areaLine.innerHTML = `${uiIcon("location")}<span>${escapeHtml(s.district)}, ${escapeHtml(s.province)} Province</span><button type="button" data-sp-change>Change</button>`;
      areaLine.querySelector("[data-sp-change]").addEventListener("click", () => { s.manual = true; paintArea(); provSel.focus(); });
    }
  };
  provSel.addEventListener("change", () => { s.manual = true; s.province = provSel.value; s.district = ""; fillDistricts(); changed(); });
  distSel.addEventListener("change", () => { s.manual = true; s.district = distSel.value; changed(); });

  // What is under the pin: its province, district and a name for it.
  const lookUp = (point) => {
    clearTimeout(timer);
    const mine = ++seq;
    s.busy = true;
    paintArea();
    changed();
    timer = setTimeout(async () => {
      let place = null;
      try { place = (await apiRequest(`/api/geocode/reverse?${new URLSearchParams({ lat: point.lat, lng: point.lng })}`)).data; } catch { place = null; }
      if (mine !== seq) return;
      s.busy = false;
      if (!s.manual) {
        const dist = place && place.district;
        const prov = known(place && place.province) || (dist && window.ZambiaDistricts ? ZambiaDistricts.provinceOf(dist) || "" : "");
        s.province = prov;
        s.district = prov && dist && window.ZambiaDistricts ? ZambiaDistricts.match(prov, dist) || "" : "";
      }
      s.label = (s.name || (place && place.label) || `Pinned point ${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}`).slice(0, 255);
      paintArea();
      changed();
    }, 350);
  };

  let fromSearch = false;
  const picker = await trPointPicker(holder.querySelector("[data-sp-map]"), {
    kind: opts.kind || "dest",
    label: opts.label,
    lat: s.point ? s.point.lat : undefined,
    lng: s.point ? s.point.lng : undefined,
    onChange: (point) => {
      const moved = !s.point || Math.abs(s.point.lat - point.lat) > 1e-6 || Math.abs(s.point.lng - point.lng) > 1e-6;
      s.point = point;
      if (!moved) return;
      if (!fromSearch) s.name = "";
      fromSearch = false;
      s.manual = false;
      paintRadius();
      lookUp(point);
    },
  });
  // A place picked from the suggestions: the pin goes there.
  trAddressSuggest(search, {
    near: () => s.point,
    onPick: async (r) => {
      let place = r;
      if (place.lat === null || place.lat === undefined) {
        try { place = ((await apiRequest(`/api/geocode?${new URLSearchParams({ q: r.name })}`)).data || [])[0] || null; } catch { place = null; }
      }
      if (!place || place.lat === null || place.lat === undefined) {
        picker.note("We couldn't find that place on the map. Tap the map where it is.", true);
        return;
      }
      search.blur(); // closes the phone keyboard
      fromSearch = true;
      s.name = r.name || place.name || place.label || "";
      picker.set(place.lat, place.lng, { zoom: 17, source: "address" });
      if (r.approx) picker.note(r.detail ? `The map doesn't know "${r.detail}", so the pin is ${r.found ? `at ${r.found}` : "on the street"}. Drag it to the exact spot.` : `This exact place isn't on the map, so the pin is at the closest match${r.found ? ` (${r.found})` : ""}. Drag it to the exact spot.`, true);
    },
  });
  search.addEventListener("keydown", (e) => { if (e.key === "Enter") e.preventDefault(); });

  // The distance a driver covers, drawn around the pin.
  function paintRadius({ fit = false } = {}) {
    const map = picker && picker.map;
    const km = opts.radiusKm ? Number(opts.radiusKm()) || 0 : 0;
    if (!map) return;
    if (!s.point || km <= 0) {
      if (circle) { circle.remove(); circle = null; }
      return;
    }
    if (!circle) circle = L.circle([s.point.lat, s.point.lng], { radius: km * 1000, color: "#166534", weight: 2, fillColor: "#22c55e", fillOpacity: 0.1, interactive: false }).addTo(map);
    else circle.setLatLng([s.point.lat, s.point.lng]).setRadius(km * 1000);
    if (fit) map.fitBounds(circle.getBounds(), { padding: [20, 20], animate: true });
  }

  const api = {
    picker,
    map: picker.map,
    paintRadius,
    state: () => ({ point: s.point, province: s.province, district: s.district, label: s.label, busy: s.busy }),
    problem() {
      if (!s.point) return "Search the place or tap the map to place the pin.";
      if (s.busy) return "One moment: finding the place on the map.";
      if (!s.province) return "Please choose the province.";
      if (!s.district) return "Please choose the district.";
      return "";
    },
    focus: () => search.focus(),
  };
  if (s.point) {
    if (s.province && s.district) { s.label = s.label || ""; paintArea(); } else lookUp(s.point);
    paintRadius({ fit: Boolean(opts.radiusKm) });
  }
  return api;
}
