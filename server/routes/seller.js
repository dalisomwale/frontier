// Seller accounts: farmers register, wait for an admin to approve them, then
// submit listings. A new listing goes to the admin for review before it is
// published; once approved, the seller's changes are saved straight away. Customer inquiries still come to Frontier first;
// sellers only see the messages an admin forwards to them, without the
// customer's contact details.
const crypto = require("crypto");
const express = require("express");
const bcrypt = require("bcrypt");
const phoneLogin = require("../lib/phone-login");
const pool = require("../db");
const { uploadImages, deleteImageFiles } = require("../middleware/upload");
const { sendEmail, appUrl, recipients, resetEmailUnavailable, resetEmailFailed } = require("../services/mailer");
const emails = require("../lib/emails");
const { positiveInt, text, isEmail, isPhone, badRequest, notFound, HttpError, PROVINCES } = require("../lib/validate");
const { helpers } = require("./admin/livestock");
const { subscribe, unreadCount, notifySeller } = require("../services/notifications");
const { orderRef, headCount } = require("../lib/orders");
const handover = require("../lib/handover");
const { uploadTransportPhotos } = require("../middleware/upload");
const transportCore = require("../lib/transport/core");
const { readPickup, placeOf } = require("../lib/transport/pickup");
const pickups = require("../lib/pickups");
const transport = require("../lib/transport/bookings");
const transportViews = require("../lib/transport/views");
const { businessReport } = require("./admin/analytics");

const router = express.Router();
const DUMMY_HASH = bcrypt.hashSync("frontier-seller-timing-guard", 12);
// Password rules shared with the browser: 6+ characters, no spaces, not a
// common password, not the seller's own phone or email.
const resetCode = require("../lib/reset-code");
const passwordRules = require("../../public/js/password-rules");
// "Keep me signed in": 30 days on that device; otherwise until the browser closes.
const REMEMBER_MS = 30 * 24 * 60 * 60 * 1000;
// Reset links last a day, so an email opened later still works.
const RESET_HOURS = 24;

const SELLER_FIELDS = `id, name, business_name, phone, email, province, address, status,
  account_status, account_note, approved_at, created_at, pickup_name, pickup_district, pickup_address, pickup_lat, pickup_lng`;

// ---------------------------------------------------------------------------
// Middleware
// ---------------------------------------------------------------------------

// A custom header a cross-site form cannot send (see requireAdminHeader).
router.use((req, res, next) => {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  if (req.get("X-Frontier-Seller") === "1") return next();
  return res.status(403).json({ success: false, message: "Request blocked (missing seller header)." });
});

async function requireSeller(req, res, next) {
  const sellerId = req.session?.sellerId;
  const signedOut = () => res.status(401).json({ success: false, message: "Please sign in to continue." });
  if (!sellerId) return signedOut();
  try {
    const [rows] = await pool.query(
      `SELECT ${SELLER_FIELDS}, password_hash IS NOT NULL AS has_password FROM sellers WHERE id = ?`,
      [sellerId],
    );
    const seller = rows[0];
    if (!seller || !seller.has_password || seller.status === "inactive") {
      req.session.destroy(() => {});
      return signedOut();
    }
    delete seller.has_password;
    req.seller = seller;
    return next();
  } catch (error) {
    return next(error);
  }
}

function requireApproved(req, res, next) {
  if (req.seller.account_status === "approved") return next();
  const message = req.seller.account_status === "rejected"
    ? "Your seller account was not approved. Please contact Frontier."
    : "Your account is waiting for approval. You can add listings once Frontier approves it.";
  return res.status(403).json({ success: false, message });
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function validationError(errors) {
  const error = new HttpError(422, "Please correct the highlighted fields.");
  error.errors = errors;
  return error;
}

function profilePayload(body) {
  const name = text(body.name, 120);
  const businessName = text(body.business_name, 150);
  const phone = text(body.phone, 30);
  const email = text(body.email, 255);
  const province = text(body.province, 50);
  const address = text(body.address, 255);
  const errors = {};
  if (!name) errors.name = name === undefined ? "Name must be 120 characters or fewer." : "Your name is required.";
  else if (name.length < 2) errors.name = "Please enter your full name.";
  if (businessName === undefined) errors.business_name = "Farm or business name must be 150 characters or fewer.";
  if (!phone) errors.phone = "WhatsApp number is required.";
  else if (!isPhone(phone)) errors.phone = "Please enter a valid WhatsApp number, e.g. 0977 123 456.";
  if (!email || !isEmail(email)) errors.email = "Please enter a valid email address.";
  if (!province) errors.province = "Please choose your province.";
  else if (!PROVINCES.includes(province)) errors.province = "Please choose one of Zambia's 10 provinces.";
  if (address === undefined) errors.address = "Address must be 255 characters or fewer.";
  return { errors, data: { name, business_name: businessName, phone, email: email && email.toLowerCase(), province, address } };
}

async function emailTaken(email, exceptId = 0) {
  const [rows] = await pool.query(
    "SELECT id FROM sellers WHERE LOWER(email) = ? AND password_hash IS NOT NULL AND id <> ? LIMIT 1",
    [email.toLowerCase(), exceptId],
  );
  return rows.length > 0;
}

function notifyAdmins(subject, heading, paragraphs, rows, path) {
  return sendEmail({
    to: recipients(),
    subject,
    heading,
    paragraphs,
    rows,
    button: { label: "Open admin", url: appUrl(path) },
  });
}

const sellerLabel = (s) => (s.business_name ? `${s.business_name} (${s.name})` : s.name);

function startSession(req, sellerId, { remember = true } = {}) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((error) => {
      if (error) return reject(error);
      req.session.sellerId = sellerId;
      // Remembered: stays signed in for 30 days of inactivity. Otherwise the
      // cookie lasts until the browser is closed.
      req.session.cookie.maxAge = remember ? REMEMBER_MS : null;
      return req.session.save((saveError) => (saveError ? reject(saveError) : resolve()));
    });
  });
}

async function loadSeller(id) {
  const [[row]] = await pool.query(`SELECT ${SELLER_FIELDS} FROM sellers WHERE id = ?`, [id]);
  return row;
}

// ---------------------------------------------------------------------------
// Account
// ---------------------------------------------------------------------------

