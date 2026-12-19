// One business in depth: the report admins open from Business Analytics and
// sellers see in their own Analytics tab. Needs Chart.js, admin-analytics.js
// (window.AN) and analytics.css.
//
// BusinessReport.render(body, data, {
//   audience: "admin" | "seller",
//   ranges, range, storeKey, onRange(next),
//   onListing(id), onAddListing(), onOrders(), onOrder(id), onBuyer(id),   // optional
// })
(function () {
  const PAY = { airtel: "Airtel Money", mtn: "MTN MoMo", zamtel: "Zamtel Kwacha", card: "Visa / Mastercard", bank_transfer: "Bank transfer", mobile: "Mobile money" };
  const ORDER_STATUS = { new: "New", confirmed: "Awaiting payment", paid: "Paid", completed: "Completed", cancelled: "Cancelled" };
  const UNIT = { head: "head", lot: "lot", bale: "bale", tonne: "tonne", load: "load", item: "item" };
  const PERIOD_WORDS = { "7d": "the last 7 days", "30d": "the last 30 days", "90d": "the last 90 days", "12m": "the last 12 months", all: "all time" };
  const RANGE_LABEL = { "7d": "7 days", "30d": "30 days", "90d": "90 days", "12m": "12 months" };
  const fmtDate = (d) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "–");
  const plural = (n, one, many = `${one}s`) => `${AN.int(n)} ${Number(n) === 1 ? one : many}`;

  function downloadCsv(name, header, lines) {
    const cell = (v) => {
      const s = v === null || v === undefined ? "" : String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const csv = "﻿" + [header, ...lines].map((l) => l.map(cell).join(",")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function statsHtml(items) {
    return `<div class="an-stats">${items.map((i) => `<div class="an-stat${i.tone ? ` is-${i.tone}` : ""}"><span>${i.label}</span><b>${i.value}</b>${i.sub ? `<small>${i.sub}</small>` : ""}</div>`).join("")}</div>`;
  }

  const LCOLS = [
    { key: "title", label: "Listing" },
    { key: "price", label: "Price", num: true },
    { key: "quantity", label: "In stock", num: true },
    { key: "views", label: "Views", num: true },
    { key: "visitors", label: "Visitors", num: true },
    { key: "cart_adds", label: "Cart adds", num: true },
    { key: "inquiries", label: "Inquiries", num: true },
    { key: "orders", label: "Orders", num: true },
    { key: "units", label: "Sold", num: true },
    { key: "revenue", label: "Sales", num: true },
    { key: "conversion", label: "Bought", num: true, title: "Share of visitors who bought" },
  ];

  function listingTable(d, lsort, clickable, noun) {
    const { key, dir } = lsort;
    const val = (l) => (key === "title" ? l.title.toLowerCase() : l[key] ?? -Infinity);
    const list = d.listings.slice().sort((a, b) => (val(a) < val(b) ? -1 : val(a) > val(b) ? 1 : 0) * dir);
    if (!list.length) return `<p class="px-5 py-8 text-center text-sm" style="color:var(--a-faint)">${noun} no listings yet.</p>`;
    const state = (l) => l.review_status === "pending" ? `<span class="an-pill warn">In review</span>`
      : l.review_status === "rejected" ? `<span class="an-pill bad">Sent back</span>`
      : l.status === "published" ? (l.quantity ? `<span class="an-pill good">Live</span>` : `<span class="an-pill warn">Sold out</span>`) : `<span class="an-pill">Hidden</span>`;
    const z = (v, f = AN.int) => (v ? f(v) : `<span class="muted">0</span>`);
    return `<table class="an-table">
      <thead><tr>${LCOLS.map((c) => `<th class="${c.num ? "num" : ""}"${key === c.key ? ` aria-sort="${dir > 0 ? "ascending" : "descending"}"` : ""}${c.title ? ` title="${c.title}"` : ""}><button type="button" data-lsort="${c.key}">${c.label}${key === c.key ? (dir > 0 ? " ↑" : " ↓") : ""}</button></th>`).join("")}</tr></thead>
      <tbody>${list.map((l) => `<tr${clickable ? ` class="is-link" data-listing="${l.id}" tabindex="0"` : ""}>
        <td><div class="an-who" style="min-width:240px"><span class="an-thumb">${l.thumb_path ? `<img src="${escapeHtml(l.thumb_path)}" alt="" loading="lazy">` : livestockFallbackMedia("w-5 h-5")}</span>
          <span class="min-w-0"><b>${escapeHtml(l.title)}</b><small>${escapeHtml(l.type_name)} · ${state(l)}</small></span></div></td>
        <td class="num">${l.price ? `${AN.money(l.price)}<span class="muted"> / ${UNIT[l.price_unit] || l.price_unit}</span>` : `<span class="muted">On request</span>`}</td>
        <td class="num">${AN.int(l.quantity)}</td>
        <td class="num">${z(l.views)}</td>
        <td class="num">${z(l.visitors)}</td>
        <td class="num">${z(l.cart_adds)}</td>
        <td class="num">${z(l.inquiries)}</td>
        <td class="num">${z(l.orders)}</td>
        <td class="num">${z(l.units)}</td>
        <td class="num">${l.revenue ? `<b style="color:var(--a-ink)">${AN.compact(l.revenue)}</b>` : `<span class="muted">K 0</span>`}</td>
        <td class="num">${l.conversion === null ? `<span class="muted">–</span>` : AN.pct(l.conversion)}</td>
      </tr>`).join("")}</tbody></table>`;
  }

  // Click and Enter both open a row.
  function rowLinks(root, selector, attr, go) {
    if (!go) return;
    root.querySelectorAll(selector).forEach((tr) => {
      tr.addEventListener("click", () => go(tr.dataset[attr]));
      tr.addEventListener("keydown", (e) => { if (e.key === "Enter") go(tr.dataset[attr]); });
    });
  }

  function render(body, d, opts = {}) {
    const admin = opts.audience !== "seller";
    const s = d.seller;
    const c = d.current;
    const p = d.previous;
    const r = d.range;
    const name = s.business_name || s.name;
    const words = PERIOD_WORDS[r];
    const pay = d.payments.map((x) => ({ label: PAY[x.label] || x.label, value: x.orders, sub: AN.compact(x.revenue) }));
    const deliv = Object.fromEntries(d.delivery.map((x) => [x.label, x.orders]));
    const delivTotal = (deliv.deliver || 0) + (deliv.collect || 0);
    const sv = d.service;
    const po = d.payouts;
    const lf = d.lifetime;
    const link = (key, label) => (opts[key] ? `<a href="#" data-go="${key}">${label}</a>` : "");

    const tags = admin ? [
      s.status === "inactive" ? `<span class="an-tag warn">Inactive</span>` : `<span class="an-tag good">Active</span>`,
      s.account_status === "pending" ? `<span class="an-tag warn">Waiting for approval</span>` : s.account_status === "approved" ? `<span class="an-tag">Seller account</span>` : s.account_status === "rejected" ? `<span class="an-tag warn">Not approved</span>` : `<span class="an-tag">Added by admin</span>`,
      d.rank ? `<span class="an-tag good">#${d.rank.position} of ${d.rank.total} by sales</span>` : "",
      d.share ? `<span class="an-tag">${AN.pct(d.share)} of marketplace sales</span>` : "",
    ].join("") : "";

    const payCard = `<article class="an-card${admin ? " span-5" : ""}">
        <div class="an-card-head"><div><h2>How customers pay</h2></div></div>
        ${AN.bars(pay, { empty: `No paid orders in ${words}.` })}
        ${delivTotal ? `<div class="an-stats" style="margin-top:18px">
          <div class="an-stat"><span>Delivered</span><b>${Math.round(((deliv.deliver || 0) / delivTotal) * 100)}%</b><small>${plural(deliv.deliver || 0, "order")}</small></div>
          <div class="an-stat"><span>Collected</span><b>${Math.round(((deliv.collect || 0) / delivTotal) * 100)}%</b><small>${plural(deliv.collect || 0, "order")}</small></div>
        </div>` : ""}
      </article>`;
    const buyersCard = admin && d.buyers ? `<article class="an-card span-7">
        <div class="an-card-head"><div><h2>Best customers</h2></div></div>
        ${d.buyers.length ? `<div class="an-table-wrap"><table class="an-table">
          <thead><tr><th>Customer</th><th class="num">Orders</th><th class="num">Units</th><th class="num">Spent</th><th class="num">Last order</th></tr></thead>
          <tbody>${d.buyers.map((b) => `<tr${b.buyer_id && opts.onBuyer ? ` class="is-link" data-buyer="${b.buyer_id}" tabindex="0"` : ""}>
            <td><div class="an-who" style="min-width:160px"><span class="an-ava" style="width:30px;height:30px;font-size:11px">${escapeHtml(AN.initials(b.name))}</span><b>${escapeHtml(b.name)}</b></div></td>
            <td class="num">${AN.int(b.orders)}</td><td class="num">${AN.int(b.units)}</td>
            <td class="num"><b style="color:var(--a-ink)">${AN.compact(b.revenue)}</b></td><td class="num">${timeAgo(b.last_order)}</td></tr>`).join("")}</tbody>
        </table></div>` : `<p class="text-sm" style="color:var(--a-faint)">No customers in ${words}.</p>`}
      </article>` : "";

    body.innerHTML = `${admin ? `
      <div class="an-biz">
        <span class="an-biz-ava">${escapeHtml(AN.initials(name))}</span>
        <div class="min-w-0">
          <h1>${escapeHtml(name)}</h1>
          <div class="an-biz-meta">
            ${s.business_name ? `<span>${escapeHtml(s.name)}</span>` : ""}
            ${s.province ? `<span>${escapeHtml(s.province)} Province</span>` : ""}
            <span>Joined ${fmtDate(s.created_at)}</span>
            ${admin && s.account_status ? `<span>Last signed in ${s.last_login_at ? timeAgo(s.last_login_at) : "never"}</span>` : ""}
          </div>
          ${tags ? `<div class="an-biz-tags">${tags}</div>` : ""}
        </div>
        ${admin ? `<div class="an-biz-side">
          <a href="/admin/sellers?id=${s.id}">${uiIcon("users")}Seller profile</a>
          <a href="/admin/livestock?seller_id=${s.id}">${uiIcon("listings")}Listings</a>
          ${po.owed ? `<a href="/admin/payouts" class="is-main">${uiIcon("wallet")}Pay ${AN.compact(po.owed)}</a>` : ""}
        </div>` : ""}
      </div>` : ""}

      <div class="an-head" style="margin-bottom:14px">
        <p style="margin:0">${r === "all" ? "All time" : `${fmtDate(d.from)} – ${fmtDate(d.to)}`}</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <div class="an-range" data-biz-range></div>
          <button type="button" class="an-btn an-btn-icon" data-export title="Export CSV" aria-label="Export CSV">${uiIcon("download")}</button>
        </div>
      </div>

      <div class="an-kpis is-6">
        ${AN.kpi({ label: "Sales (paid)", value: AN.compact(c.revenue), title: AN.money(c.revenue), hero: true, foot: p ? AN.delta(c.revenue, p.revenue, r, { money: true }) : `<span>${AN.money(c.revenue)}</span>` })}
        ${AN.kpi({ label: "Paid orders", value: AN.int(c.paid_orders), foot: p ? AN.delta(c.paid_orders, p.paid_orders, r) : "" })}
        ${AN.kpi({ label: "Units sold", value: AN.int(c.units), foot: p ? AN.delta(c.units, p.units, r) : "" })}
        ${AN.kpi({ label: "Average order", value: AN.compact(c.avg_order), title: AN.money(c.avg_order), foot: p ? AN.delta(c.avg_order, p.avg_order, r, { money: true }) : "" })}
        ${AN.kpi({ label: "Listing visitors", value: AN.int(c.visitors), foot: p ? AN.delta(c.visitors, p.visitors, r) : `<span>${AN.int(c.views)} views</span>` })}
        ${AN.kpi({ label: "Visitors who bought", value: AN.pct(c.conversion), foot: `<span>${AN.int(c.inquiries)} inquir${c.inquiries === 1 ? "y" : "ies"} · ${AN.int(c.cart_adds)} cart adds</span>` })}
      </div>

      <div class="an-grid">
        <article class="an-card">
          <div class="an-card-head"><div><h2>Sales over time</h2></div></div>
          <div class="an-chart"><canvas id="bz-sales" role="img" aria-label="Sales over time"></canvas></div>
        </article>
      </div>

      <div class="an-grid">
        <article class="an-card">
          <div class="an-card-head"><div><h2>Listing visitors</h2></div></div>
          <div class="an-chart is-short"><canvas id="bz-visits" role="img" aria-label="Listing visitors over time"></canvas></div>
        </article>
        <article class="an-card">
          <div class="an-card-head"><div><h2>Inquiries and orders</h2></div>
            ${AN.legend([{ label: "Orders", color: AN.C.green }, { label: "Inquiries", color: AN.C.amber }])}</div>
          <div class="an-chart is-short"><canvas id="bz-demand" role="img" aria-label="Inquiries and orders over time"></canvas></div>
        </article>
      </div>

      <div class="an-grid">
        <article class="an-card">
          <div class="an-card-head"><div><h2>From visit to sale</h2></div></div>
          ${AN.funnel([
            { label: "Visitors", value: d.funnel.visitors },
            { label: "Added to cart", value: d.funnel.cart_adds },
            { label: "Ordered", value: d.funnel.orders },
            { label: "Paid", value: d.funnel.paid },
            { label: "Handed over", value: d.funnel.handed_over },
          ])}
        </article>
        <article class="an-card">
          <div class="an-card-head"><div><h2>What sells</h2></div></div>
          ${AN.bars(d.by_type.map((x) => ({ label: x.label, value: x.revenue, text: AN.compact(x.revenue), sub: `${AN.int(x.units)} sold` })), { empty: `No sales in ${words}.` })}
        </article>
      </div>

      <h2 class="an-section-title">Service and money</h2>
      <div class="an-grid">
        <article class="an-card span-4">
          <div class="an-card-head"><div><h2>Handing over</h2></div></div>
          ${statsHtml([
            { label: "Average time to hand over", value: AN.hours(sv.handover_minutes), sub: "From payment to handover", tone: sv.handover_minutes !== null && sv.handover_minutes > 4320 ? "warn" : "" },
            { label: "Handed over", value: `${AN.int(sv.handed_over)} / ${AN.int(sv.paid)}`, sub: sv.paid ? `${Math.round((sv.handed_over / sv.paid) * 100)}% of paid orders` : "" },
            { label: "Customer confirmed receipt", value: AN.int(sv.received), sub: sv.handed_over ? `${Math.round((sv.received / sv.handed_over) * 100)}% of handovers` : "" },
            { label: "Waiting now", value: AN.int(sv.waiting), sub: sv.waiting ? `Oldest ${fmtDate(sv.waiting_since)}` : "Nothing waiting", tone: sv.waiting ? "warn" : "good" },
          ])}
        </article>
        <article class="an-card span-4">
          <div class="an-card-head"><div><h2>Answering customers</h2></div>${link("onMessages", "Messages")}</div>
          ${statsHtml([
            { label: "Replied", value: AN.pct(sv.reply_rate), sub: `${AN.int(sv.replied)} of ${AN.int(sv.forwarded)}`, tone: sv.reply_rate === null ? "" : sv.reply_rate >= 90 ? "good" : sv.reply_rate < 70 ? "warn" : "" },
            { label: "Average reply time", value: AN.hours(sv.reply_minutes) },
            { label: admin ? "Opened by seller" : "Opened by you", value: `${AN.int(sv.seen)} / ${AN.int(sv.forwarded)}` },
            { label: "Inquiries from buyers", value: AN.int(c.inquiries), sub: p ? `${AN.int(p.inquiries)} the period before` : "" },
          ])}
        </article>
        <article class="an-card span-4">
          <div class="an-card-head"><div><h2>Payouts</h2></div>${admin ? `<a href="/admin/payouts">Payouts</a>` : ""}</div>
          ${statsHtml([
            { label: admin ? "Owed now" : "Owed to you now", value: AN.compact(po.owed), sub: po.owed ? plural(po.owed_orders, "order") + " handed over" : "Nothing owed", tone: po.owed ? (admin ? "warn" : "good") : admin ? "good" : "" },
            { label: "Paid, not handed over", value: AN.compact(po.pending_handover), sub: admin ? "Owed once handed over" : "Yours once handed over" },
            { label: `${admin ? "Paid out" : "Paid to you"} in ${r === "all" ? "total" : RANGE_LABEL[r]}`, value: AN.compact(po.paid_period) },
            { label: "Last payout", value: po.last_paid ? fmtDate(po.last_paid) : "–", sub: `${AN.compact(po.paid_lifetime)} in total` },
          ])}
        </article>
      </div>

      <div class="an-grid">${payCard}${buyersCard}</div>

      <h2 class="an-section-title">Listings</h2>
      <section class="an-card" style="margin-bottom:14px">
        <div class="an-card-head"><div><h2>How each listing is doing</h2><p>${plural(d.stock.listings, "listing")}: ${AN.int(d.stock.live)} live, ${AN.int(d.stock.in_review)} in review, ${AN.int(d.stock.verified)} verified.</p></div>
          ${link("onAddListing", "Add listing")}</div>
        <div class="an-table-wrap" data-listings></div>
      </section>

      <div class="an-grid">
        <article class="an-card span-7">
          <div class="an-card-head"><div><h2>Latest orders</h2></div>${link("onOrders", "Orders")}</div>
          ${d.recent_orders.length ? `<ul class="an-list">${d.recent_orders.map((o) => `<li><a href="#" data-order="${o.id}">
            <span class="min-w-0 flex-1"><b>${escapeHtml(o.ref)} · ${escapeHtml(o.livestock_title)}</b><small>${plural(o.quantity, "unit")} · ${fmtDate(o.created_at)}${o.seller_paid_at ? (admin ? " · Seller paid" : " · Paid to you") : o.handed_over_at ? (admin ? " · Ready to pay seller" : " · Payout due") : ""}</small></span>
            <span class="text-right flex-shrink-0"><b>${AN.money(o.total)}</b>${statusPill(o.status, ORDER_STATUS[o.status])}</span></a></li>`).join("")}</ul>` : `<p class="text-sm" style="color:var(--a-faint)">No orders yet.</p>`}
        </article>
        <article class="an-card span-5">
          <div class="an-card-head"><div><h2>Since joining</h2><p>All time, ${fmtDate(s.created_at)} to today</p></div></div>
          ${statsHtml([
            { label: "Sales", value: AN.compact(lf.revenue), sub: AN.money(lf.revenue) },
            { label: "Paid orders", value: AN.int(lf.paid_orders), sub: `${AN.int(lf.units)} units` },
            { label: "Customers", value: AN.int(lf.buyers) },
            { label: "First sale", value: lf.first_sale ? fmtDate(lf.first_sale) : "–", sub: lf.last_sale ? `Last ${timeAgo(lf.last_sale)}` : "No sales yet" },
          ])}
        </article>
      </div>`;

    AN.rangePicker(body.querySelector("[data-biz-range]"), {
      ranges: opts.ranges,
      value: opts.range || r,
      storeKey: opts.storeKey,
      onChange: (next) => opts.onRange && opts.onRange(next),
    });
    AN.timeChart("bz-sales", d.series, d.bucket, [{ key: "revenue", label: "Sales", color: AN.C.green, money: true }], { empty: `No paid orders in ${words}.` });
    AN.timeChart("bz-visits", d.series, d.bucket, [{ key: "visitors", label: "Visitors", color: AN.C.green }], { empty: `No visits recorded in ${words}.` });
    AN.timeChart("bz-demand", d.series, d.bucket, [{ key: "orders", label: "Orders", color: AN.C.green }, { key: "inquiries", label: "Inquiries", color: AN.C.amber }], { type: "bar", empty: `No inquiries or orders in ${words}.` });

    let lsort = { key: "revenue", dir: -1 };
    const lt = body.querySelector("[data-listings]");
    const paintListings = () => {
      lt.innerHTML = listingTable(d, lsort, Boolean(opts.onListing), admin ? "This business has" : "You have");
      lt.querySelectorAll("[data-lsort]").forEach((btn) => btn.addEventListener("click", () => {
        const key = btn.dataset.lsort;
        lsort = { key, dir: lsort.key === key ? -lsort.dir : key === "title" ? 1 : -1 };
        paintListings();
      }));
      rowLinks(lt, "tr[data-listing]", "listing", opts.onListing);
    };
    paintListings();
    rowLinks(body, "tr[data-buyer]", "buyer", opts.onBuyer);
    body.querySelectorAll("[data-go]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); opts[a.dataset.go](); }));
    body.querySelectorAll("[data-order]").forEach((a) => a.addEventListener("click", (e) => {
      e.preventDefault();
      if (opts.onOrder) opts.onOrder(a.dataset.order);
      else if (opts.onOrders) opts.onOrders();
    }));
    body.querySelector("[data-export]").addEventListener("click", () => {
      downloadCsv(`frontier-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${r}.csv`,
        ["Listing", "Type", "Status", "Price (K)", "Unit", "In stock", "Views", "Visitors", "Cart adds", "Inquiries", "Orders", "Paid orders", "Units sold", "Sales (K)", "Visitors who bought %"],
        d.listings.map((l) => [l.title, l.type_name, l.review_status !== "approved" ? l.review_status : l.status, l.price, l.price_unit, l.quantity, l.views, l.visitors, l.cart_adds, l.inquiries, l.orders, l.paid_orders, l.units, l.revenue, l.conversion]));
    });
  }

  function skeleton(body) {
    body.innerHTML = `<div class="an-skel" style="height:140px;margin-bottom:16px"></div><div class="an-kpis is-6">${'<div class="an-skel"></div>'.repeat(6)}</div><div class="an-skel" style="height:300px"></div>`;
  }

  window.BusinessReport = { render, skeleton, downloadCsv };
})();
