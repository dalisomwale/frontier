// Public, read-only livestock API. Everything here only ever exposes
// published livestock whose animal, production purpose and breed are active.
// All filtering is done in MySQL (indexed columns), never by shipping the
// table to the browser.
//
// Taxonomy: Animal Category (animals) -> Production Purpose (categories)
//           -> Breed (breeds). A listing points at its purpose and
//           breed; the animal comes from the purpose.
const express = require("express");
const pool = require("../db");
const { positiveInt, text, notFound, PROVINCES, isAllBreedsPurpose } = require("../lib/validate");
const analytics = require("../lib/analytics");
const { listSuppliers, supplierBySlug, publicShape, isSlugShape } = require("../lib/suppliers");
const pickups = require("../lib/pickups");

const router = express.Router();
const MAX_PAGE_SIZE = 48;
// Listing order (?sort=). Prices: listings without one go last.
const SORTS = {
  newest: "l.created_at DESC, l.id DESC",
  price_asc: "(l.price IS NULL OR l.price <= 0) ASC, l.price ASC, l.id DESC",
  price_desc: "(l.price IS NULL OR l.price <= 0) ASC, l.price DESC, l.id DESC",
};

// Visibility rule shared by every public query.
const VISIBLE = `l.status = 'published' AND c.status = 'active' AND a.status = 'active'
  AND (l.breed_id IS NULL OR b.status = 'active')`;
const FROM = `FROM livestock l
  JOIN categories c ON c.id = l.category_id
  JOIN animals a ON a.id = c.animal_id
  LEFT JOIN breeds b ON b.id = l.breed_id`;

// The trusted supplier a listing shows under: its own tick, else its seller's.
const LISTING_SUPPLIER = "COALESCE(l.supplier_slug, (SELECT ss.supplier_slug FROM sellers ss WHERE ss.id = l.seller_id))";

// Cascading filter order. `upTo` limits which filters apply, so each
// dropdown's counts only depend on the selections made before it.
const FILTER_ORDER = ["animal", "purpose", "breed", "location"];

// kind: "livestock" (default), "feed", "manure", "equipment", "supplies"
// (all but livestock) or "all". Asking for a specific animal or purpose (a
// feed type or stage, say) shows it whatever its kind.
const KINDS = ["livestock", "feed", "manure", "equipment", "supplies", "all"];
function readKind(value, specific) {
  if (KINDS.includes(value)) return value;
  return specific ? "all" : "livestock";
}
// SQL for a kind filter on animals alias `a`: [clause, params].
const kindWhere = (kind, alias = "a") => (kind === "supplies" ? [`${alias}.kind <> 'livestock'`, []] : [`${alias}.kind = ?`, [kind]]);

function readFilters(query) {
  const animal = positiveInt(query.animal_id);
  const purpose = positiveInt(query.category_id);
  return {
    kind: readKind(query.kind, animal || purpose),
    animal,
    purpose,
    breed: positiveInt(query.breed_id),
    location: text(query.location, 150) || null,
    q: text(query.q, 100) || null,
    condition: ["new", "used"].includes(query.condition) ? query.condition : null,
    // A supplier's slug (one that isn't a supplier simply lists nothing).
    supplier: isSlugShape(query.supplier) ? query.supplier : null,
    // A pickup point: "f" (Frontier's own), "s<seller id>" (that seller's
    // main one) or "p<id>" (a seller's store branch).
    pickup: pickups.readKey(query.pickup),
  };
}

// "Near me": the customer's position, to list the nearest pickup points first.
function readNear(value) {
  const m = /^(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)$/.exec(String(value || ""));
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  return lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180 ? { lat, lng } : null;
}

const SEARCH_FIELDS = ["l.title", "l.description", "l.livestock_type", "l.location", "a.name", "c.name", "b.name"];


