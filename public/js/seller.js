const SELLER_HEADER = { "X-Frontier-Seller": "1" };

async function sellerApi(url, options = {}) {
  try {
    return await apiRequest(url, { ...options, headers: { ...SELLER_HEADER, ...options.headers } });
  } catch (error) {
    // Signed out: go to the sign-in page (and back here afterwards). Not for
    // the sign-in forms themselves, or from the pages that hold them.
    const formRequest = /\/auth\/(login|register|forgot|reset)$/.test(url.split("?")[0]);
    const formPage = /\/seller\/(login|register|forgot|reset)(\.html)?$/.test(location.pathname);
    if (error.status === 401 && !formRequest && !formPage) {
      setSellerHint(false);
      window.location.href = `/seller/login?next=${encodeURIComponent(location.pathname + location.search)}`;
      await new Promise(() => {});
    }
    throw error;
  }
}

async function sellerLogout() {
  if (!(await confirmAction({ title: "Sign out?", message: "You'll need to sign in again to manage your listings.", confirmText: "Sign Out" }))) return;
  try {
    await sellerApi("/api/seller/auth/logout", { method: "POST" });
  } finally {
    setSellerHint(false);
    window.location.href = "/";
  }
}

function safeNext(fallback = "/seller/") {
  const next = getQueryParams().next || "";
  return next.startsWith("/seller/") && !next.startsWith("//") ? next : fallback;
}

function sellerState(l) {
  if (l.review_status === "pending") return { key: "pending", label: "In review" };
  if (l.review_status === "rejected") return { key: "rejected", label: "Changes needed" };
  if (l.status === "published") return { key: "published", label: "Live" };
  return { key: "unpublished", label: "Hidden" };
}

// The header on every sign-up, sign-in and password page: customers,
// sellers and transport providers all see the same one.
function authPageHeader() {
  return `
    <nav id="page-topnav" class="site-topnav has-site-nav auth-topnav sticky top-0 z-50">
      <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center gap-3">
        <a href="/" class="flex items-center gap-3 flex-shrink-0" aria-label="Frontier Marketplace home">
          <div class="brand-mark-full"><img src="/images/logo-full.jpg" alt="Frontier Farms &amp; Consult"></div>
          <span class="font-bold site-topnav-name">Frontier Marketplace</span>
        </a>
        <div class="ml-auto"><a href="/" class="site-topnav-back px-3 py-2">Marketplace</a></div>
      </div>
    </nav>`;
}

function sellerPageHeader(seller) {
  return `
    <nav class="${seller ? "site-header" : "site-topnav"} sticky top-0 z-50">
      <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center gap-3">
        <a href="/" class="flex items-center gap-3 flex-shrink-0" aria-label="Frontier Marketplace home">
          <div class="brand-mark-full"><img src="/images/logo-full.jpg" alt="Frontier Farms &amp; Consult"></div>
          <span class="hidden sm:block font-bold ${seller ? "text-gray-900" : "site-topnav-name"}">Frontier Marketplace</span>
        </a>
        <div class="ml-auto flex items-center gap-2">
          ${seller ? `<span id="header-seller-name" class="hidden md:inline text-sm text-gray-500 mr-1">${escapeHtml(seller.business_name || seller.name)}</span>` : ""}
          <a href="/" class="hidden sm:inline-flex ${seller ? "text-sm font-medium text-gray-600 hover:text-gray-900" : "site-topnav-back"} px-3 py-2">Shop Now</a>
          ${seller ? notifBellHtml() : ""}
          ${seller ? `<button type="button" data-seller-logout class="text-sm font-medium px-4 py-2 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50">Sign Out</button>` : ""}
        </div>
      </div>
    </nav>`;
}

function bindPasswordToggles(root = document) {
  // An eye icon: open to show the password, crossed out to hide it again.
  const paint = (btn, shown) => {
    if (typeof uiIcon === "function") btn.innerHTML = uiIcon(shown ? "eyeOff" : "eye");
    else btn.textContent = shown ? "Hide" : "Show";
    btn.setAttribute("aria-label", shown ? "Hide password" : "Show password");
    btn.title = shown ? "Hide password" : "Show password";
  };
  root.querySelectorAll("[data-toggle-password]").forEach((btn) => {
    paint(btn, false);
    btn.classList.add("pw-toggle");
    btn.addEventListener("click", () => {
      const input = document.getElementById(btn.dataset.togglePassword);
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      paint(btn, show);
    });
  });
}