router.post("/auth/register", async (req, res, next) => {
  try {
    // The app signs a seller up with just the pickup pin: the province (and
    // district, when the map knows it) come from the pin.
    const pin = transportCore.point(req.body.pickup_lat, req.body.pickup_lng);
    if (pin && (!req.body.province || !req.body.pickup_district)) {
      const place = await placeOf(pin);
      if (!req.body.province) req.body.province = place.province;
      if (!req.body.pickup_district && place.district && (!req.body.province || req.body.province === place.province)) req.body.pickup_district = place.district;
      if (!req.body.address) req.body.address = req.body.pickup_district || place.district || "";
    }
    const { errors, data } = profilePayload(req.body);
    // The pickup point for transport: optional at registration, set later in the profile otherwise.
    // The pickup point is part of registering (Your Business step).
    const pick = readPickup(req.body, data.province, { required: true, anyDistrict: Boolean(pin) });
    Object.assign(errors, pick.errors);
    const password = typeof req.body.password === "string" ? req.body.password : "";
    const passwordProblem = passwordRules.problem(password, { email: data.email, phone: data.phone });
    if (passwordProblem) errors.password = passwordProblem;
    if (req.body.confirm_password !== undefined && req.body.confirm_password !== password) errors.confirm_password = "The passwords don't match.";
    if (!errors.email && (await emailTaken(data.email))) {
      errors.email = "An account with this email already exists. Sign in instead.";
    }
    if (!errors.phone && data.phone && (await phoneLogin.byPhone(pool, "sellers", data.phone, "id", "AND password_hash IS NOT NULL")).length) errors.phone = "This phone number already has a seller account. Sign in instead.";
    if (Object.keys(errors).length) throw validationError(errors);

    const hash = await bcrypt.hash(password, 12);
    const [result] = await pool.query(
      `INSERT INTO sellers (name, business_name, phone, email, province, address, status, password_hash, account_status,
         pickup_district, pickup_address, pickup_lat, pickup_lng)
       VALUES (?, ?, ?, ?, ?, ?, 'active', ?, 'pending', ?, ?, ?, ?)`,
      [data.name, data.business_name, data.phone, data.email, data.province, data.address, hash,
        pick.pickup ? pick.pickup.district : null, pick.pickup ? pick.pickup.address : null,
        pick.pickup ? pick.pickup.lat : null, pick.pickup ? pick.pickup.lng : null],
    );
    await startSession(req, result.insertId);
    emails.sellerWelcome(data);
    notifyAdmins(
      `New seller registration: ${data.business_name || data.name}`,
      "New seller waiting for approval",
      ["A seller has registered on Frontier Marketplace and is waiting for approval."],
      [["Name", data.name], ["Farm / business", data.business_name || "-"], ["Phone", data.phone], ["Email", data.email], ["Province", data.province]],
      `/admin/sellers?id=${result.insertId}`,
    );
    res.status(201).json({ success: true, data: await loadSeller(result.insertId) });
  } catch (error) {
    next(error);
  }
});

router.post("/auth/login", async (req, res, next) => {
  try {
    // The app signs in with a phone number; the website with an email.
    const email = text(req.body.email, 255);
    const phone = text(req.body.phone, 30);
    const password = typeof req.body.password === "string" ? req.body.password : "";
    if ((!email && !phone) || !password) throw badRequest(phone ? "Phone number and password are required." : "Email and password are required.");
    let seller = null;
    if (phone) {
      seller = await phoneLogin.firstMatch(await phoneLogin.byPhone(pool, "sellers", phone, "id, status, password_hash", "AND password_hash IS NOT NULL"), password);
    } else {
      const [rows] = await pool.query(
        "SELECT id, status, password_hash FROM sellers WHERE LOWER(email) = ? AND password_hash IS NOT NULL ORDER BY id LIMIT 1",
        [email.toLowerCase()],
      );
      const valid = await bcrypt.compare(password, rows[0] ? rows[0].password_hash : DUMMY_HASH);
      seller = rows[0] && valid ? rows[0] : null;
    }
    if (!seller) {
      return res.status(401).json({ success: false, message: phone ? "Incorrect phone number or password." : "Incorrect email or password." });
    }
    if (seller.status === "inactive") {
      return res.status(403).json({ success: false, message: "This account has been suspended. Please contact Frontier." });
    }
    await startSession(req, seller.id, { remember: req.body.remember !== false && req.body.remember !== "false" });
    await pool.query("UPDATE sellers SET last_login_at = NOW() WHERE id = ?", [seller.id]);
    res.json({ success: true, data: await loadSeller(seller.id) });
  } catch (error) {
    next(error);
  }
});

router.post("/auth/logout", (req, res) => {
  req.session.destroy(() => {
    res.clearCookie(req.app.get("sellerCookieName"), { path: "/api/seller" });
    res.json({ success: true });
  });
});

// Always answers the same way, so it can't be used to find out who has an
// account.
router.post("/auth/forgot", async (req, res, next) => {
  try {
    const email = text(req.body.email, 255);
    if (!email || !isEmail(email)) throw badRequest("Please enter a valid email address.");
    const unavailable = resetEmailUnavailable();
    if (unavailable) throw unavailable;
    // Also a seller who hasn't chosen a password yet (signed up, or Frontier
    // sent them a set-up link that has since expired): the link lets them
    // choose one. Not a seller Frontier only lists (no account given).
    const [[seller]] = await pool.query(
      "SELECT id, name, email FROM sellers WHERE LOWER(email) = ? AND status = 'active' AND (password_hash IS NOT NULL OR account_status IS NOT NULL) ORDER BY password_hash IS NULL, id LIMIT 1",
      [email.toLowerCase()],
    );
    if (seller) {
      const token = crypto.randomBytes(32).toString("hex");
      const hash = crypto.createHash("sha256").update(token).digest("hex");
      // Earlier links stay valid until they expire or the password is changed.
      await pool.query("DELETE FROM seller_password_resets WHERE expires_at < NOW()");
      await pool.query(
        `INSERT INTO seller_password_resets (seller_id, token_hash, expires_at)
         VALUES (?, ?, DATE_ADD(NOW(), INTERVAL ${RESET_HOURS} HOUR))`,
        [seller.id, hash],
      );
      const code = resetCode.newCode();
      await pool.query(
        "INSERT INTO seller_password_resets (seller_id, token_hash, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL ? HOUR))",
        [seller.id, resetCode.codeHash("seller", seller.email, code), resetCode.CODE_HOURS],
      );
      const mail = await sendEmail({
        to: seller.email,
        subject: "Reset your Frontier Marketplace password",
        heading: "Reset your password",
        paragraphs: [
          `Hi ${seller.name},`,
          `Use the button below to choose a new password. The link works for ${RESET_HOURS} hours.`,
          resetCode.codeLine(code),
          "If you didn't ask for this, you can ignore this email.",
        ],
        button: { label: "Choose a new password", url: appUrl(`/seller/reset?token=${token}`) },
      });
      const failed = resetEmailFailed(mail);
      if (failed) throw failed;
    }
    res.json({ success: true, message: "If that email has a seller account, we've sent a link to reset the password." });
  } catch (error) {
    next(error);
  }
});

