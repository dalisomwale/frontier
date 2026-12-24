// Trusted suppliers (admin Suppliers page): add, edit, show or hide, order
// and remove the companies under "Browse by Suppliers" and in the Suppliers
// menu. The slug is made from the name when a supplier is added and never
// changes, so its page link keeps working.
const express = require("express");
const pool = require("../../db");
const { positiveInt, text, oneOf, notFound, HttpError } = require("../../lib/validate");
const { listSuppliers, uniqueSlug } = require("../../lib/suppliers");
const { uploadSupplierLogo, saveSupplierLogo, deleteSupplierLogo } = require("../../middleware/upload");

const router = express.Router();
const STATUSES = ["active", "hidden"];

function invalid(errors) {
  const error = new HttpError(422, "Please correct the highlighted fields.");
  error.errors = errors;
  return error;
}

// name, url (optional, http/https) and status from the form.
function payload(body, { logoRequired }, file) {
  const name = text(body.name, 150);
  const rawUrl = text(body.url, 255);
  const status = oneOf(body.status || "active", STATUSES);
  const errors = {};
  if (!name) errors.name = name === undefined ? "The name must be 150 characters or fewer." : "Please enter the supplier's name.";
  else if (name.length < 2) errors.name = "Please enter the supplier's name.";
  let url = null;
  if (rawUrl === undefined) errors.url = "The website must be 255 characters or fewer.";
  else if (rawUrl) {
    const withScheme = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
    try {
      const parsed = new URL(withScheme);
      if (!/^https?:$/.test(parsed.protocol) || !parsed.hostname.includes(".")) throw new Error("bad");
      url = parsed.href;
    } catch {
      errors.url = "Please enter a website like www.example.co.zm, or leave it empty.";
    }
  }
  if (!status) errors.status = "Choose whether it shows on the website.";
  if (logoRequired && !file) errors.logo = "Please choose the supplier's logo.";
  if (Object.keys(errors).length) throw invalid(errors);
  return { name, url, status };
}

// Every supplier with how many live products show on its page and how many
// listings / seller accounts are linked to it.
router.get("/", async (req, res, next) => {
  try {
    const list = await listSuppliers({ all: true });
    const [counts] = await pool.query(
      `SELECT x.slug,
         (SELECT COUNT(*) FROM livestock l JOIN categories c ON c.id = l.category_id JOIN animals a ON a.id = c.animal_id
          LEFT JOIN breeds b ON b.id = l.breed_id
          WHERE l.status = 'published' AND c.status = 'active' AND a.status = 'active' AND (l.breed_id IS NULL OR b.status = 'active')
            AND COALESCE(l.supplier_slug, (SELECT ss.supplier_slug FROM sellers ss WHERE ss.id = l.seller_id)) = x.slug) AS product_count,
         (SELECT COUNT(*) FROM livestock l WHERE l.supplier_slug = x.slug) AS ticked_count,
         (SELECT COUNT(*) FROM sellers s WHERE s.supplier_slug = x.slug) AS seller_count
       FROM suppliers x`,
    );
    const by = Object.fromEntries(counts.map((c) => [c.slug, c]));
    res.json({
      success: true,
      data: list.map((s) => ({
        ...s,
        product_count: Number(by[s.slug]?.product_count || 0),
        ticked_count: Number(by[s.slug]?.ticked_count || 0),
        seller_count: Number(by[s.slug]?.seller_count || 0),
      })),
    });
  } catch (error) {
    next(error);
  }
});

const loadOne = async (id) => {
  const [[row]] = await pool.query("SELECT id, slug, name, logo_path AS logo, url, status, sort_order FROM suppliers WHERE id = ?", [id]);
  if (!row) throw notFound("Supplier not found.");
  return row;
};