// Live feedback under a new-password field (rules in password-rules.js):
// a hint before typing, "4 of 6 characters", the problem in red, or
// "Looks good". `context()` returns { email, phone } to check against.
function bindPasswordMeter(input, context = () => ({})) {
  if (!input || typeof PasswordRules === "undefined") return;
  const box = document.createElement("div");
  box.className = "pw-meter";
  box.setAttribute("aria-live", "polite");
  const wrapper = input.closest(".relative") || input;
  wrapper.insertAdjacentElement("afterend", box);
  const hint = `At least ${PasswordRules.MIN} characters, no spaces. Letters and numbers both work.`;
  const render = () => {
    const value = input.value;
    if (!value) {
      box.innerHTML = `<p class="pw-hint">${hint}</p>`;
      input.classList.remove("has-error");
      return;
    }
    const problem = PasswordRules.problem(value, context());
    const tooShort = !/\s/.test(value) && value.length < PasswordRules.MIN;
    if (tooShort) {
      const pct = Math.round((value.length / PasswordRules.MIN) * 100);
      box.innerHTML = `<div class="pw-row"><span class="pw-bar"><span style="width:${pct}%" class="pw-fill pw-warn"></span></span><span class="pw-text pw-warn-text">${value.length} of ${PasswordRules.MIN} characters</span></div>`;
      input.classList.remove("has-error");
    } else if (problem) {
      box.innerHTML = `<p class="pw-text pw-bad-text">${escapeHtml(problem)}</p>`;
      input.classList.add("has-error");
    } else {
      box.innerHTML = `<div class="pw-row"><span class="pw-bar"><span style="width:100%" class="pw-fill pw-ok"></span></span><span class="pw-text pw-ok-text">✓ Looks good</span></div>`;
      input.classList.remove("has-error");
    }
  };
  input.addEventListener("input", render);
  render();
  return { valid: () => !PasswordRules.problem(input.value, context()), problem: () => PasswordRules.problem(input.value, context()) };
}

function showFieldErrors(form, error) {
  form.querySelectorAll(".field-error").forEach((el) => el.classList.add("hidden"));
  form.querySelectorAll(".has-error").forEach((el) => el.classList.remove("has-error"));
  for (const [name, message] of Object.entries(error.errors || {})) {
    form.elements[name]?.classList?.add("has-error");
    const holder = form.querySelector(`[data-error-for="${name}"]`);
    if (holder) {
      holder.textContent = message;
      holder.classList.remove("hidden");
    }
  }
}

async function withBusy(button, busyText, task) {
  const label = button.innerHTML;
  button.disabled = true;
  button.innerHTML = `<span class="btn-spinner"></span> ${escapeHtml(busyText)}`;
  try {
    return await task();
  } finally {
    button.disabled = false;
    button.innerHTML = label;
  }
}

["input", "change"].forEach((type) =>
  document.addEventListener(type, (e) => {
    const input = e.target;
    if (!input.classList?.contains("has-error")) return;
    input.classList.remove("has-error");
    input.form?.querySelector(`[data-error-for="${input.name}"]`)?.classList.add("hidden");
  }),
);

function setBadge(selector, count) {
  document.querySelectorAll(selector).forEach((el) => {
    el.textContent = count > 99 ? "99+" : String(count);
    el.classList.toggle("hidden", !count);
    el.classList.toggle("inline-flex", Boolean(count));
  });
}

// Where a notification leads. Older ones only had "/seller/": orders are found
// from the order number in the title, the rest from their type.
function notifLink(n) {
  const link = n.link || "/seller/";
  if (/[?&](id|listing)=/.test(link)) return link;
  const order = String(n.title || "").match(/\bFM-(\d+)/);
  if (n.type === "order" && order) return `/seller/?tab=orders&id=${Number(order[1]) - 1000}`;
  return { order: "/seller/?tab=orders", message: "/seller/?tab=messages", listing: "/seller/?tab=listings" }[n.type] || link;
}