router.post("/auth/reset", async (req, res, next) => {
  try {
    const password = typeof req.body.password === "string" ? req.body.password : "";
    const look = resetCode.resetLookup("seller", req.body);
    if (look.error) throw badRequest(look.error);
    const [[row]] = await pool.query(
      "SELECT r.id, r.seller_id, s.email, s.phone FROM seller_password_resets r JOIN sellers s ON s.id = r.seller_id WHERE r.token_hash = ? AND r.used_at IS NULL AND r.expires_at > NOW()",
      [look.hash],
    );
    if (look.viaCode) resetCode.codeResult("seller", look.email, Boolean(row));
    if (!row) throw badRequest(look.viaCode ? "That code is wrong or has expired." : "This reset link is invalid or has expired.");
    const resetProblem = passwordRules.problem(password, { email: row.email, phone: row.phone });
    if (resetProblem) {
      const error = badRequest(resetProblem);
      error.status = 422;
      error.errors = { password: resetProblem };
      throw error;
    }
    await pool.query("UPDATE sellers SET password_hash = ? WHERE id = ?", [await bcrypt.hash(password, 12), row.seller_id]);
    await pool.query("DELETE FROM seller_password_resets WHERE seller_id = ?", [row.seller_id]);
    const [[owner]] = await pool.query("SELECT name, email FROM sellers WHERE id = ?", [row.seller_id]);
    if (owner && owner.email) emails.passwordChanged(owner);
    res.json({ success: true, message: "Password updated. You can now sign in." });
  } catch (error) {
    next(error);
  }
});

router.get("/auth/me", requireSeller, (req, res) => {
  res.json({ success: true, data: req.seller });
});

router.put("/me", requireSeller, async (req, res, next) => {
  try {
    const { errors, data } = profilePayload(req.body);
    if (!errors.email && (await emailTaken(data.email, req.seller.id))) {
      errors.email = "Another account already uses this email.";
    }
    if (!errors.phone && phoneLogin.phoneKey(data.phone) !== phoneLogin.phoneKey(req.seller.phone) && (await phoneLogin.taken(pool, "sellers", data.phone, req.seller.id, "AND password_hash IS NOT NULL"))) {
      errors.phone = "Another seller account already uses this phone number.";
    }
    if (Object.keys(errors).length) throw validationError(errors);
    await pool.query(
      "UPDATE sellers SET name = ?, business_name = ?, phone = ?, email = ?, province = ?, address = ? WHERE id = ?",
      [data.name, data.business_name, data.phone, data.email, data.province, data.address, req.seller.id],
    );
    res.json({ success: true, data: await loadSeller(req.seller.id) });
  } catch (error) {
    next(error);
  }
});

router.patch("/me/password", requireSeller, async (req, res, next) => {
  try {
    const current = String(req.body.current_password || "");
    const fresh = String(req.body.new_password || "");
    const freshProblem = passwordRules.problem(fresh, { email: req.seller.email, phone: req.seller.phone });
    if (freshProblem) {
      const error = badRequest(freshProblem);
      error.status = 422;
      error.errors = { new_password: freshProblem };
      throw error;
    }
    const [[row]] = await pool.query("SELECT password_hash FROM sellers WHERE id = ?", [req.seller.id]);
    if (!(await bcrypt.compare(current, row.password_hash))) throw badRequest("Your current password is incorrect.");
    await pool.query("UPDATE sellers SET password_hash = ? WHERE id = ?", [await bcrypt.hash(fresh, 12), req.seller.id]);
    emails.passwordChanged(req.seller);
    res.json({ success: true, message: "Password updated." });
  } catch (error) {
    next(error);
  }
});

// ---------------------------------------------------------------------------
// Dashboard summary and the category / purpose / breed lists for the form
// ---------------------------------------------------------------------------

router.get("/summary", requireSeller, async (req, res, next) => {
  try {
    const [[counts]] = await pool.query(
      `SELECT
         COUNT(*) AS total,
         COALESCE(SUM(review_status = 'approved' AND status = 'published'), 0) AS live,
         COALESCE(SUM(review_status = 'pending'), 0) AS in_review,
         COALESCE(SUM(review_status = 'rejected'), 0) AS changes_needed,
         COALESCE(SUM(review_status = 'approved' AND status = 'unpublished'), 0) AS hidden
       FROM livestock WHERE seller_id = ?`,
      [req.seller.id],
    );
    const [[messages]] = await pool.query(
      `SELECT COUNT(*) AS total, COALESCE(SUM(seller_seen_at IS NULL), 0) AS unread
       FROM inquiries WHERE seller_id = ? AND forwarded_at IS NOT NULL`,
      [req.seller.id],
    );
    const [[orders]] = await pool.query(
      `SELECT COUNT(*) AS total, COALESCE(SUM(status NOT IN ('completed', 'cancelled') AND handed_over_at IS NULL AND (sent_at IS NULL OR received_at IS NOT NULL)), 0) AS open
       FROM orders WHERE seller_id = ? AND seller_notified_at IS NOT NULL`,
      [req.seller.id],
    );
    const stats = Object.fromEntries(Object.entries(counts).map(([k, v]) => [k, Number(v)]));
    res.json({ success: true, data: {
      listings: stats,
      messages: { total: Number(messages.total), unread: Number(messages.unread) },
      orders: { total: Number(orders.total), open: Number(orders.open) },
    } });
  } catch (error) {
    next(error);
  }
});

// Dashboard charts for one seller: sales over time, sales by category and
// best-selling listings. Only orders the seller has
// been told about count (paid or confirmed by Frontier).
const INSIGHT_RANGES = { "7d": 7, "30d": 30, "90d": 90 };
// The seller's own business in depth: the same report admins see, without
// buyers' names (sellers never get buyer details), the marketplace-wide
// figures (rank, share of all sales) or account details only admins use.
router.get("/analytics", requireSeller, async (req, res, next) => {
  try {
    const d = await businessReport(req.seller.id, req.query.range);
    if (!d) throw notFound("Seller not found.");
    const { buyers, rank, share, seller, ...rest } = d;
    res.json({
      success: true,
      data: {
        ...rest,
        seller: { id: seller.id, name: seller.name, business_name: seller.business_name, province: seller.province, created_at: seller.created_at, has_pickup: seller.has_pickup },
      },
    });
  } catch (error) {
    next(error);
  }
});

