// Password reset by a 6-digit code, for the mobile app. The reset email
// carries the code next to the usual link. A code is kept like a link token:
// as a hash, in the same table, so the account's reset rows work the same
// (one use, expiry, all cleared when the password changes). Its hash covers
// the account type and email too, so a code only works with its own email.
//
// Guessing: an email gets MAX_TRIES wrong codes per CODE_HOURS, then codes
// stop working for it until that window has passed (links still work).
const crypto = require("crypto");

const CODE_HOURS = 1;
const MAX_TRIES = 5;
const fails = new Map(); // "scope:email" -> { n, until }

const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");
const key = (scope, email) => `${scope}:${String(email || "").trim().toLowerCase()}`;

function newCode() {
  return String(crypto.randomInt(0, 1000000)).padStart(6, "0");
}

function codeHash(scope, email, code) {
  return sha(`code:${key(scope, email)}:${code}`);
}

// What to look the reset row up by: a link token, or an email and code.
//   -> { hash, viaCode, email } or { error }
function resetLookup(scope, body = {}) {
  const token = typeof body.token === "string" ? body.token : "";
  if (/^[a-f0-9]{64}$/.test(token)) return { hash: sha(token), viaCode: false };
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const code = typeof body.code === "string" ? body.code.replace(/\s+/g, "") : "";
  if (!email || !/^\d{6}$/.test(code)) return { error: token ? "This reset link is invalid or has expired." : "Enter the 6-digit code from the email." };
  const f = fails.get(key(scope, email));
  if (f && f.until > Date.now() && f.n >= MAX_TRIES) return { error: "Too many wrong codes. Ask for a new one in an hour, or use the link in the email." };
  return { hash: codeHash(scope, email, code), viaCode: true, email };
}

// After a code lookup: count a miss, or clear the count on success.
function codeResult(scope, email, found) {
  const k = key(scope, email);
  if (found) return fails.delete(k);
  const now = Date.now();
  const f = fails.get(k);
  if (!f || f.until <= now) fails.set(k, { n: 1, until: now + CODE_HOURS * 3600 * 1000 });
  else f.n += 1;
  // Old entries go when the map grows.
  if (fails.size > 5000) for (const [kk, v] of fails) if (v.until <= now) fails.delete(kk);
}

const codeLine = (code) => `In the Frontier app, enter this code instead: ${code}. It works for ${CODE_HOURS} hour.`;

module.exports = { CODE_HOURS, newCode, codeHash, resetLookup, codeResult, codeLine };
