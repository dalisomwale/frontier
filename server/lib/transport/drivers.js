// A transport company's drivers (D: drivers).
//
// The company registers its drivers (name and phone number), gives each a
// vehicle, how far they drive (coverage) and a sign-in code. A driver signs
// in with their phone number and that code and first chooses their own
// password. With their own Online switch on, they get the company's delivery
// requests that their vehicle can take within their coverage, accept or
// decline them (a decline hides it from them only), and do the delivery.
// They see only their own deliveries and alerts. The company oversees and
// manages: drivers, vehicles, coverage, and who does which delivery.
const crypto = require("crypto");
const bcrypt = require("bcrypt");
const pool = require("../../db");
const { text, isPhone } = require("../validate");
const core = require("./core");

// The same number written 0977 123 456, +260 977 123 456 or 260977123456.
const phoneKey = (phone) => String(phone || "").replace(/\D/g, "").slice(-9);

// Sign-in codes: 8 letters and digits that can't be mixed up (no 0/O, 1/I/L),
// shown as ABCD-EFGH. Stored like a password; the driver can change it.
const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
function makeCode() {
  const bytes = crypto.randomBytes(8);
  const raw = [...bytes].map((b) => CODE_CHARS[b % CODE_CHARS.length]).join("");
  return `${raw.slice(0, 4)}-${raw.slice(4)}`;
}
const codeForm = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

async function setCode(driverId, conn = pool) {
  const code = makeCode();
  await conn.query("UPDATE transport_drivers SET password_hash = ?, must_change_password = 1, code_made_at = NOW() WHERE id = ?", [await bcrypt.hash(codeForm(code), 12), driverId]);
  return code;
}

// A code is typed with or without the dash, in any case; a password the
// driver chose is compared as typed.
async function passwordMatches(input, hash) {
  if (!hash || !input) return false;
  if (await bcrypt.compare(input, hash)) return true;
  const c = codeForm(input);
  return c.length === 8 && c !== input ? bcrypt.compare(c, hash) : false;
}

// Checks one driver's details. taken: phone keys already used in this form.
async function driverPayload(body, { exceptId = 0, taken = new Set(), conn = pool } = {}) {
  const name = text(body.name, 120);
  const phone = text(body.phone, 30);
  const licence = text(body.licence_number, 80);
  const errors = {};
  if (!name || name.length < 2) errors.name = "Please enter the driver's full name.";
  if (!phone || !isPhone(phone)) errors.phone = "Please enter the driver's phone number, e.g. 0977 123 456.";
  else {
    const key = phoneKey(phone);
    if (taken.has(key)) errors.phone = "This phone number is listed twice.";
    else {
      const [[other]] = await conn.query("SELECT id FROM transport_drivers WHERE phone_key = ? AND id <> ?", [key, exceptId]);
      if (other) errors.phone = "This phone number is already registered as a driver.";
    }
  }
  if (licence === undefined) errors.licence_number = "Must be 80 characters or fewer.";
  // How far they drive from the company's base; empty: the company's coverage.
  let coverage = null;
  const rawKm = body.coverage_km;
  if (rawKm !== undefined && rawKm !== null && String(rawKm).trim() !== "") {
    const km = Number(String(rawKm).trim());
    if (!Number.isFinite(km) || km < 5 || km > 1000) errors.coverage_km = "Enter a distance between 5 and 1000 km.";
    else coverage = Math.round(km);
  }
  return { errors, data: { name, phone, phone_key: phoneKey(phone), licence_number: licence || null, coverage_km: coverage } };
}

// The company's drivers, each with their vehicle, their papers and the
// delivery they're on (if any).
const DOC_LABELS = { nrc: "NRC", drivers_licence: "Driver's licence", passport: "Passport" };
async function listOf(providerId, id = null) {
  const [rows] = await pool.query(
    `SELECT d.*, v.registration AS v_registration, v.vehicle_type AS v_type, v.size_class AS v_size, v.status AS v_status,
       (SELECT b.id FROM transport_bookings b WHERE b.driver_id = d.id AND b.status IN (?) ORDER BY b.id DESC LIMIT 1) AS busy_booking,
       (SELECT COUNT(*) FROM transport_bookings b WHERE b.driver_id = d.id AND b.status = 'completed') AS completed
     FROM transport_drivers d LEFT JOIN transport_vehicles v ON v.id = d.vehicle_id
     WHERE d.provider_id = ? ${id ? "AND d.id = ?" : ""} ORDER BY d.is_active DESC, d.name`,
    [core.VEHICLE_BUSY, providerId, ...(id ? [id] : [])],
  );
  const [docs] = rows.length
    ? await pool.query("SELECT id, driver_id, doc_type, original_name, created_at FROM transport_provider_documents WHERE driver_id IN (?) ORDER BY id", [rows.map((d) => d.id)])
    : [[]];
  return rows.map((d) => ({
    ...view(d),
    documents: docs.filter((x) => x.driver_id === d.id).map((x) => ({ id: x.id, doc_type: x.doc_type, type_label: DOC_LABELS[x.doc_type] || x.doc_type, original_name: x.original_name, created_at: x.created_at })),
  }));
}

function view(d) {
  return {
    id: d.id,
    name: d.name,
    phone: d.phone,
    licence_number: d.licence_number,
    vehicle: d.vehicle_id ? { id: d.vehicle_id, registration: d.v_registration, vehicle_type: d.v_type, size_class: d.v_size, size_label: core.sizeLabel(d.v_size), art: (core.ALL_TYPES.get(d.v_size) || {}).art || d.v_size || null, active: d.v_status === "active" } : null,
    is_active: Boolean(d.is_active),
    is_available: Boolean(d.is_available),
    coverage_km: d.coverage_km === null || d.coverage_km === undefined ? null : Number(d.coverage_km),
    must_change_password: Boolean(d.must_change_password),
    has_code: Boolean(d.password_hash),
    code_made_at: d.code_made_at,
    last_login_at: d.last_login_at,
    busy_booking: d.busy_booking ? { id: d.busy_booking, reference: core.bookingRef(d.busy_booking) } : null,
    completed: d.completed === undefined ? undefined : Number(d.completed),
    created_at: d.created_at,
  };
}

async function load(id, conn = pool) {
  const [[d]] = await conn.query("SELECT * FROM transport_drivers WHERE id = ?", [id || 0]);
  return d || null;
}

module.exports = { DOC_LABELS, phoneKey, makeCode, codeForm, setCode, passwordMatches, driverPayload, listOf, load, view };
