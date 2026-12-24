// Sellers: the farmers and suppliers whose livestock Frontier lists. Admin
// only. Visitors never see sellers - every inquiry comes to Frontier, and the
// listing it was sent from tells the team which seller it is for.
const express = require("express");
const pool = require("../../db");
const { positiveInt, text, isEmail, isPhone, oneOf, badRequest, notFound, HttpError, PROVINCES } = require("../../lib/validate");
const { sendEmail, appUrl } = require("../../services/mailer");
const emails = require("../../lib/emails");
const { notifySeller, disconnectSeller } = require("../../services/notifications");
const { readPickup } = require("../../lib/transport/pickup");
const { listSuppliers, isSupplier, isSlugShape } = require("../../lib/suppliers");

const router = express.Router();
const STATUSES = ["active", "inactive"];

function payload(body) {
  const name = text(body.name, 120);
  const businessName = text(body.business_name, 150);
  const phone = text(body.phone, 30);
  const email = text(body.email, 255);
  const province = text(body.province, 50);
  const address = text(body.address, 255);
  const notes = text(body.notes, 2000);
  const status = oneOf(body.status || "active", STATUSES);

  const errors = {};
  if (!name) errors.name = name === undefined ? "Name must be 120 characters or fewer." : "Name is required.";
  else if (name.length < 2) errors.name = "Please enter the seller's full name.";
  if (businessName === undefined) errors.business_name = "Business name must be 150 characters or fewer.";
  if (!phone) errors.phone = "Phone number is required.";
  else if (!isPhone(phone)) errors.phone = "Please enter a valid phone number, e.g. 0977 123 456 or +260 977 123 456.";
  if (email === undefined || (email && !isEmail(email))) errors.email = "Please enter a valid email address.";
  if (province === undefined || (province && !PROVINCES.includes(province)))
    errors.province = "Please choose one of Zambia's 10 provinces.";
  if (address === undefined) errors.address = "Address must be 255 characters or fewer.";
  if (notes === undefined) errors.notes = "Notes must be 2000 characters or fewer.";
  if (!status) errors.status = "Invalid status.";
  // Trusted supplier (admin Suppliers page), or none (""); checked against
  // the suppliers table by checkSupplier.
  const supplier = body.supplier_slug == null || body.supplier_slug === "" ? null : String(body.supplier_slug);
  if (supplier && !isSlugShape(supplier)) errors.supplier_slug = "Please choose one of the trusted suppliers.";

  if (Object.keys(errors).length) {
    const error = new HttpError(422, "Please correct the highlighted fields.");
    error.errors = errors;
    throw error;
  }
  return { name, business_name: businessName, phone, email, province, address, notes, status, supplier_slug: supplier };
}

// The supplier must be one on the admin Suppliers page.
async function checkSupplier(p) {
  if (p.supplier_slug && !(await isSupplier(p.supplier_slug))) {
    const error = new HttpError(422, "Please correct the highlighted fields.");
    error.errors = { supplier_slug: "Please choose one of the trusted suppliers." };
    throw error;
  }
  return p;
}

// Never select password_hash.
const COLUMNS = `s.id, s.name, s.business_name, s.phone, s.email, s.province, s.address, s.notes, s.status, s.supplier_slug,
  s.pickup_district, s.pickup_address, s.pickup_lat, s.pickup_lng,
  s.account_status, s.account_note, s.approved_at, s.last_login_at, s.created_at, s.updated_at`;

const COUNTS = `
  (SELECT COUNT(*) FROM livestock l WHERE l.seller_id = s.id AND l.review_status = 'pending') AS pending_count,
  (SELECT COUNT(*) FROM livestock l WHERE l.seller_id = s.id) AS listing_count,
  (SELECT COUNT(*) FROM livestock l WHERE l.seller_id = s.id AND l.status = 'published') AS published_count,
  (SELECT COUNT(*) FROM inquiries i WHERE i.seller_id = s.id) AS inquiry_count,
  (SELECT COUNT(*) FROM inquiries i WHERE i.seller_id = s.id AND i.status = 'new' AND i.is_archived = 0) AS new_inquiry_count`;

