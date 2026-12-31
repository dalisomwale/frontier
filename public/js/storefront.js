// Storefront pieces shared by the home page and Farm Supplies
// (css/storefront.css): section headings, category tiles and product cards
// with add to cart. Plain and minimal: text and
// photos, no decoration. Needs main.js, icons.js, livestock.js, cart.js.

// A section heading: title, and arrows when `arrows` names a row to scroll
// (or "page" arrows the page handles itself, given ids).
function sfHead({ title, sub = "", id, arrows = "", link = null }) {
  return `<div class="sf-head">
    <div class="sf-head-text">
      <h2 ${id ? `id="${id}"` : ""} class="sf-h2">${escapeHtml(title)}</h2>
      ${sub ? `<p class="sf-sub">${escapeHtml(sub)}</p>` : ""}
    </div>
    ${link ? `<a class="sf-head-link" href="${escapeHtml(link.href)}">${escapeHtml(link.text)}</a>` : ""}
    ${arrows ? `<div class="sf-arrows">
      <button type="button" class="sf-arrow" data-arrow="-1" data-for="${arrows}" aria-label="Previous">${uiIcon("chevronLeft")}</button>
      <button type="button" class="sf-arrow" data-arrow="1" data-for="${arrows}" aria-label="Next">${uiIcon("chevronRight")}</button>
    </div>` : ""}
  </div>`;
}

// Arrows that scroll a row of tiles (data-for = the row's id).
function sfBindScrollArrows(root = document) {
  root.querySelectorAll("[data-arrow][data-for]").forEach((b) => {
    const row = document.getElementById(b.dataset.for);
    if (!row || b.dataset.bound || !row.classList.contains("sf-cats")) return;
    b.dataset.bound = "1";
    b.addEventListener("click", () => row.scrollBy({ left: Number(b.dataset.arrow) * Math.max(260, row.clientWidth * 0.8), behavior: "smooth" }));
  });
}

// A category tile: a photo with the name on it.
// The photo is the one uploaded in admin, else one of our animal photos;
// without either, the brand's dark gradient.
const SF_PHOTOS = {
  cattle: "/images/livestock/cattle-fallback.webp",
  goat: "/images/livestock/goat.webp",
  sheep: "/images/livestock/sheep.webp",
  pig: "/images/livestock/pig.webp",
  poultry: "/images/livestock/poultry.webp",
  chicken: "/images/livestock/poultry.webp",
  dairy: "/images/livestock/cattle-fallback.webp",
  beef: "/images/livestock/cattle-fallback.webp",
  cow: "/images/livestock/cattle-fallback.webp",
};
const sfPhotoFor = (name) => SF_PHOTOS[Object.keys(SF_PHOTOS).find((k) => String(name || "").toLowerCase().includes(k))] || "";

function sfCatTile({ href, name, photo, count, title, attrs = "", on = false, fallback = true }) {
  const pic = photo || (fallback ? sfPhotoFor(name) : "");
  return `<a class="sf-cat ${on ? "is-on" : ""} ${pic ? "" : "no-pic"}" href="${escapeHtml(href)}" title="${escapeHtml(title || name)}" ${attrs}>
    ${pic ? `<img src="${escapeHtml(pic)}" alt="" loading="lazy" decoding="async">` : ""}
    <span class="sf-cat-text">
      <span class="sf-cat-name">${escapeHtml(name)}</span>
    </span>
  </a>`;
}

// A product: photo, then type, title, price
// with its unit and where it is collected (its pickup point).
function sfProductCard(l) {
  const url = listingUrl(l.id);
  const priced = hasPrice(l);
  const unit = l.price_unit === "lot" ? "for the lot" : perUnitLabel(l.animal_kind, l.price_unit, l.animal_name, true);
  const cond = l.animal_kind === "equipment" && l.item_condition ? conditionLabel(l.item_condition) : "";
  return `<div class="sf-prod">
    <div class="sf-prod-media">
      <a class="sf-prod-img" href="${url}" tabindex="-1" aria-hidden="true">
        ${l.thumb_path ? `<img src="${escapeHtml(l.thumb_path)}" alt="" loading="lazy" decoding="async">` : `<span class="sf-prod-none">No photo</span>`}
      </a>
      ${cond ? `<span class="sf-prod-tag">${escapeHtml(cond)}</span>` : ""}
      ${l.verification === "verified" ? `<span class="sf-prod-verified">${uiIcon("check")}Verified</span>` : ""}
    </div>
    <span class="sf-prod-type">${escapeHtml([l.animal_name, l.category_name].filter(Boolean).join(" · "))}</span>
    <a class="sf-prod-title" href="${url}">${escapeHtml(l.title)}</a>
    <span class="sf-prod-price">${priced ? `${kwacha(l.price)}<small>${escapeHtml(unit)}</small>` : `<small class="is-request">Price on request</small>`}</span>
    <span class="sf-prod-loc">${l.pickup ? `<span class="sf-prod-pin">${uiIcon("location")}</span>` : ""}${escapeHtml(sfPickupText(l))}</span>
  </div>`;
}