router.get("/insights", requireSeller, async (req, res, next) => {
  try {
    const range = Object.prototype.hasOwnProperty.call(INSIGHT_RANGES, req.query.range) ? req.query.range : "30d";
    const days = INSIGHT_RANGES[range];
    const id = req.seller.id;
    const since = "o.seller_notified_at >= CURDATE() - INTERVAL ? DAY";
    const [[totals]] = await pool.query(
      `SELECT COUNT(*) AS orders,
              COALESCE(SUM(IF(o.status <> 'cancelled', o.total, 0)), 0) AS sales,
              COALESCE(SUM(o.status <> 'cancelled'), 0) AS kept,
              COALESCE(SUM(o.status NOT IN ('completed', 'cancelled') AND o.handed_over_at IS NULL AND (o.sent_at IS NULL OR o.received_at IS NOT NULL)), 0) AS open
       FROM orders o WHERE o.seller_id = ? AND o.seller_notified_at IS NOT NULL AND ${since}`,
      [id, days - 1],
    );
    const [[msgs]] = await pool.query(
      `SELECT COUNT(*) AS n FROM inquiries WHERE seller_id = ? AND forwarded_at >= CURDATE() - INTERVAL ? DAY`,
      [id, days - 1],
    );
    // Sales per day (7 and 30 days) or per week (90 days), empty days included.
    const weekly = days > 30;
    const [series] = await pool.query(
      `SELECT ${weekly ? "DATE(o.seller_notified_at - INTERVAL WEEKDAY(o.seller_notified_at) DAY)" : "DATE(o.seller_notified_at)"} AS day,
              COALESCE(SUM(IF(o.status <> 'cancelled', o.total, 0)), 0) AS sales,
              COALESCE(SUM(o.status <> 'cancelled'), 0) AS orders
       FROM orders o WHERE o.seller_id = ? AND o.seller_notified_at IS NOT NULL AND ${since}
       GROUP BY day ORDER BY day`,
      [id, days - 1],
    );
    const key = (d) => {
      const x = new Date(d);
      return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
    };
    const byDay = new Map(series.map((r) => [key(r.day), r]));
    const buckets = [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const start = new Date(today);
    start.setDate(start.getDate() - (days - 1));
    if (weekly) start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    for (let d = new Date(start); d <= today; d.setDate(d.getDate() + (weekly ? 7 : 1))) {
      const r = byDay.get(key(d));
      buckets.push({ date: key(d), sales: r ? Number(r.sales) : 0, orders: r ? Number(r.orders) : 0 });
    }
    const [top] = await pool.query(
      `SELECT o.livestock_id AS id, MAX(o.livestock_title) AS title, COUNT(*) AS orders, COALESCE(SUM(o.total), 0) AS sales
       FROM orders o WHERE o.seller_id = ? AND o.seller_notified_at IS NOT NULL AND o.status <> 'cancelled' AND ${since}
       GROUP BY o.livestock_id ORDER BY sales DESC LIMIT 6`,
      [id, days - 1],
    );
    const [byKind] = await pool.query(
      `SELECT COALESCE(a.name, 'Other') AS label, COALESCE(SUM(o.total), 0) AS value
       FROM orders o LEFT JOIN livestock l ON l.id = o.livestock_id LEFT JOIN categories c ON c.id = l.category_id LEFT JOIN animals a ON a.id = c.animal_id
       WHERE o.seller_id = ? AND o.seller_notified_at IS NOT NULL AND o.status <> 'cancelled' AND ${since}
       GROUP BY label ORDER BY value DESC LIMIT 8`,
      [id, days - 1],
    );
    const kept = Number(totals.kept);
    res.json({
      success: true,
      data: {
        range,
        weekly,
        kpis: {
          sales: Number(totals.sales),
          orders: Number(totals.orders),
          open: Number(totals.open),
          avg_order: kept ? Number(totals.sales) / kept : 0,
          messages: Number(msgs.n),
        },
        sales: buckets,
        top_listings: top.map((r) => ({ id: r.id, title: r.title, orders: Number(r.orders), sales: Number(r.sales) })),
        sales_by_kind: byKind.map((r) => ({ label: r.label, value: Number(r.value) })),
      },
    });
  } catch (error) {
    next(error);
  }
});

router.get("/taxonomy", requireSeller, async (req, res, next) => {
  try {
    const [animals] = await pool.query("SELECT id, name, kind FROM animals WHERE status = 'active' ORDER BY FIELD(kind, 'livestock', 'feed', 'manure', 'equipment'), sort_order, name");
    const [purposes] = await pool.query(
      `SELECT c.id, c.animal_id, c.name FROM categories c JOIN animals a ON a.id = c.animal_id
       WHERE c.status = 'active' AND a.status = 'active' ORDER BY c.sort_order, c.name`,
    );
    const [breeds] = await pool.query(
      `SELECT b.id, b.category_id, c.animal_id, c.name AS category_name, b.name FROM breeds b
       JOIN categories c ON c.id = b.category_id
       WHERE b.status = 'active' AND c.status = 'active' ORDER BY b.name`,
    );
    res.json({ success: true, data: { animals, purposes, breeds } });
  } catch (error) {
    next(error);
  }
});

// ---------------------------------------------------------------------------
// Listings
// ---------------------------------------------------------------------------

// Sellers cannot set the status, verification or seller themselves.
function listingBody(body) {
  const { status, verification, seller_id: sellerId, pickup_id: pickupId, ...rest } = body;
  return rest;
}

// The pickup point chosen on the form (one of the seller's), and the province
// it is in, which becomes the listing's location. Older forms (and the app
// before pickup points) still send a province and no pickup point.
async function withPickup(req, conn) {
  const pick = await pickups.chosenPickup(req.body, req.seller.id, conn);
  const body = listingBody(req.body);
  if (pick.given) body.location = pick.province || req.seller.province || body.location;
  return { body, pick };
}

async function ownListing(conn, id, sellerId) {
  const [rows] = await conn.query(
    `SELECT l.id, l.title, l.status, l.review_status, l.went_live_at, l.quantity, l.price, l.price_unit, l.price_negotiable, c.animal_id
     FROM livestock l JOIN categories c ON c.id = l.category_id WHERE l.id = ? AND l.seller_id = ?`,
    [id, sellerId],
  );
  if (!rows.length) throw notFound("Listing not found.");
  return rows[0];
}

function sellerView(listing) {
  const { created_by, seller_phone, seller_status, ...rest } = listing;
  return rest;
}

router.get("/listings", requireSeller, async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT l.id, l.title, l.status, l.review_status, l.review_note, l.verification, l.published_at, l.submitted_at,
         l.location, l.pickup_id, l.livestock_type, l.quantity, l.price, l.price_unit, l.price_negotiable, l.created_at, l.updated_at,
         a.name AS animal_name, a.kind AS animal_kind, c.name AS category_name, b.name AS breed_name,
         (SELECT li.thumb_path FROM livestock_images li WHERE li.livestock_id = l.id
            ORDER BY li.sort_order, li.id LIMIT 1) AS thumb_path
       FROM livestock l JOIN categories c ON c.id = l.category_id
       JOIN animals a ON a.id = c.animal_id
       LEFT JOIN breeds b ON b.id = l.breed_id
       WHERE l.seller_id = ? ORDER BY l.updated_at DESC, l.id DESC`,
      [req.seller.id],
    );
    res.json({ success: true, data: rows });
  } catch (error) {
    next(error);
  }
});

router.get("/listings/:id", requireSeller, async (req, res, next) => {
  try {
    const id = positiveInt(req.params.id);
    await ownListing(pool, id, req.seller.id);
    res.json({ success: true, data: sellerView(await helpers.loadOne(id)) });
  } catch (error) {
    next(error);
  }
});

// One email per listing change: a follow-up save straight after (e.g. setting
// the cover photo) doesn't send another.
const recentNotices = new Map();

function listingNotice(seller, listing, edited, listingId) {
  const key = String(listingId || listing.title);
  const last = recentNotices.get(key);
  if (last && Date.now() - last < 2 * 60 * 1000) return null;
  recentNotices.set(key, Date.now());
  if (recentNotices.size > 500) recentNotices.delete(recentNotices.keys().next().value);
  // The seller gets a "we've received it" at the same moment: a notification
  // in their account (live) and an email.
  notifySeller(seller.id, {
    type: "listing",
    title: `${edited ? "Your changes are" : "Your listing is"} being reviewed: ${listing.title}`,
    body: "We'll let you know once it's approved.",
    link: listingId ? `/seller/?tab=listings&listing=${listingId}` : "/seller/?tab=listings",
  });
  (async () => {
    const [[animal]] = await pool.query(
      "SELECT a.name, a.kind FROM categories c JOIN animals a ON a.id = c.animal_id WHERE c.id = ?",
      [listing.category_id || 0],
    );
    await emails.listingReceived(seller, { ...listing, animal_name: animal && animal.name, animal_kind: animal && animal.kind }, edited);
  })().catch((error) => console.error(`Listing receipt email: ${error.message}`));
  return notifyAdmins(
    edited ? `Listing updated for review: ${listing.title}` : `Listing added for review: ${listing.title}`,
    edited ? "A seller updated a listing" : "A seller added a listing",
    [`${sellerLabel(seller)} ${edited ? "updated" : "added"} a listing. It is hidden from the website until you approve it.`],
    [["Listing", listing.title], ["Seller", sellerLabel(seller)], ["Phone", seller.phone]],
    "/admin/livestock?review=pending",
  );
}

router.post("/listings", requireSeller, requireApproved, uploadImages, async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const { body, pick } = await withPickup(req, conn);
    const p = await helpers.payload(body, { required: true });
    if (!req.files || !req.files.length) {
      throw validationError({ images: "Please add at least one photo of the animals." });
    }
    await conn.beginTransaction();
    const [result] = await conn.query(
      `INSERT INTO livestock
         (title, category_id, breed_id, livestock_type, quantity, price, price_unit, price_negotiable,
          age_months, location, description, status, verification, seller_id, pickup_id, review_status, submitted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'unpublished', 'unverified', ?, ?, 'pending', NOW())`,
      [p.title, p.category_id, p.breed_id, p.livestock_type, p.quantity, p.price, p.price_unit, p.price_negotiable,
        p.age_months, p.location, p.description, req.seller.id, pick.given ? pick.pickup_id : null],
    );
    await helpers.saveWeight(conn, result.insertId, p);
    await helpers.storeImages(conn, result.insertId, req.files);
    await conn.commit();
    listingNotice(req.seller, p, false, result.insertId);
    res.status(201).json({ success: true, data: sellerView(await helpers.loadOne(result.insertId)) });
  } catch (error) {
    await conn.rollback().catch(() => {});
    next(error);
  } finally {
    conn.release();
  }
});

// Edits to an approved listing save straight away (it stays live or hidden as it
// was); a listing in review stays in review; one sent back goes back for review.
router.put("/listings/:id", requireSeller, requireApproved, uploadImages, async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const id = positiveInt(req.params.id);
    const before = await ownListing(conn, id, req.seller.id);
    // The seller changes anything, price and quantity too, live or not:
    // no approval needed once the listing has been approved.
    const { body, pick } = await withPickup(req, conn);
    const p = await helpers.payload(body, { required: true });
    const photoChanges = helpers.parsePhotoChanges(req.body);

    // Approved listings are saved straight away, staying live or hidden as
    // they are. A listing still in review stays in review; one sent back with
    // changes needed goes back to Frontier for review.
    const direct = before.review_status === "approved";
    await conn.beginTransaction();
    await conn.query(
      `UPDATE livestock SET title = ?, category_id = ?, breed_id = ?, livestock_type = ?, quantity = ?,
         age_months = ?, location = ?, description = ?,
         status = IF(?, status, 'unpublished'), published_at = IF(?, published_at, NULL),
         review_status = IF(?, review_status, 'pending'), review_note = IF(?, review_note, NULL),
         submitted_at = IF(?, submitted_at, NOW()),
         price = IF(?, ?, price), price_unit = IF(?, ?, price_unit), price_negotiable = IF(?, ?, price_negotiable),
         pickup_id = IF(?, ?, pickup_id)
       WHERE id = ? AND seller_id = ?`,
      [p.title, p.category_id, p.breed_id, p.livestock_type, p.quantity, p.age_months,
        p.location, p.description,
        direct, direct, direct, direct, direct,
        p.price_given ? 1 : 0, p.price, p.price_given ? 1 : 0, p.price_unit, p.price_given ? 1 : 0, p.price_negotiable,
        pick.given ? 1 : 0, pick.given ? pick.pickup_id : null,
        id, req.seller.id],
    );
    await helpers.saveWeight(conn, id, p);
    const filesToDelete = await helpers.applyPhotoChanges(conn, id, photoChanges, req.files);
    const [[{ photos }]] = await conn.query("SELECT COUNT(*) AS photos FROM livestock_images WHERE livestock_id = ?", [id]);
    if (!Number(photos)) throw validationError({ images: "Please keep at least one photo of the animals." });
    await conn.commit();
    deleteImageFiles(...filesToDelete);
    if (!direct) listingNotice(req.seller, p, true, id);
    res.json({ success: true, direct, data: sellerView(await helpers.loadOne(id)) });
  } catch (error) {
    await conn.rollback().catch(() => {});
    next(error);
  } finally {
    conn.release();
  }
});

// A seller deletes their own listing. Not while an order on it is still open
// (paid or confirmed, not yet handed over or cancelled) or stock is held for a
// buyer who is paying. Frontier's team is emailed.
router.delete("/listings/:id", requireSeller, async (req, res, next) => {
  try {
    const id = positiveInt(req.params.id);
    const listing = await ownListing(pool, id, req.seller.id);
    const [[open]] = await pool.query(
      `SELECT COUNT(*) AS n FROM orders WHERE livestock_id = ?
         AND (status IN ('confirmed', 'paid') OR (status = 'new' AND hold_until > NOW()))`,
      [id],
    );
    if (Number(open.n)) {
      throw new HttpError(409, `This listing has ${Number(open.n) === 1 ? "an order" : `${open.n} orders`} still to hand over, so it can't be deleted yet. Please contact Frontier.`);
    }
    const [images] = await pool.query("SELECT image_path, thumb_path FROM livestock_images WHERE livestock_id = ?", [id]);
    await pool.query("DELETE FROM livestock WHERE id = ? AND seller_id = ?", [id, req.seller.id]);
    images.forEach((row) => deleteImageFiles(row.image_path, row.thumb_path));
    const [[seller]] = await pool.query(`SELECT ${SELLER_FIELDS} FROM sellers WHERE id = ?`, [req.seller.id]);
    notifyAdmins(
      `Listing deleted by seller: ${listing.title}`,
      "A seller deleted a listing",
      [`${sellerLabel(seller)} deleted a listing. It is no longer on the website.`],
      [["Listing", listing.title], ["Seller", sellerLabel(seller)], ["Phone", seller.phone]],
      "/admin/livestock",
    ).catch((error) => console.error(`Listing deleted email: ${error.message}`));
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

router.post("/listings/:id/resubmit", requireSeller, requireApproved, async (req, res, next) => {
  try {
    const id = positiveInt(req.params.id);
    const listing = await ownListing(pool, id, req.seller.id);
    if (listing.review_status === "pending") throw badRequest("This listing is already waiting for review.");
    if (listing.status === "published") throw badRequest("This listing is already live.");
    await pool.query(
      `UPDATE livestock SET review_status = 'pending', review_note = NULL, submitted_at = NOW()
       WHERE id = ? AND seller_id = ?`,
      [id, req.seller.id],
    );
    listingNotice(req.seller, listing, true, id);
    res.json({ success: true, data: sellerView(await helpers.loadOne(id)) });
  } catch (error) {
    next(error);
  }
});

// ---------------------------------------------------------------------------
// Messages forwarded by Frontier. The customer's name, phone, email and
// original message are never included.
// ---------------------------------------------------------------------------

const MESSAGE_FIELDS = `i.id, i.livestock_id, i.livestock_title, i.forwarded_at, i.forward_message,
  i.seller_reply, i.seller_replied_at, i.seller_seen_at,
  (SELECT li.thumb_path FROM livestock_images li WHERE li.livestock_id = i.livestock_id
     ORDER BY li.sort_order, li.id LIMIT 1) AS cover_thumb`;

async function withThreads(rows) {
  if (!rows.length) return rows;
  const [messages] = await pool.query(
    `SELECT id, inquiry_id, sender, body, created_at FROM inquiry_messages
     WHERE inquiry_id IN (?) AND (to_seller = 1 OR sender = 'seller') ORDER BY created_at, id`,
    [rows.map((r) => r.id)],
  );
  return rows.map((r) => ({ ...r, messages: messages.filter((m) => m.inquiry_id === r.id).map(({ inquiry_id, ...m }) => m) }));
}

router.get("/messages", requireSeller, async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT ${MESSAGE_FIELDS} FROM inquiries i
       WHERE i.seller_id = ? AND i.forwarded_at IS NOT NULL
       ORDER BY GREATEST(COALESCE((SELECT MAX(m.created_at) FROM inquiry_messages m WHERE m.inquiry_id = i.id), i.forwarded_at), i.forwarded_at) DESC, i.id DESC
       LIMIT 200`,
      [req.seller.id],
    );
    res.json({ success: true, data: await withThreads(rows) });
  } catch (error) {
    next(error);
  }
});

async function ownMessage(id, sellerId) {
  const [[row]] = await pool.query(
    `SELECT ${MESSAGE_FIELDS} FROM inquiries i WHERE i.id = ? AND i.seller_id = ? AND i.forwarded_at IS NOT NULL`,
    [id, sellerId],
  );
  if (!row) throw notFound("Message not found.");
  return row;
}

router.post("/messages/:id/seen", requireSeller, async (req, res, next) => {
  try {
    const id = positiveInt(req.params.id);
    await ownMessage(id, req.seller.id);
    await pool.query("UPDATE inquiries SET seller_seen_at = NOW() WHERE id = ?", [id]);
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

router.post("/messages/:id/reply", requireSeller, async (req, res, next) => {
  try {
    const id = positiveInt(req.params.id);
    const message = await ownMessage(id, req.seller.id);
    const reply = text(req.body.reply, 2000);
    if (!reply) throw badRequest(reply === undefined ? "Your reply must be 2000 characters or fewer." : "Please write a reply.");
    await pool.query("INSERT INTO inquiry_messages (inquiry_id, sender, body) VALUES (?, 'seller', ?)", [id, reply]);
    await pool.query(
      `UPDATE inquiries SET seller_reply = ?, seller_replied_at = NOW(), seller_seen_at = COALESCE(seller_seen_at, NOW())
       WHERE id = ?`,
      [reply, id],
    );
    notifyAdmins(
      `Seller replied: ${message.livestock_title}`,
      "A seller replied",
      [`${sellerLabel(req.seller)} replied about "${message.livestock_title}":`, reply],
      [["Seller phone", req.seller.phone]],
      `/admin/inquiries?id=${id}`,
    );
    res.json({ success: true, data: (await withThreads([await ownMessage(id, req.seller.id)]))[0] });
  } catch (error) {
    next(error);
  }
});

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Orders on the seller's listings: only those Frontier has told them about
// (paid or confirmed by the team), never the buyer's contact details.
// ---------------------------------------------------------------------------

router.get("/orders", requireSeller, async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT o.id, o.livestock_id, o.livestock_title, o.quantity, o.unit_price, o.price_unit, o.total,
              o.status, o.payment_status, o.created_at, o.paid_at, o.seller_notified_at, o.updated_at,
              o.handover_method, o.handed_over_at, o.handed_over_by, o.received_at, o.received_note,
              o.sent_method, o.sent_at, o.sent_note, o.seller_paid_at, o.seller_paid_ref, o.transport_booking_id,
              tb.status AS transport_status, tb.provider_id AS transport_provider_id,
              a.name AS animal_name, a.kind AS animal_kind, l.location,
              (SELECT li.thumb_path FROM livestock_images li WHERE li.livestock_id = o.livestock_id ORDER BY li.sort_order, li.id LIMIT 1) AS thumb_path
       FROM orders o
       LEFT JOIN livestock l ON l.id = o.livestock_id
       LEFT JOIN categories c ON c.id = l.category_id
       LEFT JOIN animals a ON a.id = c.animal_id
       LEFT JOIN transport_bookings tb ON tb.id = o.transport_booking_id
       WHERE o.seller_id = ? AND o.seller_notified_at IS NOT NULL
       ORDER BY o.seller_notified_at DESC, o.id DESC
       LIMIT 500`,
      [req.seller.id],
    );
    const photos = await handover.photosOf(rows.map((r) => r.id));
    res.json({
      success: true,
      data: rows.map((o) => ({
        id: o.id,
        reference: orderRef(o.id),
        livestock_id: o.livestock_id,
        title: o.livestock_title,
        thumb_path: o.thumb_path,
        location: o.location,
        quantity: o.quantity,
        units: headCount(o.quantity, o.animal_name, o.animal_kind, o.price_unit),
        price_unit: o.price_unit,
        unit_price: Number(o.unit_price),
        total: Number(o.total),
        status: o.status,
        paid: o.payment_status === "paid",
        ordered_at: o.seller_notified_at || o.created_at,
        updated_at: o.updated_at,
        handover_method: o.handover_method,
        handed_over_at: o.handed_over_at,
        handed_over_by: o.handed_over_by,
        received_at: o.received_at,
        received_note: o.received_note,
        sent_method: o.sent_method,
        sent_at: o.sent_at,
        sent_note: o.sent_note,
        seller_paid_at: o.seller_paid_at,
        seller_paid_ref: o.seller_paid_ref,
        can_send: handover.canSend(o),
        can_hand_over: handover.canHandOver(o),
        photos: photos.get(o.id) || [],
        transport: o.transport_booking_id ? {
          id: o.transport_booking_id,
          reference: transportCore.bookingRef(o.transport_booking_id),
          status: o.transport_status,
          status_label: transportCore.STATUS_LABELS[o.transport_status] || o.transport_status,
          group: transportViews.groupOf(o.transport_status),
        } : null,
      })),
    });
  } catch (error) {
    next(error);
  }
});

