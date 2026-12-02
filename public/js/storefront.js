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

// A category tile: a photo with the name and how many are listed on it.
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
  const n = Number(count || 0);
  const pic = photo || (fallback ? sfPhotoFor(name) : "");
  return `<a class="sf-cat ${on ? "is-on" : ""} ${pic ? "" : "no-pic"}" href="${escapeHtml(href)}" title="${escapeHtml(title || name)}" ${attrs}>
    ${pic ? `<img src="${escapeHtml(pic)}" alt="" loading="lazy" decoding="async">` : ""}
    <span class="sf-cat-text">
      <span class="sf-cat-name">${escapeHtml(name)}</span>
      ${count !== undefined ? `<span class="sf-cat-count">${n ? `${n.toLocaleString()} listed` : "None listed yet"}</span>` : ""}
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