router.get("/", async (req, res, next) => {
  try {
    const where = ["1 = 1"];
    const params = [];
    // "active" means approved: active, and either added by an admin or an
    // approved account.
    const status = oneOf(req.query.status, STATUSES);
    if (status === "active") where.push("s.status = 'active' AND (s.account_status IS NULL OR s.account_status = 'approved')");
    else if (status) where.push("s.status = 'inactive'");
    const account = oneOf(req.query.account, ["pending", "approved", "rejected"]);
    if (account) {
      where.push("s.account_status = ?");
      params.push(account);
    }
    const q = text(req.query.q, 100);
    if (q) {
      const like = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
      where.push("(s.name LIKE ? OR s.business_name LIKE ? OR s.phone LIKE ? OR s.email LIKE ? OR s.province LIKE ?)");
      params.push(like, like, like, like, like);
    }
    const [rows] = await pool.query(
      `SELECT ${COLUMNS}, ${COUNTS} FROM sellers s WHERE ${where.join(" AND ")}
       ORDER BY s.account_status = 'pending' DESC, s.name, s.id`,
      params,
    );
    const [[summary]] = await pool.query(
      `SELECT COUNT(*) AS total, COALESCE(SUM(status = 'active' AND (account_status IS NULL OR account_status = 'approved')), 0) AS active, COALESCE(SUM(status = 'inactive'), 0) AS inactive,
         COALESCE(SUM(account_status = 'pending'), 0) AS pending
       FROM sellers`,
    );
    res.json({
      success: true,
      data: rows,
      summary: {
        all: Number(summary.total),
        active: Number(summary.active),
        inactive: Number(summary.inactive),
        pending: Number(summary.pending),
      },
      // For the "Trusted supplier" choice in the seller form (and the
      // listing form's tick cards).
      suppliers: (await listSuppliers({ all: true })).map(({ slug, name, logo, status }) => ({ slug, name, logo, status })),
    });
  } catch (error) {
    next(error);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    const id = positiveInt(req.params.id);
    const [rows] = await pool.query(`SELECT ${COLUMNS}, ${COUNTS} FROM sellers s WHERE s.id = ?`, [id]);
    if (!rows.length) throw notFound("Seller not found.");
    const [listings] = await pool.query(
      `SELECT l.id, l.title, l.status, l.review_status, l.review_note, l.verification, l.published_at, l.location, l.livestock_type, l.quantity,
         a.name AS animal_name, c.name AS category_name, b.name AS breed_name,
         (SELECT li.thumb_path FROM livestock_images li WHERE li.livestock_id = l.id
            ORDER BY li.sort_order, li.id LIMIT 1) AS thumb_path,
         (SELECT COUNT(*) FROM inquiries i WHERE i.livestock_id = l.id) AS inquiry_count
       FROM livestock l JOIN categories c ON c.id = l.category_id
       JOIN animals a ON a.id = c.animal_id
       LEFT JOIN breeds b ON b.id = l.breed_id
       WHERE l.seller_id = ? ORDER BY l.created_at DESC, l.id DESC`,
      [id],
    );
    const [inquiries] = await pool.query(
      `SELECT i.id, i.full_name, i.phone, i.email, i.livestock_id, i.livestock_title, i.status, i.is_archived, i.created_at
       FROM inquiries i WHERE i.seller_id = ? ORDER BY i.created_at DESC, i.id DESC LIMIT 100`,
      [id],
    );
    res.json({ success: true, data: { ...rows[0], listings, inquiries } });
  } catch (error) {
    next(error);
  }
});

// The pickup point from the Add / Edit Seller form (optional; empty clears it).
function pickupOf(body, province) {
  const { errors, pickup } = readPickup(body, province, { who: "admin" });
  if (Object.keys(errors).length) {
    const e = new HttpError(422, "Please correct the highlighted fields.");
    e.errors = errors;
    throw e;
  }
  return pickup;
}
const pickupValues = (k) => (k ? [k.district, k.address, k.lat, k.lng] : [null, null, null, null]);