// Step 1: the seller marks a paid order as delivered or collected, with photos.
router.post("/orders/:id/sent", requireSeller, uploadImages, async (req, res, next) => {
  try {
    const id = positiveInt(req.params.id);
    const [[own]] = await pool.query(
      "SELECT id FROM orders WHERE id = ? AND seller_id = ? AND seller_notified_at IS NOT NULL",
      [id || 0, req.seller.id],
    );
    if (!own) throw notFound("Order not found.");
    await handover.markSent(id, String(req.body.method || ""), { kind: "seller", name: sellerLabel(req.seller) }, req.files, text(req.body.note, 500) || null, req.ip);
    res.json({ success: true, message: "Done. The customer has been asked to confirm." });
  } catch (error) {
    next(error);
  }
});

// After the buyer has confirmed, the seller marks the order as handed over:
// it's then Completed and Frontier processes the seller's funds.
router.post("/orders/:id/handover", requireSeller, async (req, res, next) => {
  try {
    const id = positiveInt(req.params.id);
    const [[own]] = await pool.query(
      "SELECT id FROM orders WHERE id = ? AND seller_id = ? AND seller_notified_at IS NOT NULL",
      [id || 0, req.seller.id],
    );
    if (!own) throw notFound("Order not found.");
    await handover.handOver(id, { kind: "seller", name: sellerLabel(req.seller) }, req.ip);
    res.json({ success: true, message: "Marked as handed over. Frontier will now pay you." });
  } catch (error) {
    next(error);
  }
});