const sellerNotifications = {
  items: [],
  unread: 0,
  onNotification: null,

  setCount(n) {
    this.unread = n;
    setBadge("[data-notif-badge]", n);
    document.title = `${n ? `(${n}) ` : ""}My Dashboard - Frontier Marketplace`;
  },

  filter: "all",

  render() {
    const list = document.getElementById("notifications-list");
    if (!list) return;
    const KINDS = {
      order: { label: "Orders", icon: "cart" },
      listing: { label: "Listings", icon: "listings" },
      message: { label: "Messages", icon: "inbox" },
      account: { label: "Account", icon: "users" },
    };
    const kindOf = (n) => (KINDS[n.type] ? n.type : "account");
    const tabs = [{ key: "all", label: "All" }, ...Object.entries(KINDS).map(([key, k]) => ({ key, label: k.label }))];
    const count = (key) => (key === "all" ? this.items.length : this.items.filter((n) => kindOf(n) === key).length);
    const rows = this.items.filter((n) => this.filter === "all" || kindOf(n) === this.filter);

    // Grouped by day: Today, Yesterday, then dates.
    const dayKey = (v) => new Date(v).toDateString();
    const today = new Date();
    const yesterday = new Date(Date.now() - 86400000);
    const dayLabel = (v) => {
      const k = dayKey(v);
      if (k === today.toDateString()) return "Today";
      if (k === yesterday.toDateString()) return "Yesterday";
      return new Date(v).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
    };
    let lastDay = "";
    const items = rows.map((n) => {
      const kind = kindOf(n);
      const day = dayLabel(n.created_at);
      const head = day !== lastDay ? `<li class="nt-day">${day}</li>` : "";
      lastDay = day;
      return `${head}
        <li>
          <a href="${escapeHtml(notifLink(n))}" data-notif="${n.id}" class="nt-item ${n.read_at ? "" : "is-unread"}">
            <span class="nt-icon nt-${kind}" aria-hidden="true">${uiIcon(KINDS[kind].icon)}</span>
            <span class="nt-text">
              <span class="nt-title">${escapeHtml(n.title)}</span>
              ${n.body ? `<span class="nt-body">${escapeHtml(n.body)}</span>` : ""}
              <span class="nt-time">${timeAgo(n.created_at)}</span>
            </span>
            ${n.read_at ? "" : `<span class="nt-new">New</span>`}
            <span class="nt-chev" aria-hidden="true">${uiIcon("chevronRight")}</span>
          </a>
        </li>`;
    }).join("");

    list.innerHTML = `
      <div class="sl-toolbar">
        <div class="seg">${tabs.map((t) => `<button type="button" data-nfilter="${t.key}" class="${t.key === this.filter ? "active" : ""}">${t.label}<span class="count">${count(t.key)}</span></button>`).join("")}</div>
      </div>
      ${rows.length
        ? `<ul class="nt-list">${items}</ul>`
        : `<div class="empty-state">${emptyArt(this.items.length ? "search" : "bell")}<p class="font-semibold text-gray-800">${this.items.length ? "Nothing here" : "No notifications yet"}</p><p class="text-sm mt-1">${this.items.length ? "Try another filter." : "Updates about your account, listings, orders and messages appear here."}</p></div>`}`;
    list.querySelectorAll("[data-nfilter]").forEach((b) => b.addEventListener("click", () => { this.filter = b.dataset.nfilter; this.render(); }));
    list.querySelectorAll("[data-notif]").forEach((a) => a.addEventListener("click", (e) => {
      const target = new URL(a.href, location.origin);
      if (target.pathname === location.pathname) {
        e.preventDefault();
        history.replaceState(null, "", target.pathname + target.search);
        window.dispatchEvent(new CustomEvent("seller:navigate", { detail: Object.fromEntries(target.searchParams) }));
      }
    }));
  },

  async load() {
    try {
      const res = await sellerApi("/api/seller/notifications");
      this.items = res.data;
      this.setCount(res.unread);
      this.render();
    } catch {
    }
  },

  async markAllRead() {
    if (!this.unread) return;
    try {
      const res = await sellerApi("/api/seller/notifications/read", { method: "POST", body: {} });
      this.setCount(res.unread);
    } catch {
    }
  },
};