router.post("/", uploadSupplierLogo, async (req, res, next) => {
  let logo = null;
  try {
    const p = payload(req.body, { logoRequired: true }, req.file);
    const slug = await uniqueSlug(p.name);
    logo = await saveSupplierLogo(req.file.buffer, slug);
    const [[{ next: order }]] = await pool.query("SELECT COALESCE(MAX(sort_order), 0) + 1 AS next FROM suppliers");
    const [result] = await pool.query(
      "INSERT INTO suppliers (slug, name, logo_path, url, status, sort_order) VALUES (?, ?, ?, ?, ?, ?)",
      [slug, p.name, logo, p.url, p.status, order],
    );
    res.status(201).json({ success: true, message: `${p.name} added.`, data: await loadOne(result.insertId) });
  } catch (error) {
    deleteSupplierLogo(logo);
    next(error);
  }
});

// Edit: name, website, shown or hidden, and a new logo when one is sent.
router.put("/:id", uploadSupplierLogo, async (req, res, next) => {
  let logo = null;
  try {
    const row = await loadOne(positiveInt(req.params.id));
    const p = payload(req.body, { logoRequired: false }, req.file);
    if (req.file) logo = await saveSupplierLogo(req.file.buffer, row.slug);
    await pool.query("UPDATE suppliers SET name = ?, url = ?, status = ?, logo_path = COALESCE(?, logo_path) WHERE id = ?", [p.name, p.url, p.status, logo, row.id]);
    if (logo) deleteSupplierLogo(row.logo);
    res.json({ success: true, message: `${p.name} saved.`, data: await loadOne(row.id) });
  } catch (error) {
    deleteSupplierLogo(logo);
    next(error);
  }
});

// Show or hide on the website (the list's switch).
router.patch("/:id/status", async (req, res, next) => {
  try {
    const row = await loadOne(positiveInt(req.params.id));
    const status = oneOf(req.body.status, STATUSES);
    if (!status) throw invalid({ status: "Choose whether it shows on the website." });
    await pool.query("UPDATE suppliers SET status = ? WHERE id = ?", [status, row.id]);
    res.json({ success: true, message: status === "active" ? `${row.name} now shows on the website.` : `${row.name} is hidden from the website.`, data: await loadOne(row.id) });
  } catch (error) {
    next(error);
  }
});

// Move up or down: swap places with the neighbour (the website shows them
// in this order).
router.post("/:id/move", async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const dir = oneOf(req.body.direction, ["up", "down"]);
    if (!dir) throw invalid({ direction: "Choose up or down." });
    await conn.beginTransaction();
    const [all] = await conn.query("SELECT id, sort_order FROM suppliers ORDER BY sort_order, id FOR UPDATE");
    const i = all.findIndex((s) => s.id === positiveInt(req.params.id));
    if (i < 0) throw notFound("Supplier not found.");
    const j = dir === "up" ? i - 1 : i + 1;
    if (j >= 0 && j < all.length) {
      [all[i], all[j]] = [all[j], all[i]];
      // Renumber 1..n so equal numbers can't get stuck.
      for (const [n, s] of all.entries()) await conn.query("UPDATE suppliers SET sort_order = ? WHERE id = ?", [n + 1, s.id]);
    }
    await conn.commit();
    res.json({ success: true });
  } catch (error) {
    await conn.rollback().catch(() => {});
    next(error);
  } finally {
    conn.release();
  }
});

// Remove: its listings and seller accounts are no longer linked to it.
router.delete("/:id", async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const row = await loadOne(positiveInt(req.params.id));
    await conn.beginTransaction();
    await conn.query("UPDATE livestock SET supplier_slug = NULL WHERE supplier_slug = ?", [row.slug]);
    await conn.query("UPDATE sellers SET supplier_slug = NULL WHERE supplier_slug = ?", [row.slug]);
    await conn.query("DELETE FROM suppliers WHERE id = ?", [row.id]);
    await conn.commit();
    deleteSupplierLogo(row.logo);
    res.json({ success: true, message: `${row.name} removed.` });
  } catch (error) {
    await conn.rollback().catch(() => {});
    next(error);
  } finally {
    conn.release();
  }
});

module.exports = router;