// ---------------------------------------------------------------------------
// Transport: the seller's pickup point, and the collection of their paid
// orders by a transport provider.
// ---------------------------------------------------------------------------

// Where transport providers collect this seller's goods.
router.put("/me/pickup", requireSeller, async (req, res, next) => {
  try {
    // Just a pin (the app and the website): the district comes from the map
    // when it is in the seller's province; it can stay unknown.
    const pin = transportCore.point(req.body.pickup_lat, req.body.pickup_lng);
    if (pin && !req.body.pickup_district) {
      const place = await placeOf(pin);
      if (place.district && (!req.seller.province || place.province === req.seller.province)) req.body.pickup_district = place.district;
    }
    const { errors, pickup } = readPickup(req.body, req.seller.province, { required: true, anyDistrict: Boolean(pin) });
    // A name customers see, e.g. "Lusaka Main Store" (optional; else the town).
    const named = "pickup_name" in req.body ? pickups.readName(req.body.pickup_name, { required: false }) : null;
    if (named && named.error) errors.pickup_name = named.error;
    if (Object.keys(errors).length) throw validationError(errors);
    await pool.query(
      `UPDATE sellers SET pickup_district = ?, pickup_address = ?, pickup_lat = ?, pickup_lng = ?${named ? ", pickup_name = ?" : ""} WHERE id = ?`,
      [pickup.district, pickup.address, pickup.lat, pickup.lng, ...(named ? [named.name] : []), req.seller.id],
    );
    res.json({ success: true, message: "Pickup point saved. Customers can now choose transport for your listings.", data: await loadSeller(req.seller.id) });
  } catch (error) {
    next(error);
  }
});