// Delivery updates (the transport provider's progress) slide in from the
// top. Returns false for other notifications, which use the usual toast.
const DELIVERY_STAGES = [
  [/will collect/i, "Provider assigned", "truck"],
  [/on the way to collect/i, "On the way to you", "route"],
  [/arriving to collect/i, "Arriving now", "location"],
  [/were collected|collection of/i, "Collected", "check"],
  [/has started/i, "Delivery started", "truck"],
  [/arrived at the destination/i, "Arrived at the buyer", "location"],
  [/^delivered|recorded$/i, "Delivered", "check"],
  [/is complete/i, "Completed", "check"],
  [/reassigned|cancel/i, "Delivery update", "alert", "warn"],
];
function deliveryCard(notification) {
  const link = notification.link || "";
  const m = link.match(/[?&]delivery=(\d+)/);
  if (!m || typeof slideCard !== "function") return false;
  const stage = DELIVERY_STAGES.find(([re]) => re.test(notification.title)) || [null, "Delivery update", "truck"];
  slideCard({
    key: `n-${notification.id}`,
    tag: stage[1],
    icon: stage[2],
    tone: stage[3],
    title: notification.title,
    body: notification.body || "",
    actionLabel: "Follow delivery",
    autoHideMs: 12000,
    onAction: () => {
      const q = Object.fromEntries(new URL(link, location.origin).searchParams);
      if (typeof window.sellerGoTo === "function" && location.pathname.startsWith("/seller")) window.sellerGoTo(q);
      else window.location.href = link;
    },
  });
  return true;
}

function initSellerNotifications({ onNotification } = {}) {
  const n = sellerNotifications;
  n.onNotification = onNotification;
  n.load();
  if (window.EventSource) {
    const stream = new EventSource("/api/seller/notifications/stream");
    stream.addEventListener("ready", (e) => n.setCount(JSON.parse(e.data).unread));
    stream.addEventListener("notification", (e) => {
      const { notification, unread } = JSON.parse(e.data);
      n.items = [notification, ...n.items.filter((x) => x.id !== notification.id)].slice(0, 30);
      n.setCount(unread);
      n.render();
      if (!deliveryCard(notification)) showNotification(notification.title, "info");
      if (n.onNotification) n.onNotification(notification);
    });
    // Transport deliveries: status changes and the provider's positions.
    stream.addEventListener("transport", (e) => {
      let detail = {};
      try { detail = JSON.parse(e.data); } catch { return; }
      window.dispatchEvent(new CustomEvent("seller:transport", { detail }));
    });
    stream.addEventListener("signed-out", () => {
      stream.close();
      setSellerHint(false);
      window.location.href = "/seller/login";
    });
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden) n.load(); });
}

function notifBellHtml() {
  return `<div class="notif-wrap" id="notif-wrap">
    <button type="button" id="notif-btn" class="notif-btn" aria-label="Notifications" aria-haspopup="true" aria-expanded="false">
      <span class="w-5 h-5 block">${uiIcon("bell")}</span><span id="notif-count" class="notif-count" hidden></span>
    </button>
    <div id="notif-panel" class="notif-panel" hidden>
      <div class="flex items-center justify-between px-4 py-3 border-b border-gray-100">
        <span class="font-semibold text-gray-900 text-sm">Notifications</span>
        <button type="button" id="notif-read-all" class="text-xs font-medium text-green-800 hover:underline">Mark All As Read</button>
      </div>
      <div id="notif-list" class="notif-list"></div>
    </div>
  </div>`;
}

// "section" says which group each item starts (a small heading in the sidebar).
const SELLER_NAV = [
  { key: "overview", icon: "dashboard", label: "Dashboard", short: "Overview" },
  { key: "listings", icon: "listings", label: "My Listings", short: "Listings", section: "Selling" },
  { key: "orders", icon: "cart", label: "Orders", short: "Orders", badge: "orders" },
  { key: "messages", icon: "inbox", label: "Messages", short: "Messages", badge: "unread", section: "Inbox" },
  { key: "notifications", icon: "bell", label: "Notifications", short: "Alerts", badge: "notif" },
  { key: "profile", icon: "users", label: "Profile", short: "Profile", section: "Account" },
];

const sellerTabHref = (key) => (key === "overview" ? "/seller/" : `/seller/?tab=${key}`);

