// The home page hero. It opens with the grazing-cattle video; then each
// category below that has photos gets its own slide (with its own headline
// and buttons, in index.html). A category with several photos shows the
// next one each time its slide comes round. Add photos to
// /images/hero/ and list them here; a category with none is left out.
const HERO_VIDEO = { video: "/images/hero/hero-reel-1.mp4", src: "/images/hero/hero-reel-1.webp", alt: "Video of cattle grazing in a meadow in the evening light" };
const HERO_CATEGORY_PHOTOS = {
  cattle: [
    { src: "/images/hero/slide-jersey-heifer.webp", alt: "A Jersey heifer with an ear tag grazing beside a wooden fence" },
    { src: "/images/hero/slide-jersey-herd.webp", alt: "A herd of Jersey heifers on green pasture" },
  ],
  // The photos below are from Unsplash (free to use under the Unsplash License).
  goats: [{ src: "/images/hero/slide-goats.webp", alt: "A brown, black and white goat looking at the camera in a farmyard" }],
  sheep: [{ src: "/images/hero/slide-sheep.webp", alt: "A flock of sheep in a green field facing the camera" }],
  pigs: [{ src: "/images/hero/slide-pigs.webp", alt: "Two pigs looking over a pen fence" }],
  poultry: [{ src: "/images/hero/slide-poultry.webp", alt: "Brown hens on green grass" }],
  pets: [{ src: "/images/hero/slide-pets.webp", alt: "A young dog sitting outside a fenced yard" }],
  feed: [{ src: "/images/hero/slide-feed.webp", alt: "Round hay bales in a harvested field at sunset" }],
  manure: [{ src: "/images/hero/slide-manure.webp", alt: "Hands holding rich, dark compost" }],
  equipment: [{ src: "/images/hero/slide-equipment.webp", alt: "A green tractor in a ploughed field at dusk" }],
};

const ANIMAL_PHOTOS = {
  cattle: { src: () => unsplashUrl("photo-1735837844277-e1206881f9c9", 900, 675), alt: "A herd of cattle beside water" },
  goats: { src: () => "/images/livestock/goat.webp", alt: "A brown goat looking at the camera" },
  sheep: { src: () => "/images/livestock/sheep.webp", alt: "Sheep grazing" },
  pigs: { src: () => "/images/livestock/pig.webp", alt: "A pig on a farm" },
  poultry: { src: () => "/images/livestock/poultry.webp", alt: "A brown hen on grass" },
  default: { src: () => "/images/livestock/cattle-fallback.webp", alt: "Livestock" },
};

function unsplashUrl(id, width, height) {
  const params = new URLSearchParams({ auto: "format", fit: "crop", w: String(width), q: "70" });
  if (height) params.set("h", String(height));
  return `https://images.unsplash.com/${id}?${params}`;
}

function viewportImageWidth(max = 2000) {
  const px = Math.ceil((window.innerWidth * Math.min(window.devicePixelRatio || 1, 2)) / 400) * 400;
  return Math.min(max, Math.max(800, px));
}

function animalPhoto(animal) {
  return ANIMAL_PHOTOS[String(animal.name || "").toLowerCase()] || ANIMAL_PHOTOS.default;
}

function listingUrl(id) {
  return `/listing?id=${encodeURIComponent(id)}`;
}

function cardImage(item) {
  if (!item.thumb_path) return livestockFallbackMedia();
  const srcset = item.image_path ? `${item.thumb_path} 640w, ${item.image_path} 1600w` : "";
  return `<img src="${escapeHtml(item.thumb_path)}" ${srcset ? `srcset="${escapeHtml(srcset)}"` : ""}
    sizes="(min-width:1024px) 25vw, (min-width:768px) 33vw, 50vw"
    alt="${escapeHtml(item.title)}" loading="lazy" decoding="async" width="640" height="480">`;
}

function verifiedBadge(item) {
  if (item.verification !== "verified") return "";
  return `<span class="verified-badge" title="Verified by Frontier">Verified</span>`;
}

// Prices are optional. "K 18,500" with "per head" / "for the lot".
function hasPrice(item) {
  return item.price !== null && item.price !== undefined && item.price !== "" && Number(item.price) > 0;
}