router.post("/", async (req, res, next) => {
  try {
    const p = await checkSupplier(payload(req.body));
    const pickup = pickupOf(req.body, p.province);
    const [result] = await pool.query(
      `INSERT INTO sellers (name, business_name, phone, email, province, address, notes, status, supplier_slug,
         pickup_district, pickup_address, pickup_lat, pickup_lng)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [p.name, p.business_name, p.phone, p.email, p.province, p.address, p.notes, p.status, p.supplier_slug, ...pickupValues(pickup)],
    );
    // "Send them a sign-in link": they choose a password and sign in, as if they'd signed up.
    let setup = null;
    if (["1", "true", "on"].includes(String(req.body.send_link)) && p.email) setup = await sellerPasswordLink({ id: result.insertId, name: p.name, email: p.email }, req.admin && req.admin.name);
    const [rows] = await pool.query(`SELECT ${COLUMNS} FROM sellers s WHERE s.id = ?`, [result.insertId]);
    res.status(201).json({ success: true, data: rows[0], ...(setup ? { setup_link: setup.link, emailed: Boolean(setup.mail.sent) } : {}) });
  } catch (error) {
    next(error);
  }
});

router.put("/:id", async (req, res, next) => {
  try {
    const id = positiveInt(req.params.id);
    const p = await checkSupplier(payload(req.body));
    // Forms that don't send the pickup fields leave the pickup point as it is.
    const withPickup = ["pickup_district", "pickup_address", "pickup_lat", "pickup_lng"].some((k) => k in req.body);
    const pickup = withPickup ? pickupOf(req.body, p.province) : null;
    // Forms that don't send supplier_slug leave the supplier link as it is.
    const withSupplier = "supplier_slug" in req.body;
    const [result] = await pool.query(
      `UPDATE sellers SET name = ?, business_name = ?, phone = ?, email = ?, province = ?, address = ?, notes = ?, status = ?
         ${withSupplier ? ", supplier_slug = ?" : ""}
         ${withPickup ? ", pickup_district = ?, pickup_address = ?, pickup_lat = ?, pickup_lng = ?" : ""}
       WHERE id = ?`,
      [p.name, p.business_name, p.phone, p.email, p.province, p.address, p.notes, p.status, ...(withSupplier ? [p.supplier_slug] : []), ...(withPickup ? pickupValues(pickup) : []), id],
    );
    if (!result.affectedRows) throw notFound("Seller not found.");
    const [rows] = await pool.query(`SELECT ${COLUMNS} FROM sellers s WHERE s.id = ?`, [id]);
    res.json({ success: true, data: rows[0] });
  } catch (error) {
    next(error);
  }
});

router.patch("/:id/status", async (req, res, next) => {
  try {
    const status = oneOf(req.body.status, STATUSES);
    if (!status) throw badRequest("Status must be active or inactive.");
    const id = positiveInt(req.params.id);
    const [[before]] = await pool.query("SELECT status FROM sellers WHERE id = ?", [id]);
    const [result] = await pool.query("UPDATE sellers SET status = ? WHERE id = ?", [status, id]);
    if (!result.affectedRows) throw notFound("Seller not found.");
    if (status === "inactive") disconnectSeller(id);
    if (before && before.status !== status) emails.accountStatus(id, status === "active");
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

// Approve or reject a seller who registered on the website. The seller is
// emailed either way.
router.patch("/:id/account", async (req, res, next) => {
  try {
    const id = positiveInt(req.params.id);
    const action = oneOf(req.body.action, ["approve", "reject"]);
    if (!action) throw badRequest("Choose approve or reject.");
    const note = text(req.body.note, 500);
    if (note === undefined) throw badRequest("The note must be 500 characters or fewer.");
    const [[seller]] = await pool.query(
      "SELECT id, name, email, account_status FROM sellers WHERE id = ? AND password_hash IS NOT NULL",
      [id],
    );
    if (!seller) throw notFound("This seller has no account to approve.");
    if (action === "approve") {
      await pool.query(
        `UPDATE sellers SET account_status = 'approved', account_note = NULL, status = 'active',
           approved_at = COALESCE(approved_at, NOW()) WHERE id = ?`,
        [id],
      );
    } else {
      await pool.query("UPDATE sellers SET account_status = 'rejected', account_note = ? WHERE id = ?", [note, id]);
    }
    await notifySeller(id, action === "approve"
      ? { type: "account", title: "Your seller account is approved", body: "You can now add your livestock. Each listing is checked before it goes live.", link: "/seller/" }
      : { type: "account", title: "Your seller account was not approved", body: note || "Please contact Frontier if you have questions.", link: "/seller/?tab=profile" });
    const result = await sendEmail({
      to: seller.email,
      subject: action === "approve" ? "Your seller account is approved" : "About your seller account",
      heading: action === "approve" ? "You can start selling" : "Your seller account was not approved",
      paragraphs: action === "approve"
        ? [`Hi ${seller.name},`, "Your Frontier Marketplace seller account has been approved. You can now add your livestock. Each listing is checked by our team before it goes live."]
        : [`Hi ${seller.name},`, "Thank you for registering. We could not approve your seller account at this time."],
      quote: action === "approve" ? null : note || null,
      after: action === "approve" ? [] : ["Reply to this email if you have questions."],
      button: action === "approve" ? { label: "Add your first listing", url: appUrl("/seller/") } : null,
    });
    const [rows] = await pool.query(`SELECT ${COLUMNS}, ${COUNTS} FROM sellers s WHERE s.id = ?`, [id]);
    res.json({ success: true, data: rows[0], emailed: result.sent });
  } catch (error) {
    next(error);
  }
});

// A seller with listings can't be deleted, so no listing silently loses its
// seller. Their past inquiries keep the seller's name.
// A link for the seller to choose a password and sign in, like signing up
// (a seller Frontier added has no password). Their account is approved.
async function sellerPasswordLink(seller, adminName) {
  const crypto = require("crypto");
  const { sendEmail, appUrl } = require("../../services/mailer");
  const token = crypto.randomBytes(32).toString("hex");
  const hash = crypto.createHash("sha256").update(token).digest("hex");
  await pool.query("DELETE FROM seller_password_resets WHERE seller_id = ? OR expires_at < NOW()", [seller.id]);
  await pool.query("INSERT INTO seller_password_resets (seller_id, token_hash, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 72 HOUR))", [seller.id, hash]);
  await pool.query("UPDATE sellers SET account_status = 'approved', approved_at = COALESCE(approved_at, NOW()) WHERE id = ? AND (account_status IS NULL OR account_status <> 'approved')", [seller.id]);
  const link = appUrl(`/seller/reset?token=${token}`);
  let mail = { sent: false, error: "no email address" };
  if (seller.email) {
    try {
      mail = (await sendEmail({
        to: seller.email,
        subject: "Your Frontier Marketplace seller account",
        heading: "Choose your password",
        paragraphs: [`Hi ${String(seller.name).split(/\s+/)[0]},`, `${adminName ? `${adminName} at Frontier` : "Frontier"} has set up your seller account. Use the button below to choose your password, then sign in to manage your listings and orders. The link works for 3 days.`],
        button: { label: "Choose your password", url: link },
      })) || { sent: true };
      if (mail.sent === undefined) mail.sent = true;
    } catch (error) {
      mail = { sent: false, error: error.message };
    }
  }
  return { link, mail };
}

router.post("/:id/password-link", async (req, res, next) => {
  try {
    const [[seller]] = await pool.query("SELECT id, name, email FROM sellers WHERE id = ?", [positiveInt(req.params.id) || 0]);
    if (!seller) throw notFound("Seller not found.");
    const { link, mail } = await sellerPasswordLink(seller, req.admin && req.admin.name);
    res.json({ success: true, message: mail.sent ? `We've emailed ${seller.name} a link to choose their password.` : `The email didn't go (${mail.error}): share the link with ${seller.name} yourself.`, setup_link: link, emailed: Boolean(mail.sent) });
  } catch (error) {
    next(error);
  }
});

router.delete("/:id", async (req, res, next) => {
  try {
    const id = positiveInt(req.params.id);
    const [[{ count }]] = await pool.query("SELECT COUNT(*) AS count FROM livestock WHERE seller_id = ?", [id]);
    if (Number(count) > 0) {
      throw new HttpError(
        409,
        `This seller has ${count} listing${Number(count) === 1 ? "" : "s"}. Move ${Number(count) === 1 ? "it" : "them"} to another seller or delete ${Number(count) === 1 ? "it" : "them"} first, or mark the seller inactive instead.`,
      );
    }
    const [result] = await pool.query("DELETE FROM sellers WHERE id = ?", [id]);
    if (!result.affectedRows) throw notFound("Seller not found.");
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
