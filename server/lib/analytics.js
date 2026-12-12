// Listing traffic for Admin > Business Analytics: page views, different
// visitors per day and cart adds, kept per listing per day in
// listing_stats_daily. Only admins ever read it.
//
// Nothing personal is stored. A visitor is recognised for the day by a hash
// of their IP address and browser, kept in memory only, so refreshing a page
// adds a view but not another visitor. Bots and link previews are skipped.
const crypto = require("crypto");
const pool = require("../db");

const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|discord|curl|wget|python|axios|node-fetch|headless|lighthouse|monitor|pingdom|uptime/i;
const REFRESH_MS = 10 * 60 * 1000; // the same person reloading within 10 minutes is one view

let today = "";
const seen = new Map(); // key -> last time, cleared each day

function dayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function visitorKey(req, id, kind) {
  const who = `${req.ip || ""}|${req.get("user-agent") || ""}`;
  return crypto.createHash("sha256").update(`${kind}|${id}|${who}`).digest("base64").slice(0, 22);
}

function isBot(req) {
  const ua = req.get("user-agent") || "";
  return !ua || BOT.test(ua) || req.get("purpose") === "prefetch" || req.get("sec-purpose")?.includes("prefetch");
}

// Returns { count, newVisitor } or null when it shouldn't be counted.
function check(req, id, kind, windowMs) {
  if (isBot(req)) return null;
  const now = Date.now();
  if (dayKey() !== today || seen.size > 200000) {
    today = dayKey();
    seen.clear();
  }
  const key = visitorKey(req, id, kind);
  const last = seen.get(key);
  seen.set(key, now);
  if (last === undefined) return { newVisitor: true };
  if (windowMs && now - last < windowMs) return null;
  return windowMs ? { newVisitor: false } : null;
}

async function bump(id, views, visitors, cartAdds) {
  await pool.query(
    `INSERT INTO listing_stats_daily (livestock_id, day, views, visitors, cart_adds)
     VALUES (?, CURDATE(), ?, ?, ?)
     ON DUPLICATE KEY UPDATE views = views + VALUES(views), visitors = visitors + VALUES(visitors),
       cart_adds = cart_adds + VALUES(cart_adds)`,
    [id, views, visitors, cartAdds],
  );
}

// A listing page was opened. Never throws; never slows the page.
function recordView(req, id) {
  const hit = check(req, id, "view", REFRESH_MS);
  if (!hit) return;
  bump(id, 1, hit.newVisitor ? 1 : 0, 0).catch(() => {});
}

// A listing was put in a cart for the first time (once per person per day).
async function recordCartAdd(req, id) {
  const hit = check(req, id, "cart", 0);
  if (!hit) return false;
  await bump(id, 0, 0, 1);
  return true;
}

module.exports = { recordView, recordCartAdd };
