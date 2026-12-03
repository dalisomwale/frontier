// Top bar menus on the public pages: Livestock ▾, Feed & Fodder ▾,
// Manure & Compost ▾ and Farm Equipment ▾ (big panels on desktop); on phones
// a ☰ button opens a full-screen menu with the same four as tabs. Any header
// with [data-site-nav] gets it.
//
// Each panel lists its types (animals, or the department's supply types)
// with their purposes / kinds underneath.
//
// Picking a livestock purpose filters the listings on the home page (or goes
// there from other pages); supply links open the Farm Supplies page.
(function () {
  const NAV_PHOTOS = {
    cattle: "/images/livestock/cattle-fallback.webp",
    goat: "/images/livestock/goat.webp",
    sheep: "/images/livestock/sheep.webp",
    pig: "/images/livestock/pig.webp",
    poultry: "/images/livestock/poultry.webp",
    chicken: "/images/livestock/poultry.webp",
  };
  const esc = (s) => (typeof escapeHtml === "function" ? escapeHtml(s) : String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`));
  const photoOf = (a) => a.image_path || NAV_PHOTOS[Object.keys(NAV_PHOTOS).find((k) => a.name.toLowerCase().includes(k))] || "";
  const feedHref = (typeId, stageId) => `/feed?type=${encodeURIComponent(typeId)}${stageId ? `&stage=${encodeURIComponent(stageId)}` : ""}`;
  const listHref = (animalId, purposeId) => `/?animal_id=${encodeURIComponent(animalId)}${purposeId ? `&category_id=${encodeURIComponent(purposeId)}` : ""}#listings`;

  const getJson = (url) => fetch(url, { credentials: "same-origin" }).then((r) => (r.ok ? r.json() : Promise.reject(r))).then((r) => r.data || []);
  const cache = {};
  const once = (key, fn) => (cache[key] ??= fn().catch((e) => { delete cache[key]; throw e; }));
  const animals = () => once("animals", () => getJson("/api/animals?kind=livestock"));
  // Farm supplies: feed & fodder, manure & compost, farm equipment.
  const feeds = () => once("feeds", () => getJson("/api/animals?kind=supplies"));
  const DEPTS = [["feed", "Feed & Fodder"], ["manure", "Manure & Compost"], ["equipment", "Farm Equipment"]];
  const purposes = (id) => once(`p${id}`, () => getJson(`/api/categories?animal_id=${encodeURIComponent(id)}`));

  // On the home page the listings filter in place.
  function goLivestock(animalId, purposeId) {
    if (typeof window.siteNavPick === "function") {
      closeAll();
      return window.siteNavPick(animalId, purposeId);
    }
    location.href = listHref(animalId, purposeId);
  }

  let header, panel, sheet, openTab = null, hoverTimer = null;

  function closeAll() {
    openTab = null;
    if (panel) panel.hidden = true;
    header?.querySelectorAll("[data-nav-tab]").forEach((b) => { b.classList.remove("is-open"); b.setAttribute("aria-expanded", "false"); });
    if (sheet) { sheet.hidden = true; document.body.classList.remove("site-sheet-open"); }
  }

  // ---------- desktop panels ----------
  // Same layout as the Feed menu: every animal with its purposes underneath.
  async function livestockPanel() {
    const list = await animals();
    if (!list.length) return `<p class="snav-empty">No livestock yet.</p>`;
    const all = await Promise.all(list.map((a) => purposes(a.id).catch(() => [])));
    return `<div class="snav-feed">${list.map((a, i) => {
      const photo = photoOf(a);
      return `
      <div class="snav-feed-col">
        <a class="snav-feed-head" href="${listHref(a.id)}" data-animal="${a.id}">${photo ? `<i class="snav-head-photo" style="background-image:url('${esc(photo)}')"></i>` : ""}${esc(a.name)}</a>
        <ul>${all[i].map((p) => `<li><a href="${listHref(a.id, p.id)}" data-animal="${a.id}" data-purpose="${p.id}">${esc(p.name)}</a></li>`).join("")}</ul>
      </div>`;
    }).join("")}</div>`;
  }

  // One department (feed, manure or equipment): its types, each with its
  // kinds (stages) underneath, like the Livestock panel.
  async function deptPanel(kind) {
    const list = (await feeds()).filter((f) => f.kind === kind);
    const name = (DEPTS.find(([k]) => k === kind) || [kind, "Farm Supplies"])[1];
    if (!list.length) return `<p class="snav-empty">No ${esc(name.toLowerCase())} yet.</p>`;
    const all = await Promise.all(list.map((f) => purposes(f.id).catch(() => [])));
    return `<div class="snav-feed">${list.map((f, i) => `
      <div class="snav-feed-col">
        <a class="snav-feed-head" href="${feedHref(f.id)}">${photoOf(f) ? `<i class="snav-head-photo" style="background-image:url('${esc(photoOf(f))}')"></i>` : ""}${esc(f.name)}</a>
        <ul>${all[i].map((p) => `<li><a href="${feedHref(f.id, p.id)}">${esc(p.name)}</a></li>`).join("")}</ul>
      </div>`).join("")}
      <div class="snav-feed-col"><a class="snav-feed-head" href="/feed?dept=${esc(kind)}">All ${esc(name)} →</a></div>
    </div>`;
  }

  async function showPanel(tab, activeIndex = 0) {
    openTab = tab;
    header.querySelectorAll("[data-nav-tab]").forEach((b) => {
      const on = b.dataset.navTab === tab;
      b.classList.toggle("is-open", on);
      b.setAttribute("aria-expanded", on ? "true" : "false");
    });
    panel.hidden = false;
    if (!panel.innerHTML || panel.dataset.tab !== tab) panel.innerHTML = `<div class="snav-loading">Loading…</div>`;
    panel.dataset.tab = tab;
    try {
      const html = tab === "livestock" ? await livestockPanel() : await deptPanel(tab);
      if (openTab === tab) panel.innerHTML = html;
    } catch {
      if (openTab === tab) panel.innerHTML = `<p class="snav-empty">Could not load. Please try again.</p>`;
    }
  }

  // ---------- phone menu ----------
  async function sheetBody(tab = "livestock", drill = null) {
    const body = sheet.querySelector("[data-sheet-body]");
    sheet.querySelectorAll("[data-sheet-tab]").forEach((b) => b.classList.toggle("is-on", b.dataset.sheetTab === tab));
    body.innerHTML = `<div class="snav-loading">Loading…</div>`;
    try {
      if (drill) {
        const supply = tab !== "livestock";
        const list = supply ? await feeds() : await animals();
        const item = list.find((x) => String(x.id) === String(drill));
        const ps = await purposes(drill);
        body.innerHTML = `<div class="snav-drill">
          <button type="button" class="snav-back" data-sheet-back>‹ ${supply ? (DEPTS.find(([k]) => k === tab) || [, "Farm Supplies"])[1] : "Livestock"}</button>
          <h3>${esc(item ? item.name : "")}</h3>
          <div class="snav-pgrid snav-pgrid-1">${ps.map((p) => supply
            ? `<a href="${feedHref(drill, p.id)}">${esc(p.name)}<span aria-hidden="true">›</span></a>`
            : `<a href="${listHref(drill, p.id)}" data-animal="${drill}" data-purpose="${p.id}">${esc(p.name)}<span aria-hidden="true">›</span></a>`).join("")}</div>
          <a class="snav-all" href="${supply ? feedHref(drill) : listHref(drill)}" ${supply ? "" : `data-animal="${drill}"`}>All ${esc(item ? item.name.toLowerCase() : "")} →</a>
        </div>`;
        return;
      }
      const list = tab === "livestock" ? await animals() : (await feeds()).filter((f) => f.kind === tab);
      body.innerHTML = `<div class="snav-list">${list.map((x, i) => `
        <button type="button" class="snav-row" data-sheet-drill="${x.id}">
          ${photoOf(x) ? `<span class="snav-ph" style="background-image:url('${esc(photoOf(x))}')"></span>` : ""}
          <b>${esc(x.name)}</b><span class="snav-chev" aria-hidden="true">›</span>
        </button>`).join("") || `<p class="snav-empty">Nothing here yet.</p>`}</div>`;
    } catch {
      body.innerHTML = `<p class="snav-empty">Could not load. Please try again.</p>`;
    }
  }

  function buildSheet() {
    sheet = document.createElement("div");
    sheet.className = "snav-sheet";
    sheet.hidden = true;
    sheet.setAttribute("role", "dialog");
    sheet.setAttribute("aria-modal", "true");
    sheet.setAttribute("aria-label", "Menu");
    sheet.innerHTML = `
      <div class="snav-sheet-top">
        <a href="/" class="snav-sheet-brand"><span class="brand-mark-full"><img src="/images/logo-full.jpg" alt=""></span><b>Frontier Marketplace</b></a>
        <button type="button" class="snav-x" data-sheet-close aria-label="Close menu">✕</button>
      </div>
      <form class="snav-search" action="/" role="search"><span aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg></span><input name="q" type="search" placeholder="Search livestock, feed, provinces" aria-label="Search"></form>
      <div class="snav-seg"><button type="button" data-sheet-tab="livestock" class="is-on">Livestock</button><button type="button" data-sheet-tab="feed">Feed</button><button type="button" data-sheet-tab="manure">Manure</button><button type="button" data-sheet-tab="equipment">Equipment</button></div>
      <div class="snav-sheet-body" data-sheet-body></div>
      <div class="snav-sheet-foot">
        <span data-sheet-auth></span>
      </div>`;
    document.body.appendChild(sheet);
    let tab = "livestock";
    sheet.addEventListener("click", (e) => {
      const t = e.target;
      if (t.closest("[data-sheet-close]")) return closeAll();
      const tabBtn = t.closest("[data-sheet-tab]");
      if (tabBtn) { tab = tabBtn.dataset.sheetTab; return sheetBody(tab); }
      const drill = t.closest("[data-sheet-drill]");
      if (drill) return sheetBody(tab, drill.dataset.sheetDrill);
      if (t.closest("[data-sheet-back]")) return sheetBody(tab);
      const pick = t.closest("a[data-animal]");
      if (pick && typeof window.siteNavPick === "function") {
        e.preventDefault();
        goLivestock(pick.dataset.animal, pick.dataset.purpose || null);
      }
    });
    sheet.querySelector(".snav-search").addEventListener("submit", (e) => {
      const q = e.target.q.value.trim();
      if (!q) e.preventDefault();
    });
  }

  function openSheet() {
    closeAll();
    sheet.hidden = false;
    document.body.classList.add("site-sheet-open");
    // Log in / Register, or the account once signed in.
    const chip = header.querySelector(".buyer-chip");
    sheet.querySelector("[data-sheet-auth]").innerHTML = chip
      ? `<a href="/account/" class="snav-auth-btn snav-auth-solid">My Account</a>`
      : `<a href="/account/login" class="snav-auth-btn">Sign In</a><a href="/account/register" class="snav-auth-btn snav-auth-solid">Create Account</a>`;
    sheetBody("livestock");
    sheet.querySelector("[data-sheet-close]").focus();
  }

  // ---------- set up ----------
  function init() {
    const slot = document.querySelector("[data-site-nav]:not([data-ready])");
    if (!slot) return false;
    slot.dataset.ready = "1";
    header = slot.closest("nav") || document.getElementById("page-topnav");
    header.classList.add("has-site-nav");
    // The storefront look (css/storefront.css): light header with a thin
    // announcement bar and a utility row above it.
    document.body.classList.add("sf");
    addTopBar(header);
    blendHeader(header);
    const here = location.pathname.replace(/\/index(\.html)?$/, "/");
    const hereDept = new URLSearchParams(location.search).get("dept") || "";
    slot.innerHTML = `
      <a class="snav-tab snav-link ${here === "/" ? "is-here" : ""}" href="/">Home</a>
      <button type="button" class="snav-tab" data-nav-tab="livestock" aria-haspopup="true" aria-expanded="false">Livestock <span class="snav-caret" aria-hidden="true">▾</span></button>
      ${DEPTS.map(([k, name]) => `<button type="button" class="snav-tab ${here.startsWith("/feed") && hereDept === k ? "is-here" : ""}" data-nav-tab="${k}" aria-haspopup="true" aria-expanded="false">${name} <span class="snav-caret" aria-hidden="true">▾</span></button>`).join("")}`;
    panel = document.createElement("div");
    panel.className = "snav-panel";
    panel.hidden = true;
    header.appendChild(panel);

    // ☰ for phones, at the end of the bar
    const burger = document.createElement("button");
    burger.type = "button";
    burger.className = "snav-burger";
    burger.setAttribute("aria-label", "Open menu");
    burger.innerHTML = `<span></span><span></span><span></span>`;
    const authBox = header.querySelector(".header-auth, .header-auth-acc");
    if (authBox && authBox.parentElement === slot.parentElement) authBox.after(burger);
    else if (authBox) authBox.appendChild(burger);
    else slot.after(burger);
    burger.addEventListener("click", openSheet);
    buildSheet();

    addSearchAndAccount(authBox);

    const hoverable = window.matchMedia("(hover: hover) and (pointer: fine)");
    slot.querySelectorAll("[data-nav-tab]").forEach((btn) => {
      btn.addEventListener("click", () => (openTab === btn.dataset.navTab ? closeAll() : showPanel(btn.dataset.navTab)));
      btn.addEventListener("mouseenter", () => {
        if (!hoverable.matches) return;
        clearTimeout(hoverTimer);
        hoverTimer = setTimeout(() => { if (openTab !== btn.dataset.navTab) showPanel(btn.dataset.navTab); }, 120);
      });
    });
    const leave = () => { if (!hoverable.matches) return; clearTimeout(hoverTimer); hoverTimer = setTimeout(closeAll, 260); };
    const stay = () => clearTimeout(hoverTimer);
    slot.addEventListener("mouseleave", leave);
    panel.addEventListener("mouseleave", leave);
    panel.addEventListener("mouseenter", stay);
    slot.addEventListener("mouseenter", stay);

    panel.addEventListener("click", (e) => {
      const pick = e.target.closest("a[data-animal]");
      if (pick && typeof window.siteNavPick === "function") {
        e.preventDefault();
        goLivestock(pick.dataset.animal, pick.dataset.purpose || null);
      }
    });
    document.addEventListener("click", (e) => {
      if (openTab && !e.composedPath().some((el) => el === panel || el === slot)) closeAll();
    });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeAll(); });
    return true;
  }

  // Over a hero or photo banner the header is see-through, so it blends into
  // the picture; once the page scrolls it turns solid.
  function blendHeader(header) {
    if (!header || header.dataset.blend) return;
    header.dataset.blend = "1";
    const hasHero = () => Boolean(document.querySelector(".hero-x, .page-hero.is-bleed, .page-band"));
    const update = () => {
      const over = hasHero();
      header.classList.toggle("sf-over", over);
      header.classList.toggle("is-top", over && window.scrollY < 12);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    setTimeout(update, 600);
  }

  // Above the header: a thin announcement bar and a row of small links.
  function addTopBar(header) {
    if (document.querySelector(".sf-topbar") || !header) return;
    const bar = document.createElement("div");
    bar.className = "sf-topbar";
    bar.innerHTML = `
      <div class="sf-util">
        <span class="sf-util-left"><span>Zambia</span><span>Kwacha (K)</span></span>
        <span class="sf-util-right"><a href="/contact">Help</a><a href="/seller/register">Sell on Frontier</a><a href="/account/" data-sf-account>Sign In</a></span>
      </div>`;
    header.before(bar);
    // Signed in (buyer.js puts the account chip in the header): "My Account".
    const link = bar.querySelector("[data-sf-account]");
    const sync = () => { link.textContent = header.querySelector(".buyer-chip") ? "My Account" : "Sign In"; };
    sync();
    new MutationObserver(sync).observe(header, { childList: true, subtree: true });
  }

  // Phones: Log in / Register become one person icon with a small menu, and
  // pages without a search box get one in the bar (it searches on the home page).
  function addSearchAndAccount(authBox) {
    const homeSearch = header.querySelector("#search-input");
    if (homeSearch) {
      const full = homeSearch.placeholder;
      const phone = window.matchMedia("(max-width: 1023px)");
      const fit = () => { homeSearch.placeholder = phone.matches ? "Search" : full; };
      fit();
      phone.addEventListener("change", fit);
    }
    if (!header.querySelector("#site-search") && authBox) {
      const form = document.createElement("form");
      form.className = "snav-barsearch";
      form.action = "/";
      form.setAttribute("role", "search");
      form.innerHTML = `<span aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg></span><input name="q" type="search" placeholder="Search" aria-label="Search livestock, feed, provinces" maxlength="100" enterkeyhint="search">`;
      form.addEventListener("submit", (e) => { if (!form.q.value.trim()) e.preventDefault(); });
      authBox.before(form);
    }
    if (!authBox || !authBox.querySelector("#login-link, .header-login-link")) return;
    const wrap = document.createElement("div");
    wrap.className = "snav-acct";
    wrap.innerHTML = `
      <button type="button" class="snav-acct-btn" aria-label="Log in or register: buyers, sellers, transport providers" aria-haspopup="true" aria-expanded="false">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5"/></svg>
      </button>
      <div class="snav-acct-menu" hidden>
        ${[
          ["Buyer", "/account/login", "/account/register"],
          ["Seller", "/seller/login", "/seller/register"],
          ["Transport provider", "/transport/login", "/transport/register"],
        ].map(([who, login, register]) => `<p class="snav-acct-line">${who} <a href="${login}">log in</a>/<a href="${register}">register</a></p>`).join("")}
      </div>`;
    authBox.appendChild(wrap);
    const btn = wrap.querySelector("button"), menu = wrap.querySelector(".snav-acct-menu");
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      menu.hidden = !menu.hidden;
      btn.setAttribute("aria-expanded", String(!menu.hidden));
    });
    document.addEventListener("click", (e) => { if (!wrap.contains(e.target)) { menu.hidden = true; btn.setAttribute("aria-expanded", "false"); } });
    // Signed in: the account chip replaces it.
    const sync = () => wrap.classList.toggle("is-signed-in", Boolean(authBox.querySelector(".buyer-chip")));
    sync();
    new MutationObserver(sync).observe(authBox, { childList: true });
  }

  // Some pages (the account pages) draw their header after loading.
  document.addEventListener("DOMContentLoaded", () => {
    // Public pages with the storefront look but a header of their own
    // (sign in, register...): the same light theme and top bar.
    if (document.querySelector('link[href="/css/storefront.css"]')) {
      document.body.classList.add("sf");
      addTopBar(document.getElementById("page-topnav"));
      blendHeader(document.getElementById("page-topnav"));
    }
    if (init()) return;
    const watch = new MutationObserver(() => { if (init()) watch.disconnect(); });
    watch.observe(document.body, { childList: true, subtree: true });
  });
})();
