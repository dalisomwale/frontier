// Admin > Business Analytics: how every seller's business is doing. Admins
// only - nothing here is ever shown to sellers.
//
//   GET /api/admin/analytics/businesses?range=30d        all businesses, ranked
//   GET /api/admin/analytics/businesses/:id?range=30d    one business in depth
//
// range: 7d | 30d | 90d | 12m | all. Sales count once paid and not cancelled,
// on the day they were paid. Traffic comes from listing_stats_daily.
const express = require("express");
const pool = require("../../db");
const { orderRef } = require("../../lib/orders");
const { positiveInt, text, notFound } = require("../../lib/validate");

const router = express.Router();

const SOLD = "((o.status IN ('paid', 'completed') OR o.payment_status = 'paid') AND o.status <> 'cancelled')";
const SALE_AT = "COALESCE(o.paid_at, o.created_at)";
const OWED = "(o.handed_over_at IS NOT NULL AND o.seller_paid_at IS NULL AND o.status <> 'cancelled')";
const num = (v) => Number(v) || 0;
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
// Share of visitors who bought. Views are only counted from when tracking
// began, so more orders than visitors means the visits weren't recorded.
const conversion = (orders, visitors) => (visitors && orders <= visitors ? pct(orders, visitors) : null);

// ---------------------------------------------------------------------------
// Periods
// ---------------------------------------------------------------------------
const RANGES = ["7d", "30d", "90d", "12m", "all"];

