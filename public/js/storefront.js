// Storefront pieces shared by the home page and Farm Supplies (css/storefront.css):
// the sliding featured-products banner, category tiles, product cards with
// add to cart, and section headings. Needs main.js, icons.js, livestock.js, cart.js.

// The banner: replaces the page's first banner (.page-hero) or fills
// `host`. Slides through `listings` that have a photo; without any, shows
// `fallback` ({ title, sub, image, emoji, href }).
function sfHero(host, { listings = [], fallback, tag = "New on Frontier", count = 0, faces = ["🐄", "🐐", "🌾"], home = false } = {}) {
  host.className = `page-hero is-bleed sf-hero${home ? " is-home" : ""}`;
  host.setAttribute("aria-roledescription", "carousel");
  host.setAttribute("aria-label", "Featured");
  host.removeAttribute("style");
  host.innerHTML = `
    <div class="sf-hero-inner">
      <div class="sf-hero-copy" data-copy>
        <p class="sf-tag"><span class="sf-tag-dot">🔥</span><span data-tag>${escapeHtml(tag)}</span></p>
        <h1 class="sf-hero-title" data-title></h1>
        <p class="sf-hero-sub" data-sub></p>
        <div class="sf-hero-actions">
          <a class="sf-shop" data-btn href="#">${uiIcon("cart")}Shop Now</a>
          ${count ? `<div class="sf-proof"><span class="sf-faces">${faces.map((f) => `<i>${f}</i>`).join("")}</span><span><strong>${Number(count).toLocaleString()}+</strong><small>listings on Frontier</small></span></div>` : ""}
        </div>
      </div>
      <div class="sf-hero-media" data-media>
        <span class="sf-hero-stripe" aria-hidden="true"></span>
        <a class="sf-hero-pic" data-pic href="#"></a>
        <span class="sf-hero-price" data-price hidden></span>
        <span class="sf-hero-mini" data-mini hidden></span>
      </div>
    </div>
    <div class="sf-dots" data-dots></div>`;
  const $ = (k) => host.querySelector(`[data-${k}]`);
  const slides = listings.filter((l) => l.thumb_path).slice(0, 4);
  let index = 0;
  let timer = null;

  function show(i) {
    index = (i + slides.length) % slides.length;
    const l = slides[index];
    [$("copy"), $("media")].forEach((el) => { el.classList.remove("is-in"); void el.offsetWidth; el.classList.add("is-in"); });
    if (l.animal_kind && l.animal_kind !== "livestock") $("tag").textContent = `New in ${KIND_NAMES[l.animal_kind] || "Farm Supplies"}`;
    else $("tag").textContent = tag;
    $("title").textContent = l.title;
    $("sub").textContent = [l.animal_name, l.category_name, l.location].filter(Boolean).join(" · ");
    $("btn").href = listingUrl(l.id);
    $("pic").href = listingUrl(l.id);
    $("pic").innerHTML = `<img src="${escapeHtml(l.image_path || l.thumb_path)}" alt="${escapeHtml(l.title)}" decoding="async">`;
    const priced = hasPrice(l);
    $("price").hidden = !priced;
    $("price").innerHTML = priced
      ? `<small>${l.price_unit === "lot" ? "For the lot" : "From"}</small><b>${kwacha(l.price)}</b>${l.price_unit === "lot" ? "" : `<small>${escapeHtml(perUnitLabel(l.animal_kind, l.price_unit, l.animal_name, true))}</small>`}`
      : "";
    const next = slides[(index + 1) % slides.length];
    $("mini").hidden = slides.length < 2;
    $("mini").innerHTML = slides.length > 1 ? `<img src="${escapeHtml(next.thumb_path)}" alt="" decoding="async">` : "";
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
    $("title").innerHTML = fallback.titleHtml || escapeHtml(fallback.title || "");
    $("sub").textContent = fallback.sub || "";
    $("btn").href = fallback.href || "#";
    $("pic").href = fallback.href || "#";
    $("pic").innerHTML = fallback.image
      ? `<img src="${escapeHtml(fallback.image)}" alt="" decoding="async">`
      : `<span class="sf-hero-emoji">${fallback.emoji || "🌾"}</span>`;
  }
  if (typeof fitPageHero === "function") fitPageHero();
}

// A section heading: small coloured label, title, and optional arrows.
function sfHead({ icon, emoji, label, title, id, tone = "", arrows = "" }) {
  return `<div class="sf-head">
    <div>
      <p class="sf-eyebrow ${tone}"><span class="sf-eyebrow-ico">${icon ? uiIcon(icon) : emoji || ""}</span>${escapeHtml(label)}</p>
      <h2 ${id ? `id="${id}"` : ""} class="sf-h2">${escapeHtml(title)}</h2>
    </div>
    ${arrows ? `<div class="sf-arrows">
      <button type="button" class="sf-arrow" data-arrow="-1" data-for="${arrows}" aria-label="Previous">${uiIcon("chevronLeft")}</button>
      <button type="button" class="sf-arrow" data-arrow="1" data-for="${arrows}" aria-label="Next">${uiIcon("chevronRight")}</button>
    </div>` : ""}
  </div>`;
}