// All the seller's pickup points: the main one, then the store branches.
router.get("/me/pickups", requireSeller, async (req, res, next) => {
  try {
    res.json({ success: true, data: await pickups.sellerPoints(req.seller.id) });
  } catch (error) {
    next(error);
  }
});

// A branch from the form: name, map pin and address (the district comes
// from the map; branches can be in any province).
async function readBranch(body) {
  const pin = transportCore.point(body.pickup_lat, body.pickup_lng);
  let place = null;
  if (pin) {
    place = await placeOf(pin);
    if (!body.pickup_district && place.district) body.pickup_district = place.district;
  }
  const { errors, pickup } = readPickup(body, null, { required: true, anyDistrict: true });
  // No name needed: a branch goes by its town (older forms may still send one).
  const named = pickups.readName(body.pickup_name || body.name);
  if (named.error) errors.pickup_name = named.error;
  if (Object.keys(errors).length) throw validationError(errors);
  return { ...pickup, name: named.name, province: pickups.provinceOf(pickup.district, place && place.province) };
}
const MAX_BRANCHES = 50;

router.post("/me/pickups", requireSeller, async (req, res, next) => {
  try {
    const [[{ n }]] = await pool.query("SELECT COUNT(*) AS n FROM seller_pickups WHERE seller_id = ?", [req.seller.id]);
    if (Number(n) >= MAX_BRANCHES) throw validationError({ pickup_name: `You can have up to ${MAX_BRANCHES} pickup points.` });
    const b = await readBranch(req.body);
    const [r] = await pool.query(
      "INSERT INTO seller_pickups (seller_id, name, district, province, address, lat, lng) VALUES (?, ?, ?, ?, ?, ?, ?)",
      [req.seller.id, b.name, b.district, b.province, b.address, b.lat, b.lng],
    );
    res.status(201).json({ success: true, message: "Pickup point added.", id: r.insertId, data: await pickups.sellerPoints(req.seller.id) });
  } catch (error) {
    next(error);
  }
});

router.put("/me/pickups/:id", requireSeller, async (req, res, next) => {
  try {
    const id = positiveInt(req.params.id);
    const [[own]] = await pool.query("SELECT id FROM seller_pickups WHERE id = ? AND seller_id = ?", [id || 0, req.seller.id]);
    if (!own) throw notFound("Pickup point not found.");
    const b = await readBranch(req.body);
    await pool.query(
      "UPDATE seller_pickups SET name = ?, district = ?, province = ?, address = ?, lat = ?, lng = ? WHERE id = ?",
      [b.name, b.district, b.province, b.address, b.lat, b.lng, id],
    );
    // Its listings show under the province it is in now.
    if (b.province) await pool.query("UPDATE livestock SET location = ? WHERE pickup_id = ? AND seller_id = ?", [b.province, id, req.seller.id]);
    res.json({ success: true, message: "Pickup point saved.", data: await pickups.sellerPoints(req.seller.id) });
  } catch (error) {
    next(error);
  }
});