function startOfDay(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}
function addDays(d, n) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}
function ymd(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// { key, start, end, prevStart, prevEnd, bucket } - end is tomorrow 00:00.
// `since` is where "all time" starts (the business's first day).
function period(rangeKey, since) {
  const key = RANGES.includes(rangeKey) ? rangeKey : "30d";
  const end = addDays(startOfDay(new Date()), 1);
  let start;
  let bucket = "day";
  if (key === "7d") start = addDays(end, -7);
  else if (key === "30d") start = addDays(end, -30);
  else if (key === "90d") {
    start = addDays(end, -91);
    bucket = "week";
  } else if (key === "12m") {
    const now = new Date();
    start = new Date(now.getFullYear(), now.getMonth() - 11, 1);
    bucket = "month";
  } else {
    const first = since ? startOfDay(new Date(since)) : addDays(end, -365);
    start = new Date(first.getFullYear(), first.getMonth(), 1);
    bucket = "month";
  }
  // For a short "all time" a monthly chart would be one bar: use days/weeks.
  if (key === "all") {
    const days = Math.round((end - start) / 86400000);
    if (days <= 45) bucket = "day";
    else if (days <= 200) bucket = "week";
  }
  const length = end - start;
  return {
    key,
    start,
    end,
    prevStart: key === "all" ? null : new Date(start.getTime() - length),
    prevEnd: key === "all" ? null : start,
    bucket,
  };
}

// SQL that turns a date column into its bucket's first day (YYYY-MM-DD).
function bucketSql(col, bucket) {
  if (bucket === "month") return `DATE_FORMAT(${col}, '%Y-%m-01')`;
  if (bucket === "week") return `DATE_FORMAT(DATE_SUB(DATE(${col}), INTERVAL WEEKDAY(${col}) DAY), '%Y-%m-%d')`;
  return `DATE_FORMAT(${col}, '%Y-%m-%d')`;
}

// Every bucket in the period, oldest first, so empty days still show.
function bucketKeys(p) {
  const keys = [];
  let d = new Date(p.start);
  if (p.bucket === "week") d = addDays(d, -((d.getDay() + 6) % 7));
  if (p.bucket === "month") d = new Date(d.getFullYear(), d.getMonth(), 1);
  while (d < p.end) {
    keys.push(ymd(d));
    d = p.bucket === "month" ? new Date(d.getFullYear(), d.getMonth() + 1, 1) : addDays(d, p.bucket === "week" ? 7 : 1);
  }
  return keys;
}

function fillSeries(p, sets) {
  const keys = bucketKeys(p);
  const out = keys.map((k) => ({ t: k }));
  const at = new Map(keys.map((k, i) => [k, i]));
  for (const [name, rows] of Object.entries(sets)) {
    out.forEach((o) => (o[name] = 0));
    rows.forEach((r) => {
      const i = at.get(String(r.b));
      if (i !== undefined) out[i][name] = num(r.v);
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Headline numbers for one business (or the whole platform when sellerId is
// null) between two dates.
// ---------------------------------------------------------------------------
async function headline(sellerId, from, to) {
  const who = sellerId ? "AND o.seller_id = ?" : "";
  const whoL = sellerId ? "AND l.seller_id = ?" : "";
  const whoI = sellerId ? "AND i.seller_id = ?" : "";
  const id = sellerId ? [sellerId] : [];
  const fromDay = ymd(from);
  const toDay = ymd(to);

  const [[sales]] = await pool.query(
    `SELECT COALESCE(SUM(o.total), 0) AS revenue, COUNT(*) AS paid_orders, COALESCE(SUM(o.quantity), 0) AS units,
       COUNT(DISTINCT COALESCE(CAST(o.buyer_id AS CHAR), LOWER(o.email))) AS buyers
     FROM orders o WHERE ${SOLD} AND ${SALE_AT} >= ? AND ${SALE_AT} < ? ${who}`,
    [from, to, ...id],
  );
  const [[placed]] = await pool.query(
    `SELECT COUNT(*) AS orders, COALESCE(SUM(o.status = 'cancelled'), 0) AS cancelled
     FROM orders o WHERE o.created_at >= ? AND o.created_at < ? ${who}`,
    [from, to, ...id],
  );
  const [[repeat]] = await pool.query(
    `SELECT COUNT(*) AS n FROM (
       SELECT COALESCE(CAST(o.buyer_id AS CHAR), LOWER(o.email)) AS b FROM orders o
       WHERE ${SOLD} AND ${SALE_AT} >= ? AND ${SALE_AT} < ? ${who}
       GROUP BY b HAVING COUNT(*) > 1) x`,
    [from, to, ...id],
  );
  const [[traffic]] = await pool.query(
    `SELECT COALESCE(SUM(d.views), 0) AS views, COALESCE(SUM(d.visitors), 0) AS visitors, COALESCE(SUM(d.cart_adds), 0) AS cart_adds
     FROM listing_stats_daily d JOIN livestock l ON l.id = d.livestock_id
     WHERE d.day >= ? AND d.day < ? ${whoL}`,
    [fromDay, toDay, ...id],
  );
  const [[inq]] = await pool.query(
    `SELECT COUNT(*) AS n FROM inquiries i WHERE i.created_at >= ? AND i.created_at < ? ${whoI}`,
    [from, to, ...id],
  );

  const revenue = num(sales.revenue);
  const paidOrders = num(sales.paid_orders);
  const visitors = num(traffic.visitors);
  const orders = num(placed.orders);
  return {
    revenue,
    paid_orders: paidOrders,
    units: num(sales.units),
    avg_order: paidOrders ? Math.round(revenue / paidOrders) : 0,
    orders,
    cancelled: num(placed.cancelled),
    cancel_rate: pct(num(placed.cancelled), orders),
    buyers: num(sales.buyers),
    repeat_buyers: num(repeat.n),
    views: num(traffic.views),
    visitors,
    cart_adds: num(traffic.cart_adds),
    inquiries: num(inq.n),
    conversion: conversion(paidOrders, visitors),
  };
}

// ---------------------------------------------------------------------------
// All businesses, ranked.
// ---------------------------------------------------------------------------
router.get("/businesses", async (req, res, next) => {
  try {
    const p = period(String(req.query.range || ""));
    const from = p.start;
    const to = p.end;
    const prevFrom = p.prevStart || new Date(0);
    const prevTo = p.prevEnd || new Date(0);
    const q = text(req.query.q, 100);
    const where = ["1 = 1"];
    const args = [];
    if (q) {
      const like = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
      where.push("(s.name LIKE ? OR s.business_name LIKE ? OR s.province LIKE ?)");
      args.push(like, like, like);
    }

    const [rows] = await pool.query(
      `SELECT s.id, s.name, s.business_name, s.province, s.status, s.account_status, s.created_at, s.last_login_at,
         COALESCE(ls.listings, 0) AS listings, COALESCE(ls.live, 0) AS live,
         COALESCE(o.revenue, 0) AS revenue, COALESCE(o.paid_orders, 0) AS paid_orders, COALESCE(o.units, 0) AS units,
         COALESCE(o.prev_revenue, 0) AS prev_revenue, o.last_sale,
         COALESCE(op.orders, 0) AS orders, COALESCE(op.cancelled, 0) AS cancelled,
         COALESCE(t.views, 0) AS views, COALESCE(t.visitors, 0) AS visitors, COALESCE(t.cart_adds, 0) AS cart_adds,
         COALESCE(i.inquiries, 0) AS inquiries,
         COALESCE(ow.owed, 0) AS owed
       FROM sellers s
       LEFT JOIN (
         SELECT seller_id, COUNT(*) AS listings, SUM(status = 'published') AS live FROM livestock GROUP BY seller_id
       ) ls ON ls.seller_id = s.id
       LEFT JOIN (
         SELECT o.seller_id,
           SUM(CASE WHEN ${SALE_AT} >= ? AND ${SALE_AT} < ? THEN o.total END) AS revenue,
           SUM(${SALE_AT} >= ? AND ${SALE_AT} < ?) AS paid_orders,
           SUM(CASE WHEN ${SALE_AT} >= ? AND ${SALE_AT} < ? THEN o.quantity END) AS units,
           SUM(CASE WHEN ${SALE_AT} >= ? AND ${SALE_AT} < ? THEN o.total END) AS prev_revenue,
           MAX(${SALE_AT}) AS last_sale
         FROM orders o WHERE ${SOLD} GROUP BY o.seller_id
       ) o ON o.seller_id = s.id
       LEFT JOIN (
         SELECT o.seller_id, COUNT(*) AS orders, SUM(o.status = 'cancelled') AS cancelled
         FROM orders o WHERE o.created_at >= ? AND o.created_at < ? GROUP BY o.seller_id
       ) op ON op.seller_id = s.id
       LEFT JOIN (
         SELECT l.seller_id, SUM(d.views) AS views, SUM(d.visitors) AS visitors, SUM(d.cart_adds) AS cart_adds
         FROM listing_stats_daily d JOIN livestock l ON l.id = d.livestock_id
         WHERE d.day >= ? AND d.day < ? GROUP BY l.seller_id
       ) t ON t.seller_id = s.id
       LEFT JOIN (
         SELECT seller_id, COUNT(*) AS inquiries FROM inquiries WHERE created_at >= ? AND created_at < ? GROUP BY seller_id
       ) i ON i.seller_id = s.id
       LEFT JOIN (
         SELECT o.seller_id, SUM(o.total) AS owed FROM orders o WHERE ${OWED} GROUP BY o.seller_id
       ) ow ON ow.seller_id = s.id
       WHERE ${where.join(" AND ")}
       ORDER BY revenue DESC, paid_orders DESC, views DESC, s.name`,
      [from, to, from, to, from, to, prevFrom, prevTo, from, to, ymd(from), ymd(to), from, to, ...args],
    );

    const data = rows.map((r) => {
      const revenue = num(r.revenue);
      const prev = num(r.prev_revenue);
      return {
        id: r.id,
        name: r.name,
        business_name: r.business_name,
        province: r.province,
        status: r.status,
        account_status: r.account_status,
        created_at: r.created_at,
        last_login_at: r.last_login_at,
        last_sale: r.last_sale,
        listings: num(r.listings),
        live: num(r.live),
        revenue,
        growth: p.prevStart && prev ? Math.round(((revenue - prev) / prev) * 1000) / 10 : null,
        paid_orders: num(r.paid_orders),
        units: num(r.units),
        orders: num(r.orders),
        cancelled: num(r.cancelled),
        views: num(r.views),
        visitors: num(r.visitors),
        cart_adds: num(r.cart_adds),
        inquiries: num(r.inquiries),
        conversion: conversion(num(r.paid_orders), num(r.visitors)),
        owed: num(r.owed),
      };
    });

    const platform = await headline(null, from, to);
    const selling = data.filter((d) => d.paid_orders > 0).length;
    res.json({
      success: true,
      data,
      totals: {
        range: p.key,
        businesses: data.length,
        selling,
        revenue: data.reduce((s, d) => s + d.revenue, 0),
        platform_revenue: platform.revenue,
        views: data.reduce((s, d) => s + d.views, 0),
        owed: data.reduce((s, d) => s + d.owed, 0),
      },
    });
  } catch (error) {
    next(error);
  }
});

// ---------------------------------------------------------------------------
// One business in depth.
// ---------------------------------------------------------------------------
// The full report for one business. Used by admins (any business) and by
// sellers (their own, without the admin-only parts: see routes/seller.js).
async function businessReport(id, rangeKey) {
  {
    const [[seller]] = await pool.query(
      `SELECT id, name, business_name, phone, email, province, address, status, account_status,
         pickup_lat IS NOT NULL AS has_pickup, approved_at, last_login_at, created_at
       FROM sellers WHERE id = ?`,
      [id],
    );
    if (!seller) return null;

    const p = period(String(rangeKey || ""), seller.created_at);
    const { start: from, end: to } = p;
    const q = async (sql, args) => (await pool.query(sql, args))[0];

    const current = await headline(id, from, to);
    const previous = p.prevStart ? await headline(id, p.prevStart, p.prevEnd) : null;

    // Over time.
    const bS = bucketSql(SALE_AT, p.bucket);
    const bO = bucketSql("o.created_at", p.bucket);
    const bD = bucketSql("d.day", p.bucket);
    const bI = bucketSql("i.created_at", p.bucket);
    const [revenueRows, paidRows, placedRows, viewRows, visitorRows, inquiryRows] = await Promise.all([
      q(`SELECT ${bS} AS b, SUM(o.total) AS v FROM orders o WHERE o.seller_id = ? AND ${SOLD} AND ${SALE_AT} >= ? AND ${SALE_AT} < ? GROUP BY b`, [id, from, to]),
      q(`SELECT ${bS} AS b, COUNT(*) AS v FROM orders o WHERE o.seller_id = ? AND ${SOLD} AND ${SALE_AT} >= ? AND ${SALE_AT} < ? GROUP BY b`, [id, from, to]),
      q(`SELECT ${bO} AS b, COUNT(*) AS v FROM orders o WHERE o.seller_id = ? AND o.created_at >= ? AND o.created_at < ? GROUP BY b`, [id, from, to]),
      q(`SELECT ${bD} AS b, SUM(d.views) AS v FROM listing_stats_daily d JOIN livestock l ON l.id = d.livestock_id WHERE l.seller_id = ? AND d.day >= ? AND d.day < ? GROUP BY b`, [id, ymd(from), ymd(to)]),
      q(`SELECT ${bD} AS b, SUM(d.visitors) AS v FROM listing_stats_daily d JOIN livestock l ON l.id = d.livestock_id WHERE l.seller_id = ? AND d.day >= ? AND d.day < ? GROUP BY b`, [id, ymd(from), ymd(to)]),
      q(`SELECT ${bI} AS b, COUNT(*) AS v FROM inquiries i WHERE i.seller_id = ? AND i.created_at >= ? AND i.created_at < ? GROUP BY b`, [id, from, to]),
    ]);
    const series = fillSeries(p, {
      revenue: revenueRows,
      paid_orders: paidRows,
      orders: placedRows,
      views: viewRows,
      visitors: visitorRows,
      inquiries: inquiryRows,
    });

    // What sells: by animal / supply type.
    const byType = await q(
      `SELECT COALESCE(a.name, 'Removed listings') AS label, COALESCE(a.kind, '') AS kind,
         SUM(o.total) AS revenue, SUM(o.quantity) AS units, COUNT(*) AS orders
       FROM orders o
       LEFT JOIN livestock l ON l.id = o.livestock_id
       LEFT JOIN categories c ON c.id = l.category_id
       LEFT JOIN animals a ON a.id = c.animal_id
       WHERE o.seller_id = ? AND ${SOLD} AND ${SALE_AT} >= ? AND ${SALE_AT} < ?
       GROUP BY label, kind ORDER BY revenue DESC`,
      [id, from, to],
    );

    // How buyers pay and get their goods.
    const payments = await q(
      `SELECT CASE WHEN o.payment_method = 'mobile_money' THEN COALESCE(o.mobile_operator, 'mobile') ELSE o.payment_method END AS label,
         COUNT(*) AS orders, SUM(o.total) AS revenue
       FROM orders o WHERE o.seller_id = ? AND ${SOLD} AND ${SALE_AT} >= ? AND ${SALE_AT} < ?
       GROUP BY label ORDER BY orders DESC`,
      [id, from, to],
    );
    const delivery = await q(
      `SELECT o.delivery AS label, COUNT(*) AS orders FROM orders o
       WHERE o.seller_id = ? AND ${SOLD} AND ${SALE_AT} >= ? AND ${SALE_AT} < ? GROUP BY o.delivery`,
      [id, from, to],
    );

    // Service: how fast the seller hands over and answers.
    const [[service]] = await pool.query(
      `SELECT
         AVG(CASE WHEN o.handed_over_at IS NOT NULL AND o.paid_at IS NOT NULL THEN TIMESTAMPDIFF(MINUTE, o.paid_at, o.handed_over_at) END) AS handover_min,
         SUM(o.handed_over_at IS NOT NULL) AS handed_over,
         SUM(o.received_at IS NOT NULL) AS received,
         COUNT(*) AS paid
       FROM orders o WHERE o.seller_id = ? AND ${SOLD} AND ${SALE_AT} >= ? AND ${SALE_AT} < ?`,
      [id, from, to],
    );
    const [[waiting]] = await pool.query(
      `SELECT COUNT(*) AS n, MIN(${SALE_AT}) AS oldest FROM orders o
       WHERE o.seller_id = ? AND ${SOLD} AND o.handed_over_at IS NULL`,
      [id],
    );
    const [[replies]] = await pool.query(
      `SELECT COUNT(*) AS forwarded, SUM(i.seller_replied_at IS NOT NULL) AS replied, SUM(i.seller_seen_at IS NOT NULL) AS seen,
         AVG(CASE WHEN i.seller_replied_at IS NOT NULL THEN TIMESTAMPDIFF(MINUTE, i.forwarded_at, i.seller_replied_at) END) AS reply_min
       FROM inquiries i WHERE i.seller_id = ? AND i.forwarded_at IS NOT NULL AND i.forwarded_at >= ? AND i.forwarded_at < ?`,
      [id, from, to],
    );

    // Money owed and paid to the seller.
    const [[payout]] = await pool.query(
      `SELECT
         COALESCE(SUM(CASE WHEN ${OWED} THEN o.total END), 0) AS owed,
         COALESCE(SUM(${OWED}), 0) AS owed_orders,
         COALESCE(SUM(CASE WHEN o.seller_paid_at >= ? AND o.seller_paid_at < ? THEN o.total END), 0) AS paid_period,
         COALESCE(SUM(CASE WHEN o.seller_paid_at IS NOT NULL THEN o.total END), 0) AS paid_lifetime,
         MAX(o.seller_paid_at) AS last_paid,
         COALESCE(SUM(CASE WHEN ${SOLD} AND o.handed_over_at IS NULL THEN o.total END), 0) AS pending
       FROM orders o WHERE o.seller_id = ?`,
      [from, to, id],
    );

    // Since the business joined.
    const [[life]] = await pool.query(
      `SELECT COALESCE(SUM(o.total), 0) AS revenue, COUNT(*) AS paid_orders, COALESCE(SUM(o.quantity), 0) AS units,
         MIN(${SALE_AT}) AS first_sale, MAX(${SALE_AT}) AS last_sale,
         COUNT(DISTINCT COALESCE(CAST(o.buyer_id AS CHAR), LOWER(o.email))) AS buyers
       FROM orders o WHERE o.seller_id = ? AND ${SOLD}`,
      [id],
    );
    const [[stock]] = await pool.query(
      `SELECT COUNT(*) AS listings, COALESCE(SUM(status = 'published'), 0) AS live,
         COALESCE(SUM(review_status = 'pending'), 0) AS in_review, COALESCE(SUM(review_status = 'rejected'), 0) AS sent_back,
         COALESCE(SUM(status = 'published' AND quantity = 0), 0) AS sold_out,
         COALESCE(SUM(verification = 'verified'), 0) AS verified
       FROM livestock WHERE seller_id = ?`,
      [id],
    );

    // Every listing, with its numbers for the period.
    const listings = await q(
      `SELECT l.id, l.title, l.status, l.review_status, l.verification, l.quantity, l.price, l.price_unit, l.went_live_at, l.created_at,
         a.name AS type_name, a.kind,
         (SELECT li.thumb_path FROM livestock_images li WHERE li.livestock_id = l.id ORDER BY li.sort_order, li.id LIMIT 1) AS thumb_path,
         COALESCE(t.views, 0) AS views, COALESCE(t.visitors, 0) AS visitors, COALESCE(t.cart_adds, 0) AS cart_adds,
         COALESCE(i.n, 0) AS inquiries, COALESCE(op.n, 0) AS orders,
         COALESCE(s.paid_orders, 0) AS paid_orders, COALESCE(s.units, 0) AS units, COALESCE(s.revenue, 0) AS revenue
       FROM livestock l
       JOIN categories c ON c.id = l.category_id
       JOIN animals a ON a.id = c.animal_id
       LEFT JOIN (SELECT livestock_id, SUM(views) AS views, SUM(visitors) AS visitors, SUM(cart_adds) AS cart_adds
                  FROM listing_stats_daily WHERE day >= ? AND day < ? GROUP BY livestock_id) t ON t.livestock_id = l.id
       LEFT JOIN (SELECT livestock_id, COUNT(*) AS n FROM inquiries WHERE created_at >= ? AND created_at < ? GROUP BY livestock_id) i ON i.livestock_id = l.id
       LEFT JOIN (SELECT livestock_id, COUNT(*) AS n FROM orders WHERE created_at >= ? AND created_at < ? GROUP BY livestock_id) op ON op.livestock_id = l.id
       LEFT JOIN (SELECT o.livestock_id, COUNT(*) AS paid_orders, SUM(o.quantity) AS units, SUM(o.total) AS revenue
                  FROM orders o WHERE ${SOLD} AND ${SALE_AT} >= ? AND ${SALE_AT} < ? GROUP BY o.livestock_id) s ON s.livestock_id = l.id
       WHERE l.seller_id = ?
       ORDER BY revenue DESC, views DESC, l.created_at DESC`,
      [ymd(from), ymd(to), from, to, from, to, from, to, id],
    );

    // Best customers in the period (admins only).
    const buyers = await q(
      `SELECT MAX(o.full_name) AS name, MAX(o.buyer_id) AS buyer_id, COUNT(*) AS orders, SUM(o.quantity) AS units, SUM(o.total) AS revenue,
         MAX(${SALE_AT}) AS last_order
       FROM orders o WHERE o.seller_id = ? AND ${SOLD} AND ${SALE_AT} >= ? AND ${SALE_AT} < ?
       GROUP BY COALESCE(CAST(o.buyer_id AS CHAR), LOWER(o.email))
       ORDER BY revenue DESC LIMIT 8`,
      [id, from, to],
    );

    const recent = await q(
      `SELECT o.id, o.livestock_title, o.quantity, o.total, o.status, o.payment_status, o.created_at, o.handed_over_at, o.seller_paid_at
       FROM orders o WHERE o.seller_id = ? ORDER BY o.created_at DESC, o.id DESC LIMIT 8`,
      [id],
    );

    // Where the business ranks among all sellers by sales in the period.
    const [[rank]] = await pool.query(
      `SELECT COUNT(*) + 1 AS position, (SELECT COUNT(*) FROM sellers) AS total FROM (
         SELECT o.seller_id, SUM(o.total) AS revenue FROM orders o
         WHERE ${SOLD} AND ${SALE_AT} >= ? AND ${SALE_AT} < ? AND o.seller_id IS NOT NULL AND o.seller_id <> ?
         GROUP BY o.seller_id) x WHERE x.revenue > ?`,
      [from, to, id, current.revenue],
    );
    const [[share]] = await pool.query(
      `SELECT COALESCE(SUM(o.total), 0) AS revenue FROM orders o WHERE ${SOLD} AND ${SALE_AT} >= ? AND ${SALE_AT} < ?`,
      [from, to],
    );

    const mins = (v) => (v === null || v === undefined ? null : Math.round(Number(v)));
    return {
        seller: { ...seller, has_pickup: Boolean(seller.has_pickup) },
        range: p.key,
        bucket: p.bucket,
        from: ymd(from),
        to: ymd(addDays(to, -1)),
        current,
        previous,
        series,
        funnel: {
          visitors: current.visitors,
          cart_adds: current.cart_adds,
          orders: current.orders,
          paid: current.paid_orders,
          handed_over: num(service.handed_over),
        },
        by_type: byType.map((r) => ({ label: r.label, kind: r.kind, revenue: num(r.revenue), units: num(r.units), orders: num(r.orders) })),
        payments: payments.map((r) => ({ label: r.label, orders: num(r.orders), revenue: num(r.revenue) })),
        delivery: delivery.map((r) => ({ label: r.label, orders: num(r.orders) })),
        service: {
          paid: num(service.paid),
          handed_over: num(service.handed_over),
          received: num(service.received),
          handover_minutes: mins(service.handover_min),
          waiting: num(waiting.n),
          waiting_since: waiting.oldest,
          forwarded: num(replies.forwarded),
          replied: num(replies.replied),
          seen: num(replies.seen),
          reply_rate: pct(num(replies.replied), num(replies.forwarded)),
          reply_minutes: mins(replies.reply_min),
        },
        payouts: {
          owed: num(payout.owed),
          owed_orders: num(payout.owed_orders),
          paid_period: num(payout.paid_period),
          paid_lifetime: num(payout.paid_lifetime),
          last_paid: payout.last_paid,
          pending_handover: num(payout.pending),
        },
        lifetime: {
          revenue: num(life.revenue),
          paid_orders: num(life.paid_orders),
          units: num(life.units),
          buyers: num(life.buyers),
          first_sale: life.first_sale,
          last_sale: life.last_sale,
        },
        stock: Object.fromEntries(Object.entries(stock).map(([k, v]) => [k, num(v)])),
        rank: current.revenue > 0 ? { position: num(rank.position), total: num(rank.total) } : null,
        share: pct(current.revenue, num(share.revenue)),
        listings: listings.map((l) => ({
          id: l.id,
          title: l.title,
          status: l.status,
          review_status: l.review_status,
          verification: l.verification,
          quantity: num(l.quantity),
          price: l.price === null ? null : num(l.price),
          price_unit: l.price_unit,
          type_name: l.type_name,
          kind: l.kind,
          thumb_path: l.thumb_path,
          went_live_at: l.went_live_at,
          views: num(l.views),
          visitors: num(l.visitors),
          cart_adds: num(l.cart_adds),
          inquiries: num(l.inquiries),
          orders: num(l.orders),
          paid_orders: num(l.paid_orders),
          units: num(l.units),
          revenue: num(l.revenue),
          conversion: conversion(num(l.paid_orders), num(l.visitors)),
        })),
        buyers: buyers.map((b) => ({ name: b.name, buyer_id: b.buyer_id, orders: num(b.orders), units: num(b.units), revenue: num(b.revenue), last_order: b.last_order })),
        recent_orders: recent.map((o) => ({ ...o, ref: orderRef(o.id), total: num(o.total) })),
    };
  }
}

router.get("/businesses/:id", async (req, res, next) => {
  try {
    const data = await businessReport(positiveInt(req.params.id), req.query.range);
    if (!data) throw notFound("Business not found.");
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
module.exports.period = period;
module.exports.bucketSql = bucketSql;
module.exports.fillSeries = fillSeries;
module.exports.headline = headline;
module.exports.businessReport = businessReport;
module.exports.SOLD = SOLD;
module.exports.SALE_AT = SALE_AT;
