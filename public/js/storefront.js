// Storefront pieces shared by the home page and Farm Supplies
// (css/storefront.css): the featured banner, section headings, category
// tiles and product cards with add to cart. Plain and minimal: text and
// photos, no decoration. Needs main.js, icons.js, livestock.js, cart.js.

// The banner: fills `host` (the page's first .page-hero). Slides through
// the newest `listings` with a photo; without any, shows `fallback`
// ({ title, sub, image, href }).
function sfHero(host, { listings = [], fallback, label = "New on Frontier", home = false } = {}) {
  host.className = `page-hero is-bleed sf-hero${home ? " is-home" : ""}`;
  host.setAttribute("aria-roledescription", "carousel");
  host.setAttribute("aria-label", "Featured");
  host.removeAttribute("style");
  host.innerHTML = `
    <div class="sf-hero-inner">
      <div class="sf-hero-copy" data-copy>
        <p class="sf-label" data-label>${escapeHtml(label)}</p>
        <h1 class="sf-hero-title" data-title></h1>
        <p class="sf-hero-sub" data-sub></p>
        <p class="sf-hero-price" data-price hidden></p>
        <a class="sf-btn" data-btn href="#">Shop Now</a>
      </div>
      <a class="sf-hero-pic" data-pic href="#"></a>
    </div>
    <div class="sf-dots" data-dots></div>`;
  const $ = (k) => host.querySelector(`[data-${k}]`);
  const slides = listings.filter((l) => l.thumb_path).slice(0, 4);
  let index = 0;
  let timer = null;

  function show(i) {
    index = (i + slides.length) % slides.length;
    const l = slides[index];
    $("copy").classList.remove("is-in"); void $("copy").offsetWidth; $("copy").classList.add("is-in");
    $("label").textContent = isSupply(l.animal_kind) ? `New in ${KIND_NAMES[l.animal_kind] || "Farm Supplies"}` : label;
    $("title").textContent = l.title;
    $("sub").textContent = [l.animal_name, l.category_name, l.location].filter(Boolean).join(" · ");
    const priced = hasPrice(l);
    $("price").hidden = !priced;
    $("price").innerHTML = priced
      ? `${kwacha(l.price)} <span>${escapeHtml(l.price_unit === "lot" ? "for the lot" : perUnitLabel(l.animal_kind, l.price_unit, l.animal_name))}</span>`
      : "";
    $("btn").href = listingUrl(l.id);
    $("pic").href = listingUrl(l.id);
    $("pic").innerHTML = `<img src="${escapeHtml(l.image_path || l.thumb_path)}" alt="${escapeHtml(l.title)}" decoding="async">`;
    host.querySelectorAll("[data-dots] button").forEach((d, k) => { d.classList.toggle("is-active", k === index); d.setAttribute("aria-current", String(k === index)); });
  }
  function restart() {
    clearInterval(timer);
    if (slides.length > 1 && !matchMedia("(prefers-reduced-motion: reduce)").matches) timer = setInterval(() => show(index + 1), 6000);
  }

  if (slides.length) {
    $("dots").innerHTML = slides.length > 1 ? slides.map((_, k) => `<button type="button" aria-label="Show item ${k + 1}"></button>`).join("") : "";
    $("dots").querySelectorAll("button").forEach((d, k) => d.addEventListener("click", () => { show(k); restart(); }));
    show(0);
    restart();
  } else if (fallback) {
    $("title").textContent = fallback.title || "";
    $("sub").textContent = fallback.sub || "";
    $("btn").href = fallback.href || "#";
    $("pic").href = fallback.href || "#";
    if (fallback.image) $("pic").innerHTML = `<img src="${escapeHtml(fallback.image)}" alt="" decoding="async">`;
    else host.classList.add("no-pic");
  }
  if (typeof fitPageHero === "function") fitPageHero();
}

// A section heading: title, and arrows when `arrows` names a row to scroll
// (or "page" arrows the page handles itself, given ids).
function sfHead({ title, id, arrows = "", link = null }) {
  return `<div class="sf-head">
    <h2 ${id ? `id="${id}"` : ""} class="sf-h2">${escapeHtml(title)}</h2>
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

// A category tile: the photo uploaded in admin (if any) and the name, with
// how many are listed.
function sfCatTile({ href, name, photo, count, title, attrs = "", on = false }) {
  const n = Number(count || 0);
  return `<a class="sf-cat ${on ? "is-on" : ""} ${photo ? "" : "no-pic"}" href="${escapeHtml(href)}" title="${escapeHtml(title || name)}" ${attrs}>
    ${photo ? `<span class="sf-cat-pic"><img src="${escapeHtml(photo)}" alt="" loading="lazy" decoding="async"></span>` : ""}
    <span class="sf-cat-name">${escapeHtml(name)}</span>
    ${count !== undefined ? `<span class="sf-cat-count">${n ? `${n.toLocaleString()} listed` : "None listed yet"}</span>` : ""}
  </a>`;
}

// A product: photo (Add to Cart over it on hover), then type, title, price
// with its unit and province.
function sfProductCard(l) {
  const url = listingUrl(l.id);
  const priced = hasPrice(l);
  const unit = l.price_unit === "lot" ? "for the lot" : perUnitLabel(l.animal_kind, l.price_unit, l.animal_name, true);
  const cond = l.animal_kind === "equipment" && l.item_condition ? conditionLabel(l.item_condition) : "";
  const added = typeof inCart === "function" && inCart(l.id);
  return `<div class="sf-prod">
    <div class="sf-prod-media">
      <a class="sf-prod-img" href="${url}" tabindex="-1" aria-hidden="true">
        ${l.thumb_path ? `<img src="${escapeHtml(l.thumb_path)}" alt="" loading="lazy" decoding="async">` : `<span class="sf-prod-none">No photo</span>`}
      </a>
      ${cond ? `<span class="sf-prod-tag">${escapeHtml(cond)}</span>` : ""}
      ${priced ? `<button type="button" class="sf-prod-add ${added ? "is-in" : ""}" data-sf-add="${l.id}">${added ? "In Cart" : "Add to Cart"}</button>` : ""}
    </div>
    <span class="sf-prod-type">${escapeHtml([l.animal_name, l.category_name].filter(Boolean).join(" · "))}${l.verification === "verified" ? ` · <span class="sf-prod-verified">Verified</span>` : ""}</span>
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
    if (inCart(l.id)) { window.location.href = "/cart"; return; }
    addToCart(l.id, l.price_unit === "lot" ? Number(l.quantity) || 1 : 1);
    if (typeof updateCartBadges === "function") updateCartBadges();
    if (typeof showCartToast === "function") showCartToast(l.title);
    btn.classList.add("is-in");
    btn.textContent = "In Cart";
  });
}

function sfSkeletons(n = 8) {
  return Array.from({ length: n }, () => `<div class="sf-prod is-skel"><span class="sf-prod-media"></span><span class="sf-skel"></span><span class="sf-skel is-short"></span></div>`).join("");
}