function searchWords(q) {
  if (!q) return [];
  return q
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.replace(/[^\p{L}\p{N}.'-]/gu, ""))
    .filter(Boolean)
    .slice(0, 6)
    .map((w) => (w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w).slice(0, 40));
}

function buildWhere(filters, upTo = "location") {
  const where = [VISIBLE];
  const params = [];
  const limit = FILTER_ORDER.indexOf(upTo);
  const active = (name) => FILTER_ORDER.indexOf(name) <= limit;

  if (filters.kind && filters.kind !== "all") {
    const [clause, args] = kindWhere(filters.kind);
    where.push(clause);
    params.push(...args);
  }
  if (active("animal") && filters.animal) {
    where.push("c.animal_id = ?");
    params.push(filters.animal);
  }
  if (active("purpose") && filters.purpose) {
    where.push("l.category_id = ?");
    params.push(filters.purpose);
  }
  if (active("breed") && filters.breed) {
    where.push("l.breed_id = ?");
    params.push(filters.breed);
  }
  if (active("location") && filters.location) {
    where.push("l.location = ?");
    params.push(filters.location);
  }
  if (filters.condition) {
    where.push("l.item_condition = ?");
    params.push(filters.condition);
  }
  // A trusted supplier's products: the listings the admin ticked for it,
  // and those of sellers linked to it (unless ticked for another supplier).
  if (filters.supplier) {
    where.push(`${LISTING_SUPPLIER} = ?`);
    params.push(filters.supplier);
  }
  // Collected from one pickup point: Frontier's, a seller's main one or a branch.
  const atPickup = pickups.keyWhere(filters.pickup);
  if (atPickup) {
    where.push(atPickup[0]);
    params.push(...atPickup[1]);
  }
  searchWords(filters.q).forEach((word) => {
    const like = `%${word.replace(/[\\%_]/g, "\\$&")}%`;
    where.push(`(${SEARCH_FIELDS.map((f) => `${f} LIKE ?`).join(" OR ")})`);
    params.push(...SEARCH_FIELDS.map(() => like));
  });
  return { sql: where.join(" AND "), params };
}

// Trusted suppliers (home page and /supplier): name, logo, website and how
// many products they have live, in total and by kind.
async function supplierCounts(slug = null) {
  const [rows] = await pool.query(
    `SELECT ${LISTING_SUPPLIER} AS slug, a.kind, COUNT(*) AS n
     ${FROM}
     WHERE ${VISIBLE} AND ${LISTING_SUPPLIER} ${slug ? "= ?" : "IS NOT NULL"}
     GROUP BY slug, a.kind`,
    slug ? [slug] : [],
  );
  return rows;
}
const withCounts = (supplier, rows) => {
  const mine = rows.filter((r) => r.slug === supplier.slug);
  return {
    ...supplier,
    product_count: mine.reduce((sum, r) => sum + Number(r.n), 0),
    kinds: Object.fromEntries(mine.map((r) => [r.kind, Number(r.n)])),
  };
};

router.get("/suppliers", async (req, res, next) => {
  try {
    const rows = await supplierCounts();
    res.json({ success: true, data: (await listSuppliers()).map((s) => withCounts(publicShape(s), rows)) });
  } catch (error) {
    next(error);
  }
});

router.get("/suppliers/:slug", async (req, res, next) => {
  try {
    const supplier = await supplierBySlug(req.params.slug);
    if (!supplier) throw notFound("Supplier not found.");
    res.json({ success: true, data: withCounts(publicShape(supplier), await supplierCounts(supplier.slug)) });
  } catch (error) {
    next(error);
  }
});

// A supplier's pickup points: where its products are collected from (sellers'
// pickup points and store branches, or Frontier's for listings without a
// seller), with the name, town, province, map position and how many products
// are there. Sellers and addresses stay private.
router.get("/suppliers/:slug/pickups", async (req, res, next) => {
  try {
    const supplier = await supplierBySlug(req.params.slug);
    if (!supplier) throw notFound("Supplier not found.");
    res.json({ success: true, data: await pickups.pointsWith(FROM, `${VISIBLE} AND ${LISTING_SUPPLIER} = ?`, [supplier.slug]) });
  } catch (error) {
    next(error);
  }
});

// Pickup points with products matching the filters (kind, category, supplier,
// search...; not the pickup point itself), for the "Pickup point" filter.
router.get("/pickups", async (req, res, next) => {
  try {
    const where = buildWhere({ ...readFilters(req.query), pickup: null });
    res.json({ success: true, data: await pickups.pointsWith(FROM, where.sql, where.params, { byPlace: true }) });
  } catch (error) {
    next(error);
  }
});

// Animal categories for the homepage tiles, chips and first dropdown, with
// live counts. Tiles use the photo uploaded in the admin (image_path), else
// a cover photo taken from a real listing (cover_image).
// The outer table is aliased `an` because FROM/VISIBLE already use `a`.
router.get("/animals", async (req, res, next) => {
  try {
    const kind = readKind(req.query.kind, false);
    const [rows] = await pool.query(
      `SELECT an.id, an.name, an.description, an.image_path, an.kind,
         (SELECT COUNT(*) FROM categories cc
            WHERE cc.animal_id = an.id AND cc.status = 'active') AS purpose_count,
         (SELECT COUNT(*) ${FROM} WHERE ${VISIBLE} AND c.animal_id = an.id) AS livestock_count,
         (SELECT li.thumb_path ${FROM}
            JOIN livestock_images li ON li.livestock_id = l.id
            WHERE ${VISIBLE} AND c.animal_id = an.id
            ORDER BY l.created_at DESC, li.sort_order ASC, li.id ASC LIMIT 1) AS cover_image
       FROM animals an
       WHERE an.status = 'active' ${kind === "all" ? "" : `AND ${kindWhere(kind, "an")[0]}`}
       ORDER BY an.sort_order ASC, an.name ASC`,
      kind === "all" ? [] : kindWhere(kind, "an")[1],
    );
    res.json({ success: true, data: rows });
  } catch (error) {
    next(error);
  }
});

// Production purposes (optionally for one animal) - the homepage shows them
// as photo tiles once an animal is chosen, each sliding through `photos`
// (uploaded in the admin). `listing_photos` are recent photos from that
// purpose's listings, used when no photos have been uploaded yet.
const LISTING_PHOTOS_PER_PURPOSE = 4;

router.get("/categories", async (req, res, next) => {
  try {
    const animalId = positiveInt(req.query.animal_id);
    const [rows] = await pool.query(
      `SELECT cat.id, cat.name, cat.description, cat.animal_id,
         an.name AS animal_name, an.image_path AS animal_image_path, an.kind AS animal_kind,
         (SELECT COUNT(*) FROM breeds bb WHERE bb.category_id = cat.id AND bb.status = 'active') AS breed_count,
         (SELECT COUNT(*) ${FROM} WHERE ${VISIBLE} AND l.category_id = cat.id) AS livestock_count
       FROM categories cat JOIN animals an ON an.id = cat.animal_id
       WHERE cat.status = 'active' AND an.status = 'active' ${animalId ? "AND cat.animal_id = ?" : ""}
       ORDER BY an.sort_order ASC, cat.sort_order ASC, cat.name ASC`,
      animalId ? [animalId] : [],
    );

    const ids = rows.map((row) => row.id);
    const photos = new Map(ids.map((id) => [id, []]));
    const listingPhotos = new Map(ids.map((id) => [id, []]));
    if (ids.length) {
      const [uploaded] = await pool.query(
        `SELECT category_id, image_path FROM category_images
         WHERE category_id IN (?) ORDER BY sort_order ASC, id ASC`,
        [ids],
      );
      uploaded.forEach((row) => photos.get(row.category_id).push(row.image_path));

      // The cover photo of each published listing, newest first.
      const [fromListings] = await pool.query(
        `SELECT l.category_id, li.thumb_path ${FROM}
         JOIN livestock_images li ON li.id = (
           SELECT li2.id FROM livestock_images li2 WHERE li2.livestock_id = l.id
           ORDER BY li2.sort_order ASC, li2.id ASC LIMIT 1)
         WHERE ${VISIBLE} AND l.category_id IN (?)
         ORDER BY l.created_at DESC, l.id DESC`,
        [ids],
      );
      fromListings.forEach((row) => {
        const list = listingPhotos.get(row.category_id);
        if (list.length < LISTING_PHOTOS_PER_PURPOSE) list.push(row.thumb_path);
      });
    }

    res.json({
      success: true,
      data: rows.map((row) => ({ ...row, photos: photos.get(row.id), listing_photos: listingPhotos.get(row.id) })),
    });
  } catch (error) {
    next(error);
  }
});

// Options for the dependent dropdowns:
//  - purposes:  active production purposes of the chosen animal (none until
//               an animal is chosen), with published-listing counts
//  - breeds:    active breeds of the chosen purpose (none until a purpose is
//               chosen), with counts - so visitors never see a breed that
//               doesn't belong to the animal and purpose they picked
//  - locations: all 10 provinces, with counts for the choices made so far
router.get("/livestock/filters", async (req, res, next) => {
  try {
    const filters = readFilters(req.query);

    let purposes = [];
    if (filters.animal) {
      [purposes] = await pool.query(
        `SELECT cat.id, cat.name,
           (SELECT COUNT(*) ${FROM} WHERE ${VISIBLE} AND l.category_id = cat.id) AS count
         FROM categories cat JOIN animals an ON an.id = cat.animal_id
         WHERE cat.animal_id = ? AND cat.status = 'active' AND an.status = 'active'
         ORDER BY cat.sort_order ASC, cat.name ASC`,
        [filters.animal],
      );
    }

    // Only list breeds when the chosen purpose really belongs to the chosen
    // animal, so a stale or hand-edited URL can't mix them up.
    //
    // Dual-Purpose lists every active breed of the animal, grouped by the
    // purpose each breed belongs to (its own breeds first). Counts are always
    // listings in the chosen purpose with that breed.
    let breeds = [];
    const purpose = filters.animal && filters.purpose && purposes.find((p) => p.id === filters.purpose);
    if (purpose && isAllBreedsPurpose(purpose.name)) {
      [breeds] = await pool.query(
        `SELECT bb.id, bb.name, cc.name AS group_name,
           (SELECT COUNT(*) ${FROM} WHERE ${VISIBLE} AND l.breed_id = bb.id AND l.category_id = ?) AS count
         FROM breeds bb JOIN categories cc ON cc.id = bb.category_id
         WHERE cc.animal_id = ? AND bb.status = 'active' AND cc.status = 'active'
         ORDER BY (cc.id = ?) DESC, cc.sort_order ASC, cc.name ASC, bb.name ASC`,
        [purpose.id, filters.animal, purpose.id],
      );
    } else if (purpose) {
      [breeds] = await pool.query(
        `SELECT bb.id, bb.name,
           (SELECT COUNT(*) ${FROM} WHERE ${VISIBLE} AND l.breed_id = bb.id AND l.category_id = ?) AS count
         FROM breeds bb
         WHERE bb.category_id = ? AND bb.status = 'active'
         ORDER BY bb.name ASC`,
        [purpose.id, purpose.id],
      );
    }

    const locationWhere = buildWhere(filters, "breed");
    const [locationCounts] = await pool.query(
      `SELECT l.location AS value, COUNT(*) AS count ${FROM}
       WHERE ${locationWhere.sql}
       GROUP BY l.location`,
      locationWhere.params,
    );
    const counts = new Map(locationCounts.map((row) => [row.value, Number(row.count)]));
    const locations = PROVINCES.map((value) => ({ value, count: counts.get(value) || 0 }));

    const num = (rows) => rows.map((row) => ({ ...row, count: Number(row.count) }));
    res.json({ success: true, data: { purposes: num(purposes), breeds: num(breeds), locations } });
  } catch (error) {
    next(error);
  }
});

// A listing as visitors see it: its pickup point (key, name, town, province)
// instead of the internal columns, and how far it is when "near" was given.
// The pickup point's position itself isn't sent.
function withPickup(row, frontier, near, { full = false } = {}) {
  const { pickup_key: k, pickup_name: n, pickup_address: ad, pickup_district: d, pickup_province: p, pickup_lat: la, pickup_lng: ln, ...rest } = row;
  const point = pickups.publicPickup(row, frontier, { withPoint: true });
  const pickup = { key: point.key, name: point.name, district: point.district, province: point.province, label: point.label };
  if (near && point.lat !== null) pickup.km = Math.round(pickups.kmBetween(near, point) * 10) / 10;
  return {
    ...rest,
    description: !full && rest.description ? rest.description.slice(0, 240) : rest.description,
    pickup,
  };
}

router.get("/livestock", async (req, res, next) => {
  try {
    const page = positiveInt(req.query.page, 1);
    const limit = Math.min(positiveInt(req.query.limit, 12), MAX_PAGE_SIZE);
    const offset = (page - 1) * limit;
    const exclude = positiveInt(req.query.exclude);

    const where = buildWhere(readFilters(req.query));
    if (exclude) {
      where.sql += " AND l.id <> ?";
      where.params.push(exclude);
    }
    // Near me: nearest pickup point first (Frontier's own from the settings),
    // listings whose pickup point isn't on the map last.
    const near = readNear(req.query.near);
    const frontier = await pickups.frontierPickup();
    let order = SORTS[req.query.sort] || SORTS.newest;
    const orderParams = [];
    if (near) {
      const flat = Number(frontier.lat);
      const flng = Number(frontier.lng);
      const lat = `IF(l.seller_id IS NULL, ?, ${pickups.LAT_SQL})`;
      const lng = `IF(l.seller_id IS NULL, ?, ${pickups.LNG_SQL})`;
      const d = `POW(${lat} - ?, 2) + POW((${lng} - ?) * ?, 2)`;
      order = `(${d}) IS NULL ASC, ${d} ASC, l.id DESC`;
      const f = [frontier.lat === null || frontier.lat === "" || !Number.isFinite(flat) ? null : flat, near.lat,
        frontier.lng === null || frontier.lng === "" || !Number.isFinite(flng) ? null : flng, near.lng, Math.cos((near.lat * Math.PI) / 180)];
      orderParams.push(...f, ...f);
    }

    const [rows] = await pool.query(
      `SELECT l.id, l.title, l.location, l.livestock_type, l.quantity, l.description, l.item_condition,
         l.price, l.price_unit, l.price_negotiable,
         c.animal_id, a.name AS animal_name, a.kind AS animal_kind,
         l.category_id, c.name AS category_name, l.breed_id, b.name AS breed_name,
         l.created_at, l.verification,
         img.thumb_path, img.image_path, ${pickups.PICKUP_COLS}
       ${FROM}
       ${pickups.PICKUP_JOIN}
       LEFT JOIN livestock_images img ON img.id = (
         SELECT li.id FROM livestock_images li WHERE li.livestock_id = l.id
         ORDER BY li.sort_order ASC, li.id ASC LIMIT 1)
       WHERE ${where.sql}
       ORDER BY ${order}
       LIMIT ? OFFSET ?`,
      [...where.params, ...orderParams, limit, offset],
    );
    const [[{ total }]] = await pool.query(
      `SELECT COUNT(*) AS total ${FROM} WHERE ${where.sql}`,
      where.params,
    );

    res.json({
      success: true,
      data: rows.map((row) => withPickup(row, frontier, near)),
      pagination: {
        current: page,
        total: Math.max(1, Math.ceil(total / limit)),
        perPage: limit,
        totalItems: Number(total),
      },
    });
  } catch (error) {
    next(error);
  }
});

router.get("/livestock/:id", async (req, res, next) => {
  try {
    const id = positiveInt(req.params.id);
    if (!id) throw notFound("Livestock listing not found.");

    const [rows] = await pool.query(
      `SELECT l.id, l.title, l.location, l.livestock_type, l.quantity, l.age_months, l.weight_min, l.weight_max, l.item_condition,
         l.price, l.price_unit, l.price_negotiable,
         l.description, c.animal_id, a.name AS animal_name, a.kind AS animal_kind,
         l.category_id, c.name AS category_name,
         l.breed_id, b.name AS breed_name, l.verification, l.created_at, l.updated_at, ${pickups.PICKUP_COLS}
       ${FROM} ${pickups.PICKUP_JOIN} WHERE l.id = ? AND ${VISIBLE}`,
      [id],
    );
    if (!rows.length) throw notFound("This listing is not available.");
    const near = readNear(req.query.near);
    const listing = withPickup(rows[0], await pickups.frontierPickup(), near, { full: true });

    const [images] = await pool.query(
      `SELECT id, image_path, thumb_path FROM livestock_images
       WHERE livestock_id = ? ORDER BY sort_order ASC, id ASC`,
      [id],
    );
    analytics.recordView(req, id);
    res.json({ success: true, data: { ...listing, images } });
  } catch (error) {
    next(error);
  }
});

// Reviews of the listing's seller (listings sell once, so reviews belong to
// the seller): average, count and the latest ones, with first names only.
router.get("/livestock/:id/reviews", async (req, res, next) => {
  try {
    const id = positiveInt(req.params.id);
    const [[listing]] = await pool.query(`SELECT l.seller_id ${FROM} WHERE l.id = ? AND ${VISIBLE}`, [id || 0]);
    if (!listing) throw notFound("This listing is not available.");
    const [[summary]] = await pool.query(
      "SELECT COUNT(*) AS count, AVG(stars) AS average FROM seller_reviews WHERE seller_id = ? AND hidden = 0",
      [listing.seller_id],
    );
    const [rows] = await pool.query(
      `SELECT sr.id, sr.stars, sr.comment, sr.created_at, b.full_name AS buyer_name
       FROM seller_reviews sr LEFT JOIN buyers b ON b.id = sr.buyer_id
       WHERE sr.seller_id = ? AND sr.hidden = 0 ORDER BY sr.created_at DESC, sr.id DESC LIMIT 10`,
      [listing.seller_id],
    );
    res.json({
      success: true,
      data: {
        count: Number(summary.count),
        average: summary.count ? Math.round(Number(summary.average) * 10) / 10 : null,
        reviews: rows.map((r) => ({
          id: r.id,
          stars: r.stars,
          comment: r.comment,
          created_at: r.created_at,
          name: String(r.buyer_name || "Customer").trim().split(/\s+/)[0],
        })),
      },
    });
  } catch (error) {
    next(error);
  }
});

// The storefront tells us when a listing goes into a cart (for Admin >
// Business Analytics). Published listings only; nothing personal is kept.
router.post("/track/cart", async (req, res, next) => {
  try {
    const id = positiveInt(req.body && req.body.id);
    if (id) {
      const [[row]] = await pool.query(`SELECT l.id ${FROM} WHERE l.id = ? AND ${VISIBLE}`, [id]);
      if (row) await analytics.recordCartAdd(req, id);
    }
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
