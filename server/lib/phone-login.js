// Signing in with a phone number (the app): buyers, sellers and transport
// providers. Numbers are compared by their last 9 digits, so 0961 234 567,
// +260 961 234 567 and 260961234567 are the same number.
const bcrypt = require("bcrypt");

const DUMMY_HASH = bcrypt.hashSync("frontier-phone-timing-guard", 12);
const phoneKey = (phone) => String(phone || "").replace(/\D/g, "").slice(-9);
// SQL for "this row's phone is that number" (pass phoneKey(...) as the value).
const phoneWhere = (column = "phone") => `RIGHT(REGEXP_REPLACE(${column}, '[^0-9]', ''), 9) = ?`;

// The first of the accounts with that number whose password matches (two
// accounts can share a number); null when none does. Takes about as long
// either way, so it can't be used to find out which numbers have accounts.
async function firstMatch(rows, password) {
  for (const row of rows) {
    if (row.password_hash && (await bcrypt.compare(password, row.password_hash))) return row;
  }
  if (!rows.length) await bcrypt.compare(password, DUMMY_HASH);
  return null;
}

// Accounts in a table with that phone number (for sign-in, and to stop a
// second account being registered with it).
async function byPhone(pool, table, phone, columns = "id, status, password_hash", extra = "") {
  const key = phoneKey(phone);
  if (key.length !== 9) return [];
  const [rows] = await pool.query(`SELECT ${columns} FROM ${table} WHERE ${phoneWhere()} ${extra} ORDER BY id`, [key]);
  return rows;
}

// Another account (not exceptId) already signs in with that number.
async function taken(pool, table, phone, exceptId = 0, extra = "") {
  const key = phoneKey(phone);
  if (key.length !== 9) return false;
  const [rows] = await pool.query(`SELECT id FROM ${table} WHERE ${phoneWhere()} AND id <> ? ${extra} LIMIT 1`, [key, exceptId]);
  return rows.length > 0;
}

module.exports = { phoneKey, phoneWhere, firstMatch, byPhone, taken };