function kwacha(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "";
  return `K ${n.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
}

function priceUnitLabel(item, short = false) {
  return perUnitLabel(item.animal_kind, item.price_unit, item.animal_name, short);
}

// The price row: "Price on request", or the lot total. A per-head price is
// on the location line instead, so it has no row.
function cardPrice(item) {
  if (!hasPrice(item)) return `<div class="lv-price-row"><span class="lv-price-request">Price on request</span></div>`;
  if (item.price_unit !== "lot") {
    return "";
  }
  return `<div class="lv-price-row">
    <span class="lv-price">${kwacha(item.price)}</span>
    <span class="lv-price-unit"><span class="lbl-full">${priceUnitLabel(item)}</span><span class="lbl-short">${priceUnitLabel(item, true)}</span></span>
  </div>`;
}

// Price per head (bird / bag), shown on the location line: the listing's
// own price when it is per head, or worked out from a lot price and the
// quantity ("K 13,000 / head").
function perHeadPrice(item) {
  if (!hasPrice(item)) return null;
  if (item.price_unit !== "lot") return Number(item.price);
  const qty = Number(item.quantity) || 0;
  return qty >= 2 ? Math.round((Number(item.price) / qty) * 100) / 100 : null;
}

function perHeadLine(item) {
  const each = perHeadPrice(item);
  if (each === null) return "";
  return `<span class="lv-each">${kwacha(each)}<span class="lv-each-unit"> ${priceUnitLabel({ ...item, price_unit: item.price_unit === "lot" ? "head" : item.price_unit }, true)}</span></span>`;
}

// Cards have no Buy Now / Contact Seller: the whole card opens the listing,
// where those buttons are. Pass { actions: true } to show them on a card.
function renderLivestockCard(item, options = {}) {
  const actions = options.actions === true;
  const typeLine = perHeadLine(item);
  const buyable = hasPrice(item);

  return `
    <article class="lv-card">
      <div class="lv-card-media">${cardImage(item)}${verifiedBadge(item)}</div>
      <div class="p-2.5 sm:p-3 flex flex-col flex-1">
        <h3 class="text-xs sm:text-sm font-semibold text-gray-900 line-clamp-2 mb-1">
          <a href="${listingUrl(item.id)}" class="lv-card-link">${escapeHtml(item.title)}</a>
        </h3>
        <div class="flex items-center justify-between gap-2 min-w-0 text-[11px] sm:text-xs text-gray-500 mb-1.5">
          <span class="flex items-center gap-1 min-w-0"><span class="meta-icon">${uiIcon("location")}</span><span class="truncate">${escapeHtml(item.location)}</span></span>
          ${typeLine}
        </div>
        ${cardPrice(item)}
        ${actions ? `<div class="buy-row mt-auto ${buyable ? "" : "buy-row-single"}">
          ${buyable ? `<button type="button" class="btn-buy" data-buy="${item.id}">Buy Now</button>` : ""}
          <button type="button" class="btn-contact btn-inquire" data-inquire="${item.id}">
            ${buyable ? '<span class="lbl-full">Contact Seller</span><span class="lbl-short">Contact</span>' : "Contact Seller"}
          </button>
        </div>` : ""}
      </div>
    </article>`;
}

function bindInquireButtons(container, items) {
  const byId = new Map(items.map((item) => [String(item.id), item]));
  container.querySelectorAll("[data-inquire]").forEach((btn) => {
    btn.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const item = byId.get(btn.dataset.inquire);
      if (item) openInquiryModal(item);
    });
  });
  container.querySelectorAll("[data-buy]").forEach((btn) => {
    btn.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const item = byId.get(btn.dataset.buy);
      if (item) openBuyModal(item);
    });
  });
}

// Feed ------------------------------------------------------------------
function feedUrl(typeId, stageId) {
  const params = new URLSearchParams();
  if (typeId) params.set("type", typeId);
  if (stageId) params.set("stage", stageId);
  return `/feed${params.toString() ? `?${params}` : ""}`;
}

// A feed type tile: the photo uploaded in the admin, else a listing photo,
// else a plain coloured tile with the name.
function feedTileHtml(feed) {
  const photo = feed.image_path || feed.cover_image;
  return `
    <a href="${feedUrl(feed.id)}" class="feed-tile ${photo ? "" : "is-plain"}" aria-label="${escapeHtml(feed.name)}">
      ${photo ? `<img src="${escapeHtml(photo)}" alt="" loading="lazy" decoding="async">` : ""}
      <span class="feed-tile-body">
        <span class="feed-tile-name">${escapeHtml(feed.name)}</span>
        ${feed.description ? `<span class="feed-tile-desc">${escapeHtml(feed.description)}</span>` : ""}
      </span>
    </a>`;
}