// Signed-in seller and transport pages wear the buyer account's look: the
// floating top bar, and a white menu card beside the page (phones keep the
// bottom bar). nav: [{ key, icon, label, badge, section }]; badges are
// "[data-<badge>-badge]" counts, shown by setBadge.
function portalInitials(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  return ((parts[0] || "?")[0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

function renderPortalShell({ topbar, main, name, sub, nav, href, home, profileKey, extra = "", logoutAttr }) {
  document.body.classList.add("portal-page");
  const first = String(name || "").trim().split(/\s+/)[0] || "";
  topbar.innerHTML = `
    <nav id="page-topnav" class="site-topnav has-site-nav portal-topnav">
      <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center gap-3">
        <a href="${home}" class="flex items-center gap-3 flex-shrink-0" aria-label="Frontier Marketplace">
          <div class="brand-mark-full"><img src="/images/logo-full.jpg" alt="Frontier Farms &amp; Consult"></div>
          <span class="font-bold site-topnav-name">Frontier Marketplace</span>
        </a>
        <div class="ml-auto flex items-center gap-2">
          <a href="${href(profileKey)}" data-tab-link="${profileKey}" class="buyer-chip" aria-label="Profile">
            <span class="buyer-chip-av">${escapeHtml(portalInitials(name))}</span><span class="buyer-chip-name">${escapeHtml(first)}</span></a>
        </div>
      </div>
    </nav>`;

  const aside = document.getElementById("app-sidebar");
  aside.className = "acc-nav";
  aside.setAttribute("aria-label", "Menu");
  aside.innerHTML = `
    <div class="acc-user">
      <span class="acc-av">${escapeHtml(portalInitials(name))}</span>
      <div class="min-w-0"><p class="acc-user-name">${escapeHtml(name)}</p><p class="acc-user-sub">${escapeHtml(sub)}</p></div>
    </div>
    <nav class="acc-links">
      ${nav.map((i) => `${i.section ? `<p class="acc-section">${i.section}</p>` : ""}<a href="${href(i.key)}" data-tab-link="${i.key}"><span>${uiIcon(i.icon)}</span><span>${i.label}</span>${i.badge ? `<span data-${i.badge}-badge class="acc-count hidden">0</span>` : ""}</a>`).join("")}
      ${extra}
      <button type="button" ${logoutAttr}><span>${uiIcon("logout")}</span><span>Sign Out</span></button>
    </nav>`;

  // The menu and the page side by side, centred (as on the buyer's account).
  if (!main.parentElement.classList.contains("acc-layout")) {
    const layout = document.createElement("div");
    layout.className = "acc-layout";
    main.before(layout);
    layout.append(aside, main);
  }
  main.className = "acc-main";
  addPortalHero(main, name, sub);
}

function renderSellerShell(seller) {
  renderPortalShell({
    topbar: document.getElementById("seller-topbar"),
    main: document.getElementById("seller-main"),
    name: seller.name || seller.business_name,
    sub: "Seller account",
    nav: SELLER_NAV,
    href: sellerTabHref,
    home: "/seller/",
    profileKey: "profile",
    extra: `<p class="acc-section">Website</p><a href="/" target="_blank" rel="noopener"><span>${uiIcon("external")}</span><span>Shop Now</span></a>`,
    logoutAttr: "data-seller-logout",
  });

  const bottom = document.getElementById("app-bottom-nav");
  bottom.classList.add("app-bottom-nav");
  bottom.dataset.variant = "admin";
  bottom.innerHTML = SELLER_NAV.map((item) => `<a href="${sellerTabHref(item.key)}" data-tab-link="${item.key}">
    <span class="relative inline-flex">${uiIcon(item.icon)}${item.badge ? `<span data-${item.badge}-badge class="hidden absolute -top-1.5 -right-2.5 bg-red-500 text-white text-[10px] font-bold min-w-[16px] h-4 px-1 rounded-full items-center justify-center leading-none">0</span>` : ""}</span><span>${item.short}</span></a>`).join("");

  document.querySelectorAll("[data-seller-logout]").forEach((b) => b.addEventListener("click", sellerLogout));
}

function setSellerNavActive(key) {
  document.querySelectorAll("[data-tab-link]").forEach((a) => {
    if (a.closest("#seller-topbar")) return;
    const on = a.dataset.tabLink === key;
    a.classList.toggle("active", on);
    if (on) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
}

function setUnreadBadge(count) {
  setBadge("[data-unread-badge]", count);
}