// Add to Cart on the cards in `container` (`items`: the listings shown).
// Call once per container; new cards can be added later (pass them too).
function sfBindProducts(container, items) {
  container._sfItems = container._sfItems || new Map();
  items.forEach((l) => container._sfItems.set(String(l.id), l));
  if (container._sfBound) return;
  container._sfBound = true;
  container.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-sf-add]");
    if (!btn) return;
    e.preventDefault();
    const l = container._sfItems.get(btn.dataset.sfAdd);
    if (!l) return;
    // Already in the cart: one more (a lot is bought whole, so it stays as is).
    const line = readCart().find((x) => Number(x.id) === Number(l.id));
    const lot = l.price_unit === "lot";
    const max = Number(l.quantity) || 1;
    addToCart(l.id, lot ? max : Math.min(max, (line ? Number(line.qty) : 0) + 1));
    if (typeof updateCartBadges === "function") updateCartBadges();
    if (typeof showCartToast === "function") showCartToast(l.title);
  });
}

function sfSkeletons(n = 8) {
  return Array.from({ length: n }, () => `<div class="sf-prod is-skel"><span class="sf-prod-media"></span><span class="sf-skel"></span><span class="sf-skel is-short"></span></div>`).join("");
}

// Product lists show 5 rows a page, then Previous / Next. A row is as long
// as .sf-products makes it: 4 on computers, 3 on tablets, 2 on phones.
const SF_ROWS = 5;
const SF_NARROW = ["(max-width: 767px)", "(max-width: 1023px)"];
function sfPageSize() {
  const cols = matchMedia(SF_NARROW[0]).matches ? 2 : matchMedia(SF_NARROW[1]).matches ? 3 : 4;
  return cols * SF_ROWS;
}
// When the row length changes (a phone turned, a window resized), so does
// the page size: callback() reloads the list.
function sfOnPageSizeChange(callback) {
  let size = sfPageSize();
  SF_NARROW.forEach((q) => matchMedia(q).addEventListener("change", () => {
    if (sfPageSize() !== size) { size = sfPageSize(); callback(); }
  }));
}

// Page numbers to show: the first, the last and those around the current
// one, with "gap" where some are left out.
function sfPageList(current, total) {
  const pages = new Set([1, total, current, current - 1, current + 1]);
  if (current <= 3) [2, 3, 4].forEach((n) => pages.add(n));
  if (current >= total - 2) [total - 1, total - 2, total - 3].forEach((n) => pages.add(n));
  const sorted = [...pages].filter((n) => n >= 1 && n <= total).sort((x, y) => x - y);
  const out = [];
  sorted.forEach((n, i) => {
    if (i && n - sorted[i - 1] > 1) out.push(n - sorted[i - 1] === 2 ? n - 1 : "gap");
    out.push(n);
  });
  return out;
}

// Previous, the page numbers ("Page 2 of 5" on phones) and Next under a
// product list. Empty when everything fits on one page.
function sfPager(host, { current, total, onPage, label = "Pages" }) {
  if (!total || total <= 1) { host.innerHTML = ""; return; }
  const arrow = (dir) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${dir === "prev" ? "m15 18-6-6 6-6" : "m9 18 6-6-6-6"}"/></svg>`;
  host.innerHTML = `
    <nav class="pager" aria-label="${escapeHtml(label)}">
      <button type="button" class="pager-btn pager-step" data-page="${current - 1}" ${current <= 1 ? "disabled" : ""} aria-label="Previous page">${arrow("prev")}<span>Previous</span></button>
      <div class="pager-pages">
        ${sfPageList(current, total).map((n) => n === "gap"
          ? `<span class="pager-gap" aria-hidden="true">…</span>`
          : `<button type="button" class="pager-btn ${n === current ? "is-current" : ""}" data-page="${n}" ${n === current ? 'aria-current="page"' : ""} aria-label="Page ${n}">${n}</button>`).join("")}
      </div>
      <span class="pager-of">Page ${current} of ${total}</span>
      <button type="button" class="pager-btn pager-step" data-page="${current + 1}" ${current >= total ? "disabled" : ""} aria-label="Next page"><span>Next</span>${arrow("next")}</button>
    </nav>`;
  host.querySelectorAll("[data-page]").forEach((btn) => btn.addEventListener("click", () => {
    const page = Number(btn.dataset.page);
    if (!page || page === current || page < 1 || page > total) return;
    onPage(page);
  }));
}

