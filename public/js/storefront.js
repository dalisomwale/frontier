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

// A product: photo (Add to Cart over it on hover), then type, title, price
// with its unit and province.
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
      ${priced ? `<button type="button" class="sf-prod-add" data-sf-add="${l.id}">Add to Cart</button>` : ""}
    </div>
    <span class="sf-prod-type">${escapeHtml([l.animal_name, l.category_name].filter(Boolean).join(" · "))}</span>
    <a class="sf-prod-title" href="${url}">${escapeHtml(l.title)}</a>
    <span class="sf-prod-price">${priced ? `${kwacha(l.price)}<small>${escapeHtml(unit)}</small>` : `<small class="is-request">Price on request</small>`}</span>
    <span class="sf-prod-loc">${escapeHtml(l.location || "")}</span>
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

// A filter row like the livestock one: choice chips on the left (`options`:
// [[value, label], ...]) and a Province button on the right. Calls
// onChange({ value, province }) after each change.
function sfFilterBar(host, { options, value = "", province = "", label = "Filter", onChange }) {
  const state = { value, province };
  host.classList.add("lv-bar");
  host.innerHTML = `
    <div class="lv-types" role="group" aria-label="${escapeHtml(label)}"></div>
    <div class="lv-prov">
      <button type="button" class="lv-prov-btn" aria-haspopup="true" aria-expanded="false" aria-label="Filter by province">
        <span class="lv-prov-icon">${uiIcon("filter")}</span><span class="lv-prov-text">Province</span><span class="lv-prov-dot" hidden></span>
      </button>
      <div class="lv-prov-pop" hidden></div>
    </div>`;
  const types = host.querySelector(".lv-types");
  const btn = host.querySelector(".lv-prov-btn");
  const pop = host.querySelector(".lv-prov-pop");
  const setOpen = (open) => { pop.hidden = !open; btn.setAttribute("aria-expanded", String(open)); };
  function render() {
    types.innerHTML = options.map(([v, l]) => `<button type="button" class="lv-type ${v === state.value ? "is-active" : ""}" data-v="${escapeHtml(v)}" aria-pressed="${v === state.value}">${escapeHtml(l)}</button>`).join("");
    btn.querySelector(".lv-prov-text").textContent = state.province || "Province";
    btn.querySelector(".lv-prov-dot").hidden = !state.province;
    btn.classList.toggle("has-value", Boolean(state.province));
    const check = `<span class="lv-prov-check">${uiIcon("check")}</span>`;
    pop.innerHTML = `<p class="lv-prov-title">Province</p>` + [["", "All provinces"], ...ZAMBIA_PROVINCES.map((p) => [p, p])]
      .map(([v, l]) => `<button type="button" class="lv-prov-item ${v === state.province ? "is-active" : ""}" data-p="${escapeHtml(v)}">${escapeHtml(l)}${v === state.province ? check : ""}</button>`)
      .join("");
  }
  types.addEventListener("click", (e) => {
    const b = e.target.closest("[data-v]");
    if (!b || b.dataset.v === state.value) return;
    state.value = b.dataset.v;
    render();
    onChange({ ...state });
  });
  btn.addEventListener("click", (e) => { e.stopPropagation(); setOpen(pop.hidden); });
  pop.addEventListener("click", (e) => {
    const b = e.target.closest("[data-p]");
    if (!b) return;
    setOpen(false);
    if (b.dataset.p === state.province) return;
    state.province = b.dataset.p;
    render();
    onChange({ ...state });
  });
  document.addEventListener("click", (e) => { if (!host.contains(e.target)) setOpen(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") setOpen(false); });
  render();
  return { set(next) { Object.assign(state, next); render(); } };
}
