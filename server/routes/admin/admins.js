// Admin > Admin Users: the people who can sign in to the admin.
// Any admin can add, edit and remove admins, and set another admin's password.
// Nobody can remove themselves, and the last admin can't be removed.
const express = require("express");
const bcrypt = require("bcrypt");
const pool = require("../../db");
const { positiveInt, text, isEmail, notFound, HttpError } = require("../../lib/validate");

const router = express.Router();
const MIN_PASSWORD = 10;

function invalid(errors) {
  const error = new HttpError(422, "Please correct the highlighted fields.");
  error.errors = errors;
  return error;
}

async function emailTaken(email, exceptId = 0) {
  const [[row]] = await pool.query("SELECT id FROM admins WHERE email = ? AND id <> ?", [email, exceptId]);
  return Boolean(row);
}

function readDetails(body) {
  const name = text(body.name, 120);
  const email = String(text(body.email, 255) || "").toLowerCase();
  const errors = {};
  if (!name || name.length < 2) errors.name = "Enter their name.";
  if (!email || !isEmail(email)) errors.email = "Enter a valid email address.";
  return { name, email, errors };
}

function readPassword(body, errors) {
  const password = typeof body.password === "string" ? body.password : "";
  if (password.length < MIN_PASSWORD) errors.password = `At least ${MIN_PASSWORD} characters.`;
  else if (password.length > 200) errors.password = "200 characters at most.";
  else if (body.confirm_password !== undefined && body.confirm_password !== password) errors.confirm_password = "The passwords don't match.";
  return password;
}

router.get("/", async (req, res, next) => {
  try {
    const [rows] = await pool.query("SELECT id, name, email, last_login_at, created_at FROM admins ORDER BY name, id");
    res.json({ success: true, data: rows.map((r) => ({ ...r, is_me: r.id === req.admin.id })) });
  } catch (error) {
    next(error);
  }
});

router.post("/", async (req, res, next) => {
  try {
    const { name, email, errors } = readDetails(req.body || {});
    const password = readPassword(req.body || {}, errors);
    if (!errors.email && (await emailTaken(email))) errors.email = "There's already an admin with this email.";
    if (Object.keys(errors).length) throw invalid(errors);
    const [r] = await pool.query("INSERT INTO admins (name, email, password_hash) VALUES (?, ?, ?)", [name, email, await bcrypt.hash(password, 12)]);
    res.status(201).json({ success: true, message: `${name} can now sign in.`, data: { id: r.insertId } });
  } catch (error) {
    next(error);
  }
});

router.put("/:id", async (req, res, next) => {
  try {
    const id = positiveInt(req.params.id);
    const [[admin]] = await pool.query("SELECT id FROM admins WHERE id = ?", [id]);
    if (!admin) throw notFound("Admin not found.");
    const { name, email, errors } = readDetails(req.body || {});
    if (!errors.email && (await emailTaken(email, id))) errors.email = "There's already an admin with this email.";
    if (Object.keys(errors).length) throw invalid(errors);
    await pool.query("UPDATE admins SET name = ?, email = ? WHERE id = ?", [name, email, id]);
    res.json({ success: true, message: "Saved." });
  } catch (error) {
    next(error);
  }
});

// Set another admin's password (your own is changed with your current one).
router.patch("/:id/password", async (req, res, next) => {
  try {
    const id = positiveInt(req.params.id);
    const [[admin]] = await pool.query("SELECT id, name FROM admins WHERE id = ?", [id]);
    if (!admin) throw notFound("Admin not found.");
    if (admin.id === req.admin.id) throw new HttpError(400, "Change your own password with your current one.");
    const errors = {};
    const password = readPassword(req.body || {}, errors);
    if (Object.keys(errors).length) throw invalid(errors);
    await pool.query("UPDATE admins SET password_hash = ? WHERE id = ?", [await bcrypt.hash(password, 12), id]);
    // Sign them out everywhere: they sign in again with the new password.
    await pool.query("DELETE FROM admin_sessions WHERE data LIKE ?", [`%"adminId":${id}}%`]).catch(() => {});
    await pool.query("DELETE FROM admin_sessions WHERE data LIKE ?", [`%"adminId":${id},%`]).catch(() => {});
    res.json({ success: true, message: `Password changed for ${admin.name}.` });
  } catch (error) {
    next(error);
  }
});

router.delete("/:id", async (req, res, next) => {
  try {
    const id = positiveInt(req.params.id);
    if (id === req.admin.id) throw new HttpError(400, "You can't remove yourself.");
    const [[admin]] = await pool.query("SELECT id, name FROM admins WHERE id = ?", [id]);
    if (!admin) throw notFound("Admin not found.");
    const [[count]] = await pool.query("SELECT COUNT(*) AS n FROM admins");
    if (Number(count.n) <= 1) throw new HttpError(400, "The last admin can't be removed.");
    // Listings they created keep existing (created_by is set to NULL).
    await pool.query("DELETE FROM admins WHERE id = ?", [id]);
    res.json({ success: true, message: `${admin.name} has been removed.` });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