// Arrows that scroll a row (data-for = the row's id).
function sfBindScrollArrows(root = document) {
  root.querySelectorAll("[data-arrow][data-for]").forEach((b) => {
    const row = document.getElementById(b.dataset.for);
    if (!row || b.dataset.bound || !row.classList.contains("sf-cats")) return;
    b.dataset.bound = "1";
    b.addEventListener("click", () => row.scrollBy({ left: Number(b.dataset.arrow) * Math.max(260, row.clientWidth * 0.8), behavior: "smooth" }));
  });
}

// A category tile: icon (or the photo uploaded in admin) and name.
function sfCatTile({ href, name, photo, emoji, title, attrs = "", on = false }) {
  return `<a class="sf-cat ${on ? "is-on" : ""}" href="${escapeHtml(href)}" title="${escapeHtml(title || name)}" ${attrs}>
    <span class="sf-cat-ico">${photo ? `<img src="${escapeHtml(photo)}" alt="" loading="lazy" decoding="async">` : emoji || "🌾"}</span>
    <span class="sf-cat-name">${escapeHtml(name)}</span>
  </a>`;
}

const SF_ANIMAL_ICONS = [
  [/cattle|cow|beef|dairy|bull/i, "🐄"], [/goat/i, "🐐"], [/sheep|lamb/i, "🐑"], [/pig|swine|hog/i, "🐖"],
  [/poultry|chicken|broiler|layer|hen/i, "🐔"], [/duck/i, "🦆"], [/turkey/i, "🦃"], [/rabbit/i, "🐇"],
  [/fish|tilapia/i, "🐟"], [/horse|donkey/i, "🐎"],
];
const sfAnimalIcon = (name) => (SF_ANIMAL_ICONS.find(([re]) => re.test(name || "")) || [null, "🐾"])[1];

// A product: photo on a grey box (badge, Verified, Add to Cart on hover),
// then type, title, price with its unit and province.
function sfProductCard(l) {
  const url = listingUrl(l.id);
  const priced = hasPrice(l);
  const supply = isSupply(l.animal_kind);
  const unit = l.price_unit === "lot" ? "for the lot" : perUnitLabel(l.animal_kind, l.price_unit, l.animal_name, true);
  const badge = l.animal_kind === "equipment" && l.item_condition ? conditionLabel(l.item_condition)
    : supply ? (KIND_NAMES[l.animal_kind] || "").split(" ")[0] : (l.livestock_type || "");
  const added = typeof inCart === "function" && inCart(l.id);
  const icon = supply ? feedIcon(l.animal_name || "") : sfAnimalIcon(l.animal_name);
  return `<div class="sf-prod">
    <div class="sf-prod-media">
      <a class="sf-prod-img" href="${url}" tabindex="-1" aria-hidden="true">
        ${l.thumb_path ? `<img src="${escapeHtml(l.thumb_path)}" alt="" loading="lazy" decoding="async">` : `<span class="sf-prod-emoji">${icon}</span>`}
      </a>
      ${badge ? `<span class="sf-prod-badge">${escapeHtml(badge)}</span>` : ""}
      ${l.verification === "verified" ? `<span class="sf-prod-verified">${uiIcon("check")}Verified</span>` : ""}
      ${priced ? `<button type="button" class="sf-prod-add ${added ? "is-in" : ""}" data-sf-add="${l.id}">${uiIcon(added ? "check" : "cart")}${added ? "In Cart" : "Add to Cart"}</button>` : ""}
    </div>
    <span class="sf-prod-type">${escapeHtml([l.animal_name, l.category_name].filter(Boolean).join(" · "))}</span>
    <a class="sf-prod-title" href="${url}">${escapeHtml(l.title)}</a>
    <span class="sf-prod-price">${priced ? `${kwacha(l.price)}<small>${escapeHtml(unit)}</small>` : `<small class="is-request">Price on request</small>`}</span>
    <span class="sf-prod-loc">${uiIcon("location")}${escapeHtml(l.location || "")}</span>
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
    btn.innerHTML = `${uiIcon("check")}In Cart`;
  });
}

function sfSkeletons(n = 8) {
  return Array.from({ length: n }, () => `<div class="sf-prod is-skel"><span class="sf-prod-media"></span><span class="sf-skel"></span><span class="sf-skel is-short"></span></div>`).join("");
}
