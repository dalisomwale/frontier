const express = require("express");
const pool = require("../../db");

const router = express.Router();

router.get("/", async (req, res, next) => {
  try {
    const [[counts]] = await pool.query(`
      SELECT
        (SELECT COUNT(*) FROM livestock) AS total_livestock,
        (SELECT COUNT(*) FROM livestock WHERE status = 'published') AS published_livestock,
        (SELECT COUNT(*) FROM livestock WHERE status = 'unpublished') AS unpublished_livestock,
        (SELECT COUNT(*) FROM animals) AS animals,
        (SELECT COUNT(*) FROM categories) AS purposes,
        (SELECT COUNT(*) FROM breeds) AS breeds,
        (SELECT COUNT(*) FROM inquiries WHERE is_archived = 0) AS total_inquiries,
        (SELECT COUNT(*) FROM inquiries WHERE is_archived = 0 AND status = 'new') AS new_inquiries,
        (SELECT COUNT(*) FROM inquiries WHERE is_archived = 0 AND email_status = 'failed') AS failed_emails,
        (SELECT COUNT(*) FROM livestock WHERE review_status = 'pending') AS pending_listings,
        (SELECT COUNT(*) FROM sellers WHERE account_status = 'pending') AS pending_sellers,
        (SELECT COUNT(*) FROM orders WHERE status = 'new') AS new_orders
    `);

    const [recentLivestock] = await pool.query(`
      SELECT l.id, l.title, l.status, l.location, l.created_at,
        a.name AS animal_name, c.name AS category_name, b.name AS breed_name,
        (SELECT li.thumb_path FROM livestock_images li WHERE li.livestock_id = l.id
           ORDER BY li.sort_order, li.id LIMIT 1) AS thumb_path
      FROM livestock l
      JOIN categories c ON c.id = l.category_id
      JOIN animals a ON a.id = c.animal_id
      LEFT JOIN breeds b ON b.id = l.breed_id
      ORDER BY l.created_at DESC, l.id DESC LIMIT 5`);

    const [recentInquiries] = await pool.query(`
      SELECT id, full_name, livestock_title, status, email_status, created_at
      FROM inquiries WHERE is_archived = 0
      ORDER BY created_at DESC, id DESC LIMIT 5`);

    const stats = Object.fromEntries(
      Object.entries(counts).map(([key, value]) => [key, Number(value)]),
    );
    res.json({ success: true, data: { stats, recentLivestock, recentInquiries } });
  } catch (error) {
    next(error);
  }
});

// ---------------------------------------------------------------------------
// Insights for the dashboard: GET /api/admin/dashboard/insights?range=30d
// range: 7d | 30d | 90d | 12m. Headline numbers with the period before for
// comparison, sales over time, and the breakdowns behind the charts.
// ---------------------------------------------------------------------------
const analytics = require("./analytics");
const { SOLD, SALE_AT } = analytics;

router.get("/insights", async (req, res, next) => {
  try {
    const rangeKey = ["7d", "30d", "90d", "12m"].includes(req.query.range) ? req.query.range : "30d";
    const p = analytics.period(rangeKey);
    const start = p.start;
    const end = p.end;
    const q = async (sql, params = []) => (await pool.query(sql, params))[0];
    const num = (v) => Number(v) || 0;

    const current = await analytics.headline(null, start, end);
    const previous = await analytics.headline(null, p.prevStart, p.prevEnd);

    const b = analytics.bucketSql(SALE_AT, p.bucket);
    const [revenueRows, paidRows] = await Promise.all([
      q(`SELECT ${b} AS b, SUM(o.total) AS v FROM orders o WHERE ${SOLD} AND ${SALE_AT} >= ? AND ${SALE_AT} < ? GROUP BY b`, [start, end]),
      q(`SELECT ${b} AS b, COUNT(*) AS v FROM orders o WHERE ${SOLD} AND ${SALE_AT} >= ? AND ${SALE_AT} < ? GROUP BY b`, [start, end]),
    ]);
    const series = analytics.fillSeries(p, { revenue: revenueRows, paid_orders: paidRows });

    // Breakdowns.
    const ordersByStatus = await q(
      "SELECT status AS label, COUNT(*) AS value FROM orders WHERE created_at >= ? AND created_at < ? GROUP BY status",
      [start, end],
    );
    const topListings = await q(
      `SELECT l.id, l.title,
         (SELECT COUNT(*) FROM inquiries i WHERE i.livestock_id = l.id AND i.created_at >= ?) AS inquiries,
         (SELECT COUNT(*) FROM orders o WHERE o.livestock_id = l.id AND o.created_at >= ? AND o.status <> 'cancelled') AS orders,
         (SELECT COALESCE(SUM(d.views), 0) FROM listing_stats_daily d WHERE d.livestock_id = l.id AND d.day >= ?) AS views
       FROM livestock l
       HAVING inquiries + orders + views > 0
       ORDER BY orders DESC, inquiries DESC, views DESC LIMIT 8`,
      [start, start, start],
    );
    const payments = await q(
      `SELECT CASE
           WHEN payment_method = 'mobile_money' THEN COALESCE(mobile_operator, 'mobile')
           WHEN payment_method = 'card' THEN 'card'
           ELSE payment_method END AS label,
         COUNT(*) AS value
       FROM orders WHERE created_at >= ? AND created_at < ? AND status <> 'cancelled' GROUP BY label`,
      [start, end],
    );
    const topSellers = await q(
      `SELECT s.id, s.name, s.business_name, SUM(o.total) AS revenue, COUNT(*) AS orders
       FROM orders o JOIN sellers s ON s.id = o.seller_id
       WHERE ${SOLD} AND ${SALE_AT} >= ? AND ${SALE_AT} < ?
       GROUP BY s.id ORDER BY revenue DESC LIMIT 5`,
      [start, end],
    );
    const [[owed]] = await pool.query(
      `SELECT COALESCE(SUM(total), 0) AS amount, COUNT(DISTINCT seller_id) AS sellers FROM orders
       WHERE seller_id IS NOT NULL AND handed_over_at IS NOT NULL AND seller_paid_at IS NULL AND status <> 'cancelled'`,
    );

    const clean = (rows) => rows.map((r) => ({ ...r, value: num(r.value) }));
    res.json({
      success: true,
      data: {
        range: rangeKey,
        bucket: p.bucket,
        current,
        previous,
        series,
        orders_by_status: clean(ordersByStatus),
        top_listings: topListings.map((r) => ({ id: r.id, title: r.title, inquiries: num(r.inquiries), orders: num(r.orders), views: num(r.views) })),
        payments: clean(payments),
        top_sellers: topSellers.map((r) => ({ id: r.id, name: r.business_name || r.name, owner: r.name, revenue: num(r.revenue), orders: num(r.orders) })),
        owed: { amount: num(owed.amount), sellers: num(owed.sellers) },
      },
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