// Pickup points: where products are collected from. The customer's "Near
// me" position is kept for the visit, so every filter on the site can use it.
let sfNearPoint = (() => {
  try {
    const p = JSON.parse(sessionStorage.getItem("sfNear") || "null");
    return p && Number.isFinite(p.lat) && Number.isFinite(p.lng) ? p : null;
  } catch {
    return null;
  }
})();
function sfNear() {
  return sfNearPoint;
}
function sfLocate() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error("Your browser can't share your location."));
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        sfNearPoint = { lat: Math.round(pos.coords.latitude * 1e4) / 1e4, lng: Math.round(pos.coords.longitude * 1e4) / 1e4 };
        try { sessionStorage.setItem("sfNear", JSON.stringify(sfNearPoint)); } catch { /* private mode */ }
        resolve(sfNearPoint);
      },
      (err) => reject(new Error(err && err.code === 1 ? "Allow location access in your browser to see pickup points near you." : "We couldn't find your location. Please try again.")),
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 10 * 60 * 1000 },
    );
  });
}
// Adds the pickup filter to API params: "near" (nearest first) or a pickup point.
function sfApplyPickup(params, value) {
  if (value === "near") {
    if (sfNearPoint) params.set("near", `${sfNearPoint.lat},${sfNearPoint.lng}`);
  } else if (value) params.set("pickup", value);
  return params;
}
// Where a product is collected: "Chongwe Branch" / "Chongwe", and how far
// when "Near me" is on ("Chongwe · 12 km").
function sfPickupText(l) {
  const p = l.pickup;
  if (!p) return l.location || "";
  const km = p.km !== undefined && p.km !== null ? (p.km < 1 ? "under 1 km" : `${p.km < 10 ? p.km : Math.round(p.km)} km`) : "";
  return km ? `${p.label} · ${km}` : p.label;
}

