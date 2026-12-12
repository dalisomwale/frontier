// Admin > Dashboard: what needs doing, headline numbers against the period
// before, sales over time, top businesses and the breakdowns.
// Data: GET /api/admin/dashboard and /api/admin/dashboard/insights?range=
(function () {
  const STATUS = { new: "New", confirmed: "Awaiting payment", paid: "Paid", completed: "Completed", cancelled: "Cancelled" };
  const PAY = { airtel: "Airtel Money", mtn: "MTN MoMo", zamtel: "Zamtel Kwacha", card: "Visa / Mastercard", bank_transfer: "Bank transfer", mobile: "Mobile money" };
  let range = "30d";
  let owed = null;
  let stats = null;

  function renderTasks() {
    if (!stats) return;
    const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
    const tasks = [
      stats.pending_sellers && { href: "/admin/sellers?account=pending", n: stats.pending_sellers, title: plural(stats.pending_sellers, "seller to approve", "sellers to approve"), sub: "Registered online", hot: true },
      stats.pending_listings && { href: "/admin/livestock?review=pending", n: stats.pending_listings, title: plural(stats.pending_listings, "listing to review", "listings to review"), sub: "Sent in by sellers", hot: true },
      stats.new_orders && { href: "/admin/orders", n: stats.new_orders, title: plural(stats.new_orders, "new order", "new orders"), sub: "Check and confirm", hot: true },
      stats.new_inquiries && { href: "/admin/inquiries?status=new", n: stats.new_inquiries, title: plural(stats.new_inquiries, "new inquiry", "new inquiries"), sub: "Waiting for a reply", hot: true },
      owed && owed.amount > 0 && { href: "/admin/payouts", n: owed.sellers, title: `${AN.compact(owed.amount)} to pay out`, sub: plural(owed.sellers, "seller waiting", "sellers waiting"), money: true },
      stats.failed_emails && { href: "/admin/inquiries", n: stats.failed_emails, title: plural(stats.failed_emails, "email failed", "emails failed"), sub: "Resend from Inquiries" },
    ].filter(Boolean);
    document.getElementById("tasks").innerHTML = tasks.length
      ? `<div class="an-tasks">${tasks.map((t) => `<a href="${t.href}" class="an-task${t.hot ? " is-hot" : ""}${t.money ? " is-money" : ""}">
          <span class="an-task-n">${t.n}</span><span class="min-w-0"><b>${escapeHtml(t.title)}</b><small>${escapeHtml(t.sub)}</small></span></a>`).join("")}</div>`
      : `<div class="an-all-clear">${uiIcon("check")}All caught up: nothing is waiting for you.</div>`;
  }

  function renderKpis(d) {
    const c = d.current;
    const p = d.previous;
    const r = d.range;
    document.getElementById("kpis").innerHTML = [
      AN.kpi({ label: "Sales (paid)", value: AN.compact(c.revenue), title: AN.money(c.revenue), hero: true, foot: AN.delta(c.revenue, p.revenue, r, { money: true }) }),
      AN.kpi({ label: "Paid orders", value: AN.int(c.paid_orders), foot: AN.delta(c.paid_orders, p.paid_orders, r) }),
      AN.kpi({ label: "Average order", value: AN.compact(c.avg_order), title: AN.money(c.avg_order), foot: AN.delta(c.avg_order, p.avg_order, r, { money: true }) }),
      AN.kpi({ label: "Listing visitors", value: AN.int(c.visitors), foot: AN.delta(c.visitors, p.visitors, r) }),
      AN.kpi({ label: "Inquiries", value: AN.int(c.inquiries), foot: AN.delta(c.inquiries, p.inquiries, r) }),
      AN.kpi({ label: "Visitors who bought", value: AN.pct(c.conversion), foot: `<span>${AN.int(c.buyers)} buyer${c.buyers === 1 ? "" : "s"}, ${AN.int(c.repeat_buyers)} came back</span>` }),
    ].join("");
  }

  function render(d) {
    renderKpis(d);
    owed = d.owed;
    renderTasks();

    document.getElementById("sales-sub").textContent = `Paid orders, by the ${d.bucket === "month" ? "month" : d.bucket === "week" ? "week" : "day"} they were paid`;
    AN.timeChart("ch-sales", d.series, d.bucket, [{ key: "revenue", label: "Sales", color: AN.C.green, money: true }], { empty: "No paid orders in this period yet." });

    document.getElementById("top-sellers").innerHTML = AN.bars(
      d.top_sellers.map((s) => ({ label: s.name, value: s.revenue, text: AN.compact(s.revenue), sub: `${s.orders} order${s.orders === 1 ? "" : "s"}`, href: `/admin/analytics?id=${s.id}` })),
      { empty: "No business has made a sale in this period yet." },
    );

    const order = ["new", "confirmed", "paid", "completed", "cancelled"];
    document.getElementById("by-status").innerHTML = AN.bars(
      d.orders_by_status
        .slice()
        .sort((a, b) => order.indexOf(a.label) - order.indexOf(b.label))
        .map((r) => ({ label: STATUS[r.label] || r.label, value: r.value, href: `/admin/orders` })),
      { empty: "No orders in this period yet." },
    );
    document.getElementById("by-pay").innerHTML = AN.bars(
      d.payments.slice().sort((a, b) => b.value - a.value).map((r) => ({ label: PAY[r.label] || r.label, value: r.value })),
      { empty: "No orders in this period yet." },
    );

    const top = d.top_listings;
    document.getElementById("top-listings").innerHTML = top.length
      ? `<ul class="an-list">${top.slice(0, 6).map((l) => `<li><a href="/admin/livestock?edit=${l.id}">
          <span class="min-w-0 flex-1"><b>${escapeHtml(l.title)}</b>
          <small>${AN.int(l.orders)} order${l.orders === 1 ? "" : "s"} · ${AN.int(l.inquiries)} inquir${l.inquiries === 1 ? "y" : "ies"} · ${AN.int(l.views)} view${l.views === 1 ? "" : "s"}</small></span></a></li>`).join("")}</ul>`
      : `<p class="text-sm" style="color:var(--a-faint)">Nothing for this period yet.</p>`;
  }

  async function loadInsights() {
    const box = document.getElementById("insights");
    box.classList.add("an-loading");
    try {
      const { data } = await adminApi(`/api/admin/dashboard/insights?range=${range}`);
      render(data);
    } catch (error) {
      showNotification(error.message, "error");
    } finally {
      box.classList.remove("an-loading");
    }
  }

  async function loadLists() {
    try {
      const { data } = await adminApi("/api/admin/dashboard");
      stats = data.stats;
      renderTasks();
      const inq = data.recentInquiries;
      document.getElementById("recent-inquiries").innerHTML = inq.length
        ? `<ul class="an-list">${inq.map((i) => `<li><a href="/admin/inquiries?id=${i.id}">
            <span class="an-ava">${escapeHtml(AN.initials(i.full_name))}</span>
            <span class="min-w-0 flex-1"><b>${escapeHtml(i.full_name)}</b><small>${escapeHtml(i.livestock_title)}</small></span>
            <span class="text-right flex-shrink-0">${statusPill(i.status)}<small class="mt-1">${timeAgo(i.created_at)}</small></span></a></li>`).join("")}</ul>`
        : `<p class="text-sm" style="color:var(--a-faint)">No inquiries yet. They appear here when visitors ask about a listing.</p>`;
      const ls = data.recentLivestock;
      document.getElementById("recent-livestock").innerHTML = ls.length
        ? `<ul class="an-list">${ls.map((l) => `<li><a href="/admin/livestock?edit=${l.id}">
            <span class="an-thumb">${l.thumb_path ? `<img src="${escapeHtml(l.thumb_path)}" alt="" loading="lazy">` : livestockFallbackMedia("w-6 h-6")}</span>
            <span class="min-w-0 flex-1"><b>${escapeHtml(l.title)}</b><small>${escapeHtml([l.animal_name, l.breed_name, l.location].filter(Boolean).join(" · "))}</small></span>
            ${statusPill(l.status)}</a></li>`).join("")}</ul>`
        : `<p class="text-sm" style="color:var(--a-faint)">No listings yet.</p>`;
    } catch (error) {
      showNotification(error.message, "error");
    }
  }

  window.initDashboard = function () {
    range = AN.rangePicker(document.getElementById("range"), {
      ranges: [["7d", "7 days"], ["30d", "30 days"], ["90d", "90 days"], ["12m", "12 months"]],
      value: "30d",
      storeKey: "frontier.insights.range",
      onChange: (r) => { range = r; loadInsights(); },
    });
    loadInsights();
    loadLists();
    // Live: refresh when an order, payment or inquiry changes.
    let timer = null;
    window.addEventListener("admin:change", () => {
      clearTimeout(timer);
      timer = setTimeout(() => { loadInsights(); loadLists(); }, 800);
    });
  };
})();