// Make a branch the main pickup point. The two swap places: the branch's
// place goes on the seller, the old main place becomes this branch. Every
// listing stays at its real place (pickup_id is swapped with it), so nothing
// a customer sees changes but the Main tag. The seller's province follows
// the main point.
router.post("/me/pickups/:id/main", requireSeller, async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const id = positiveInt(req.params.id);
    await conn.beginTransaction();
    const [[b]] = await conn.query("SELECT * FROM seller_pickups WHERE id = ? AND seller_id = ? FOR UPDATE", [id || 0, req.seller.id]);
    if (!b) throw notFound("Pickup point not found.");
    const [[s]] = await conn.query(
      "SELECT province, pickup_name, pickup_district, pickup_address, pickup_lat, pickup_lng FROM sellers WHERE id = ? FOR UPDATE",
      [req.seller.id],
    );
    await conn.query(
      `UPDATE sellers SET pickup_name = ?, pickup_district = ?, pickup_address = ?, pickup_lat = ?, pickup_lng = ?,
         province = COALESCE(?, province) WHERE id = ?`,
      [b.name, b.district, b.address, b.lat, b.lng, PROVINCES.includes(b.province) ? b.province : null, req.seller.id],
    );
    if (s.pickup_lat === null || s.pickup_lng === null) {
      // No main place yet: the branch simply becomes it.
      await conn.query("UPDATE livestock SET pickup_id = NULL WHERE pickup_id = ? AND seller_id = ?", [id, req.seller.id]);
      await conn.query("DELETE FROM seller_pickups WHERE id = ?", [id]);
    } else {
      const oldProvince = pickups.provinceOf(s.pickup_district, s.province);
      await conn.query(
        "UPDATE seller_pickups SET name = ?, district = ?, province = ?, address = ?, lat = ?, lng = ? WHERE id = ?",
        [s.pickup_name || null, s.pickup_district || null, oldProvince,
          s.pickup_address || s.pickup_district || oldProvince || "Pickup point", s.pickup_lat, s.pickup_lng, id],
      );
      await conn.query(
        "UPDATE livestock SET pickup_id = IF(pickup_id IS NULL, ?, NULL) WHERE seller_id = ? AND (pickup_id IS NULL OR pickup_id = ?)",
        [id, req.seller.id, id],
      );
    }
    await conn.commit();
    res.json({ success: true, message: `${b.address || b.name || b.district || "That pickup point"} is now your main pickup point.`, data: await pickups.sellerPoints(req.seller.id) });
  } catch (error) {
    await conn.rollback().catch(() => {});
    next(error);
  } finally {
    conn.release();
  }
});

// Only once no listing is collected from it (they are moved first).
router.delete("/me/pickups/:id", requireSeller, async (req, res, next) => {
  try {
    const id = positiveInt(req.params.id);
    const [[own]] = await pool.query("SELECT id, name, district, province FROM seller_pickups WHERE id = ? AND seller_id = ?", [id || 0, req.seller.id]);
    if (!own) throw notFound("Pickup point not found.");
    const [[{ n }]] = await pool.query("SELECT COUNT(*) AS n FROM livestock WHERE pickup_id = ?", [id]);
    if (Number(n)) {
      throw new HttpError(409, `${n} listing${Number(n) === 1 ? " is" : "s are"} collected from ${own.name || own.district || own.province || "this pickup point"}. Choose another pickup point for ${Number(n) === 1 ? "it" : "them"} first.`);
    }
    await pool.query("DELETE FROM seller_pickups WHERE id = ? AND seller_id = ?", [id, req.seller.id]);
    res.json({ success: true, message: "Pickup point removed.", data: await pickups.sellerPoints(req.seller.id) });
  } catch (error) {
    next(error);
  }
});

async function sellerBooking(req) {
  const id = positiveInt(req.params.id);
  const b = id ? await transport.loadBooking(id) : null;
  if (!b || Number(b.seller_id) !== Number(req.seller.id)) throw notFound("Delivery not found.");
  return b;
}
const sellerWho = (req) => ({ party: "seller", id: req.seller.id, name: sellerLabel(req.seller) });

router.get("/transport/:id", requireSeller, async (req, res, next) => {
  try {
    const b = await sellerBooking(req);
    const data = await transportViews.detail(b, "seller");
    const subs = await transport.submissionsOf(pool, b.id);
    // The seller is kept informed; the provider's records move it along.
    data.can = { ready: false, record: false, confirm: false };
    void subs;
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
});

router.get("/transport/:id/track", requireSeller, async (req, res, next) => {
  try {
    const b = await sellerBooking(req);
    res.json({ success: true, data: await transportViews.track(b.id, req.query.after) });
  } catch (error) {
    next(error);
  }
});

router.get("/transport/:id/route", requireSeller, async (req, res, next) => {
  try {
    const b = await sellerBooking(req);
    res.json({ success: true, data: await transportViews.liveRoute(b.id, "seller") });
  } catch (error) {
    next(error);
  }
});

router.post("/transport/:id/ready", requireSeller, async (req, res, next) => {
  try {
    const b = await sellerBooking(req);
    await transport.sellerReady(sellerWho(req), b.id);
    res.json({ success: true, message: "The provider has been told the goods are ready." });
  } catch (error) {
    next(error);
  }
});

router.post("/transport/:id/collection", requireSeller, uploadTransportPhotos, async (req, res, next) => {
  try {
    const b = await sellerBooking(req);
    await transport.submitCollection(sellerWho(req), b.id, req.files, req.body);
    res.json({ success: true, message: "Handover recorded." });
  } catch (error) {
    next(error);
  }
});

router.post("/transport/:id/confirm", requireSeller, async (req, res, next) => {
  try {
    const b = await sellerBooking(req);
    await transport.confirmCollection(sellerWho(req), b.id);
    res.json({ success: true, message: "Collection confirmed. The provider can start the delivery." });
  } catch (error) {
    next(error);
  }
});

// The app's phones, for push notifications.
router.use(require("../services/push").routes("seller", requireSeller, (req) => ({ id: req.seller.id })));

router.get("/notifications", requireSeller, async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT id, type, title, body, link, read_at, created_at FROM seller_notifications
       WHERE seller_id = ? ORDER BY created_at DESC, id DESC LIMIT 30`,
      [req.seller.id],
    );
    res.json({ success: true, data: rows, unread: await unreadCount(req.seller.id) });
  } catch (error) {
    next(error);
  }
});

router.post("/notifications/read", requireSeller, async (req, res, next) => {
  try {
    const ids = Array.isArray(req.body.ids) ? req.body.ids.map((v) => positiveInt(v)).filter(Boolean).slice(0, 100) : null;
    if (ids && ids.length) {
      await pool.query("UPDATE seller_notifications SET read_at = NOW() WHERE seller_id = ? AND read_at IS NULL AND id IN (?)", [req.seller.id, ids]);
    } else {
      await pool.query("UPDATE seller_notifications SET read_at = NOW() WHERE seller_id = ? AND read_at IS NULL", [req.seller.id]);
    }
    res.json({ success: true, unread: await unreadCount(req.seller.id) });
  } catch (error) {
    next(error);
  }
});

// Live updates for an open dashboard (Server-Sent Events).
router.get("/notifications/stream", requireSeller, (req, res) => {
  subscribe(req.seller.id, req, res);
});

module.exports = router;