// The "Pickup point" button and its list: Near me, All, then the pickup
// points that have products (grouped by province; nearest first once Near me
// is on). `query()`: the params for /api/pickups (kind, category...).
// onChange(value): "" | "near" | a pickup point's key.
function sfPickupFilter(wrap, { value = "", query = () => new URLSearchParams(), onChange }) {
  const state = { value, points: null, label: "", note: "", busy: false };
  wrap.classList.add("lv-prov");
  wrap.innerHTML = `
    <button type="button" class="lv-prov-btn" aria-haspopup="true" aria-expanded="false" aria-label="Filter by pickup point">
      <span class="lv-prov-icon">${uiIcon("location")}</span><span class="lv-prov-text">Pickup point</span><span class="lv-prov-dot" hidden></span>
    </button>
    <div class="lv-prov-pop lv-pick-pop" hidden></div>`;
  const btn = wrap.querySelector(".lv-prov-btn");
  const pop = wrap.querySelector(".lv-prov-pop");
  const check = `<span class="lv-prov-check">${uiIcon("check")}</span>`;
  const isOpen = () => !pop.hidden;
  const setOpen = (open) => {
    pop.hidden = !open;
    btn.setAttribute("aria-expanded", String(open));
    if (open && !state.points) load();
  };
  let request = 0;
  async function load() {
    const mine = ++request;
    try {
      const points = (await apiRequest(`/api/pickups?${query()}`)).data;
      if (mine !== request) return;
      state.points = points;
    } catch {
      if (mine === request) state.points = [];
    }
    render();
  }
  const kmTo = (p) => {
    if (!sfNearPoint || p.lat === null || p.lat === undefined) return null;
    const r = (d) => (d * Math.PI) / 180;
    const h = Math.sin(r(p.lat - sfNearPoint.lat) / 2) ** 2 + Math.cos(r(sfNearPoint.lat)) * Math.cos(r(p.lat)) * Math.sin(r(p.lng - sfNearPoint.lng) / 2) ** 2;
    return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
  };
  const item = (v, label, extra = "") => `<button type="button" class="lv-prov-item ${v === state.value ? "is-active" : ""}" data-pick="${escapeHtml(v)}">
      <span class="lv-pick-label">${escapeHtml(label)}${extra ? `<small>${escapeHtml(extra)}</small>` : ""}</span>${v === state.value ? check : ""}</button>`;
  function render() {
    const chosen = state.value && state.value !== "near" && state.points ? state.points.find((p) => p.key === state.value) : null;
    if (chosen) state.label = chosen.label;
    else if (state.value && /^(town|at):/.test(state.value)) state.label = state.value.replace(/^(town|at):/, "");
    const text = state.value === "near" ? "Near me" : state.value ? state.label || "Pickup point" : "Pickup point";
    btn.querySelector(".lv-prov-text").textContent = text;
    btn.querySelector(".lv-prov-dot").hidden = !state.value;
    btn.classList.toggle("has-value", Boolean(state.value));
    btn.setAttribute("aria-label", state.value ? `Pickup point: ${text}` : "Filter by pickup point");
    let list;
    if (!state.points) list = `<p class="lv-pick-note">Loading…</p>`;
    else if (!state.points.length) list = `<p class="lv-pick-note">No pickup points yet.</p>`;
    else if (sfNearPoint && state.value === "near") {
      list = state.points
        .map((p) => ({ p, km: kmTo(p) }))
        .sort((a, b) => (a.km === null) - (b.km === null) || (a.km || 0) - (b.km || 0))
        .map(({ p, km }) => item(p.key, p.label, km === null ? "" : `${km < 10 ? km.toFixed(1) : Math.round(km)} km`))
        .join("");
    } else {
      const order = (pr) => (ZAMBIA_PROVINCES.indexOf(pr) < 0 ? 99 : ZAMBIA_PROVINCES.indexOf(pr));
      const groups = new Map();
      [...state.points].sort((a, b) => order(a.province) - order(b.province) || a.label.localeCompare(b.label)).forEach((p) => {
        const g = p.province ? `${p.province} Province` : "Other";
        if (!groups.has(g)) groups.set(g, []);
        groups.get(g).push(p);
      });
      list = [...groups].map(([g, ps]) => `<p class="lv-pick-group">${escapeHtml(g)}</p>${ps.map((p) => item(p.key, p.label)).join("")}`).join("");
    }
    pop.innerHTML = `<p class="lv-prov-title">Pickup point</p>
      <button type="button" class="lv-prov-item lv-pick-near ${state.value === "near" ? "is-active" : ""}" data-pick="near" ${state.busy ? "disabled" : ""}>
        <span class="lv-pick-label"><span class="lv-pick-icon">${uiIcon("location")}</span>${state.busy ? "Finding you…" : "Near me"}</span>${state.value === "near" ? check : ""}
      </button>
      ${state.note ? `<p class="lv-pick-note is-warn" role="alert">${escapeHtml(state.note)}</p>` : ""}
      ${item("", "All pickup points")}
      ${list}`;
  }
  async function choose(v) {
    if (v === "near") {
      state.note = "";
      state.busy = true;
      render();
      try {
        await sfLocate();
      } catch (error) {
        state.busy = false;
        state.note = error.message;
        return render();
      }
      state.busy = false;
    }
    setOpen(false);
    const changed = v !== state.value || v === "near";
    state.value = v;
    render();
    if (changed) onChange(v);
  }
  btn.addEventListener("click", (e) => { e.stopPropagation(); setOpen(!isOpen()); });
  pop.addEventListener("click", (e) => {
    e.stopPropagation();
    const b = e.target.closest("[data-pick]");
    if (b && !b.disabled) choose(b.dataset.pick);
  });
  document.addEventListener("click", (e) => { if (!wrap.contains(e.target)) setOpen(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") setOpen(false); });
  // A pickup point chosen before Near me can't be used any more: drop it.
  if (state.value === "near" && !sfNearPoint) state.value = "";
  if (state.value && state.value !== "near") load();
  render();
  return {
    get value() { return state.value; },
    set(v) { state.value = v || ""; render(); },
    // The products shown changed (another type, say): reload the list.
    refresh() { state.points = null; if (isOpen() || (state.value && state.value !== "near")) load(); else render(); },
    apply(params) { return sfApplyPickup(params, state.value); },
  };
}

// A filter row like the livestock one: choice chips on the left (`options`:
// [[value, label], ...]) and a Pickup point button on the right. Calls
// onChange({ value, pickup }) after each change; `query(value)` gives the
// /api/pickups params for a chip.
function sfFilterBar(host, { options, value = "", pickup = "", label = "Filter", query = () => new URLSearchParams(), onChange }) {
  const state = { value, pickup };
  host.classList.add("lv-bar");
  host.innerHTML = `
    <div class="lv-types" role="group" aria-label="${escapeHtml(label)}"></div>
    <div class="lv-prov"></div>`;
  const types = host.querySelector(".lv-types");
  const picker = sfPickupFilter(host.querySelector(".lv-prov"), {
    value: pickup,
    query: () => query(state.value),
    onChange: (v) => { state.pickup = v; onChange({ ...state }); },
  });
  state.pickup = picker.value;
  function render() {
    types.innerHTML = options.map(([v, l]) => `<button type="button" class="lv-type ${v === state.value ? "is-active" : ""}" data-v="${escapeHtml(v)}" aria-pressed="${v === state.value}">${escapeHtml(l)}</button>`).join("");
  }
  types.addEventListener("click", (e) => {
    const b = e.target.closest("[data-v]");
    if (!b || b.dataset.v === state.value) return;
    state.value = b.dataset.v;
    render();
    picker.refresh();
    onChange({ ...state });
  });
  render();
  return {
    set(next) { Object.assign(state, next); if ("pickup" in next) picker.set(next.pickup); render(); },
    get pickup() { return state.pickup; },
  };
}
