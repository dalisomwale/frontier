# Frontier Marketplace v2

An admin-managed livestock discovery and inquiry platform for **Frontier Farms & Consult Ltd**.

Visitors **browse → filter → view livestock → inquire**, with no account needed. Every inquiry is saved to the database and emailed to the marketplace team. Administrators manage livestock, photos, animals, production purposes, breeds and inquiries from a secure dashboard.

Farmers can also **register as sellers** (header → Register). Frontier approves each account, then reviews every listing a seller submits before it goes live. Customer inquiries still come to Frontier first; the team passes them on to the seller without the customer's contact details.

---

## What changed from v1

| v1 | v2 |
|---|---|
| Public registration, login, profiles, seller & user dashboards | Replaced by **seller accounts** that Frontier approves, with listing review. Buyers need no account. |
| Anyone could create listings ("Sell") | Admins create listings, and approved sellers submit them. **Only admins** publish. |
| Buy and Message buttons, real-time chat (Socket.IO) | **One "Inquire" button** → inquiry form → database + email |
| Species filter (Cattle, Goats, Sheep…) with free-text breed/location and price/weight/health filters | **Cascading dropdowns:** Animal Category → Production Purpose → Breed → Province (Zambia's 10 provinces). Price, weight and health filters removed. |
| Hero: generic pasture slideshow | Photographic hero of **real African cattle photography** (Zambia, Kenya, Nigeria, Senegal, Mauritania) |
| Tailwind compiled in the browser from the Play CDN | **Prebuilt Tailwind file**: same classes and look, faster, no third-party script |

The visual design (blue/navy brand, header, photo hero with the white filter card, card grid, gallery, navy admin sidebar, mobile bottom tabs) is kept.

---

## Tech stack

- **Frontend:** HTML, Tailwind CSS v3 (prebuilt), vanilla JavaScript
- **Backend:** Node.js 18+, Express 4
- **Database:** MySQL 8+ (MariaDB 10.5+ also works)
- **Packages:** bcrypt (password hashing), express-session + express-mysql-session (admin sessions stored in MySQL), helmet (security headers), express-rate-limit, multer + sharp (photo upload & WebP optimisation), nodemailer (inquiry emails), mysql2, dotenv

---

## Quick start (local)

```bash
npm install
cp .env.example .env          # then edit .env (database, SMTP, SESSION_SECRET)
npm run db:setup              # creates tables + seeds animals, purposes & breeds
npm run create-admin          # create your administrator login
npm run test-email            # optional: confirms SMTP works
npm run dev                   # http://localhost:3000
```

- Public site: `http://localhost:3000`
- Admin: `http://localhost:3000/admin/` (redirects to the login page)

There is **no demo data**. The database starts with the animal / purpose / breed reference list only. Add livestock from the admin dashboard; until then the site shows empty states.

---

## Upgrading the live VPS from v1

The current production setup (InterServer VPS, PM2 process `Frontier`, Nginx, domain `marketplace.frontierfc.co.zm`) keeps working the same way.

1. **Back up the database first:**
   ```bash
   mysqldump -u frontier_user -p frontier_marketplace > ~/frontier-v1-backup-$(date +%F).sql
   ```
2. **Replace the code.** Extract this project over the old one (or `git pull` once it's committed). Keep the existing `.env` and `public/uploads/` folder.
3. **Install dependencies:**
   ```bash
   npm ci --omit=dev
   ```
4. **Add the new settings to `.env`.** Compare with `.env.example`. The new keys are `APP_URL`, `TRUST_PROXY`, `APP_TIMEZONE`, the `SMTP_*` settings, `MAIL_FROM` and `INQUIRY_NOTIFY_EMAILS`. In production `SESSION_SECRET` must be at least 32 characters, or the app refuses to start.
5. **Migrate the database:**
   ```bash
   npm run db:setup
   ```
   This **renames** the v1 tables (`users`, `listings`, `listing_media`, `listing_documents`, `messages`, `inquiries`, `favorites`, `reports`) to `legacy_v1_*`, so nothing is dropped. It then creates the v2 tables and seeds the reference list (5 animals, 15 production purposes, 65 breeds). Existing **admin** accounts are copied into `admins` with their current passwords. Safe to run again on later deploys. Databases set up before animal categories existed are upgraded in place: the existing Dairy / Beef / Dual-Purpose become Cattle's purposes (listings, breeds and inquiries are kept) and the other animals are added.
6. **Create an admin** if you don't already have one, or to reset a password:
   ```bash
   npm run create-admin
   ```
7. **Allow photo uploads through Nginx.** Nginx rejects request bodies over 1 MB by default, which blocks multi-photo uploads. In the site's `server { }` block:
   ```nginx
   client_max_body_size 60M;

   location / {
       proxy_pass http://127.0.0.1:3000;
       proxy_set_header Host $host;
       proxy_set_header X-Real-IP $remote_addr;
       proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
       proxy_set_header X-Forwarded-Proto $scheme;
   }
   ```
   `X-Forwarded-Proto` is needed for the secure admin cookie to work behind HTTPS. Then run `sudo nginx -t && sudo systemctl reload nginx`.
8. **Check email, then restart:**
   ```bash
   npm run test-email
   pm2 restart Frontier
   ```
9. Visit the site, sign in at `/admin/`, add a listing, publish it, and send a test inquiry from the public page.

Once you're happy with v2, you can drop the `legacy_v1_*` tables. v1 listing photos remain in `public/uploads/livestock/` and are not used by v2.

---

## Email notifications

Every inquiry is saved to the database **first**, then emailed to everyone in `INQUIRY_NOTIFY_EMAILS` (default: `mpimpa.miyoba@gmail.com, dalisomwale003@gmail.com`).

The email contains the livestock title, category (animal · purpose, e.g. *Goats · Meat*), breed, the customer's name, phone, email and message, the date, and a button linking straight to the inquiry in the dashboard. *Reply-To* is set to the customer, so replying goes to them.

**Gmail:** turn on 2-Step Verification on the sending account, create an **App Password** (Google Account → Security → App passwords), and use it as `SMTP_PASS`. Any other SMTP provider works too; set `SMTP_HOST`, `SMTP_PORT` and `SMTP_SECURE` accordingly.

**Checking it works:**
- When the app starts, its log says `Inquiry emails: ON - via smtp.gmail.com…` or `Inquiry emails: OFF - <what's missing>` (`pm2 logs Frontier --lines 20`).
- `npm run test-email` prints the settings it found (never the password), signs in, and sends a test notification, with a plain-language explanation if anything fails.
- The admin **Dashboard** shows whether inquiry emails are on, with **Send test email** and **Resend failed** buttons.

**If sending fails** (missing settings, wrong password, blocked port), the visitor still gets a success message, because the inquiry is safely stored. The inquiry is marked *Email failed* with the reason, and once the settings are fixed, **Resend failed** on the dashboard (or **Resend email** on one inquiry) sends them.

SMTP credentials are only read on the server from `.env`. Nothing about email reaches the browser.

### Every email the marketplace sends

All emails use the website's green and yellow-lime design. Customer and
seller emails are signed "The Frontier Marketplace team", end with
Frontier's contact details (`SUPPORT_PHONE`) and carry `REPLY_TO_EMAIL` as
Reply-To, so people can simply answer them. The wording lives in
`server/lib/emails.js`; the design in `server/services/mailer.js`
(`renderEmail`). Sending never blocks or undoes the action that triggered it.

| To | Email | When |
|---|---|---|
| Customer | We've received your inquiry (auto-reply) | Contact Seller |
| Customer | A reply to your inquiry | Admin replies in Inquiries |
| Customer | Order received, with what happens next | Buy Now |
| Customer | Payment received | Website mobile money payment succeeds |
| Customer | Your payment didn't go through (with a "try again" link to /pay.html) | Website payment failed and still unpaid 30 min after the order; once |
| Customer | Order confirmed / payment received / completed (thank you) / cancelled (refund note if paid) / message | Admin changes the order or writes a message |
| Seller | Welcome, we're reviewing your account | Registration |
| Seller | Account approved / not approved | Admin review |
| Seller | We've received your listing (or changes) | Seller adds or edits a listing |
| Seller | Listing live / changes needed | Admin review |
| Seller | Listing taken off / back on the website | Admin changes the listing status |
| Seller | Listing removed | Admin deletes it |
| Seller | New order (no buyer details), order completed, order cancelled | Admin confirms, completes or cancels |
| Seller | Sold out | An order takes the last animals or bags |
| Seller | Question from Frontier | Admin asks the seller |
| Seller | Reset password, password changed | Forgot password; password changed |
| Seller | Account paused / active again | Admin marks the seller inactive / active |
| Team | New inquiry (Reply-To: the customer), new order, order paid | As they happen |
| Team | Unpaid order | Same moment as the customer's payment reminder |
| Team | New seller, listing to review, seller replied | As they happen |
| Team | Morning summary | `DAILY_SUMMARY_TIME` (default 07:30), only when something needs attention; `DAILY_SUMMARY=off` turns it off |

The payment reminder and morning summary run in the background every few
minutes while the app is running (`server/services/scheduler.js`).

---

## Admin dashboard

| Page | What it does |
|---|---|
| **Dashboard** | Pick a period from the dropdown: last 7, 30 or 90 days. Headline numbers: paid sales, orders, inquiries and average order. Charts: orders by status, most popular listings and how buyers pay. Below that, recent inquiries and recent livestock. Charts use Chart.js, served from `/vendor` (no outside scripts). |
| **Livestock** | **Pending review** lists what sellers have submitted or changed. One status dropdown per listing: Published (for a seller's listing this approves it, marks it verified and emails the seller), Unpublished, or Changes requested with a note the seller sees. Add/edit/delete listings; set each one Published/Unpublished and Verified/Unverified from dropdowns (the publish date is recorded automatically); and upload up to 10 photos (remove, set cover). Animal → Purpose → Breed dropdowns, and a Type list that fits the animal (Bull/Cow…, Buck/Doe…, Hen/Pullet…). Filter by status/animal and search. |
| **Inquiries** | A two-pane inbox: the list on the left shows each customer's full name with the date and time (filter by status or seller, search). The selected inquiry opens with the listing (cover photo, name, seller) at the top and the conversation split in two: a **Customer** chat (replies are emailed to the customer and mark the inquiry *Contacted*) and a **Seller** chat (messages go to the seller's dashboard and email; sellers reply there and never see the customer's name, phone or email). Each side has its own call / WhatsApp / email shortcuts. On narrower screens a Customer / Seller switch shows one chat at a time; on phones the list and the conversation are separate screens.
| **Categories & Purposes** | Add, edit, enable/disable and delete animal categories (Cattle, Goats, Sheep, Pigs, Poultry…) and each animal's production purposes, with photos set in the Add and Edit forms: one **photo** per animal (upload / replace / remove) and up to **8 photos** per production purpose (add, remove, make first), shown on their tiles on the website. New items are added at the end. Disabling hides it and its listings from the website. |
| **Breeds** | Add, edit, enable/disable and delete breeds, each assigned to one animal's production purpose. A breed in use can't be deleted or moved, so the public filter stays accurate. |
| **Sellers** | Sellers who register on the website appear under **Awaiting approval**. Each seller's status dropdown sets Approved (they can then submit listings), Rejected (with a note) or Deactivated. Both send the seller an email. Admins can also add, edit, activate/deactivate and delete the farmers and suppliers whose livestock is listed (name, farm/business, phone, email, province, address, private notes). Each seller's page shows their listings and every inquiry about them, with call/WhatsApp/email shortcuts. Listings pick a seller in the Livestock form; inquiries record the seller and the notification email names them. A seller with listings can't be deleted. Sellers are admin-only: visitors never see them, and every inquiry still comes to Frontier. |

Photos are resized in the browser before upload (good on mobile data). The server then stores an optimised WebP (max 1600px) plus a 640px card thumbnail, typically 100–300 KB instead of several MB.

---

## Seller accounts

| Page | What it does |
|---|---|
| `/seller/register.html` | Name, farm/business, phone, email, province, town and password. The account starts as *awaiting approval* and the admins are emailed. |
| `/seller/login.html`, `forgot.html`, `reset.html` | Sign in; reset a forgotten password by email (link valid for 1 hour, single use). |
| `/seller/` | **My Listings**: add and edit listings, with their status (*In review*, *Changes needed* with Frontier's note, *Live*, *Hidden*). A new listing needs at least one photo, and the description is limited to 50 words. Only Frontier can hide or delete a listing. Any edit takes a live listing off the website until it is approved again. **Messages**: inquiries Frontier has passed on, with a reply box. **Profile**: details and password. |

**Seller passwords** (`public/js/password-rules.js`, used by both the pages and the server): at least 6 characters, no spaces, not a very common password (`123456`, `password`, ...) and not the seller's own phone number or email. No capitals, numbers or symbols are required. The register, reset and change-password fields show live feedback ("4 of 6 characters", "Looks good") and a Show / Hide button. Passwords set before this rule (including ones with spaces) still work. **Keep me signed in** (ticked by default) keeps a seller signed in for 30 days on that device; unticked, the sign-in ends when the browser closes.

Rules enforced by the server (`server/routes/seller.js`, mounted at `/api/seller`):

- Sellers can only see and change their own listings and messages.
- Only approved, active accounts can submit listings; a deactivated seller is signed out.
- Sellers can't set a listing's status, verification or seller. Every submission is unpublished and *pending* until an admin approves it.
- Messages never include the customer's name, phone, email or original message.
- Seller sessions use their own cookie (`frontier.seller`, path `/api/seller`, 7 days) and store (`seller_sessions`), separate from admin sessions. State-changing requests need the `X-Frontier-Seller: 1` header. Register, login and password reset are rate limited.

Emails to sellers (approval, listing approved or changes needed, forwarded inquiries, password reset) use the same SMTP settings and `APP_URL` for links.

The same events also appear in the seller dashboard straight away: a bell with an unread count, a pop-up, and the page refreshing its listings and messages. They are stored in `seller_notifications` and pushed live over Server-Sent Events (`/api/seller/notifications/stream`). Behind Nginx this needs no extra setup: the app sends `X-Accel-Buffering: no` and a heartbeat every 25 seconds.

---

## Prices, cart and checkout

- Listings can have a price in Kwacha, **per head** or **for the lot**. Sellers
  and admins set it in the listing form. With no price the website shows
  "Price on request" and only Contact Seller.
- **Shopping cart.** Priced listings show **Add to cart** and **Buy Now** (Buy
  Now adds the item and goes straight to checkout). The cart icon in the
  header shows the number of items. The cart lives in the buyer's browser
  (listing ids and quantities only); prices and availability always come from
  the server. One cart can hold items from several sellers.
- **Checkout journey:** `/cart.html` (quantities, remove, total) ->
  `/checkout.html` (name, WhatsApp, email; payment method: mobile money) ->
  **Continue to payment** -> `/pay.html?checkout=...` (choose Airtel Money,
  MTN MoMo or Zamtel Kwacha, enter the number, approve the PIN prompt) ->
  Payment received. Old `/buy.html?id=` links put the item in the cart and
  open checkout.
- **Mobile money only.** Card payments are not offered on the marketplace.
- **One payment, one order per item.** Placing the order creates a checkout
  (reference `FMC-1001`, table `checkouts`) and one order per cart line
  (`FM-1451`, `FM-1452`, ... with `orders.checkout_id`), so each seller, Admin >
  Orders and the order emails work per item as before. The buyer pays the
  checkout once; when the payment succeeds every open order in it is marked
  **Paid** and each seller is emailed about their part only. Admin > Orders
  shows "Cart checkout FMC-1001, paid together with FM-1452", and searching
  `FMC-1001` lists all its orders.
- Stock: placing the order takes the quantities off the listings straight away
  (reserved for that buyer); a listing with nothing left comes off the
  website. If another buyer got there first, checkout says so and sends the
  buyer back to the cart. Cancelling an order puts the animals back.
- **Admin > Orders**: New -> Awaiting payment -> Paid -> Completed, or
  Cancelled. Every status change emails the buyer.
- **Emails:** buyer "Order FMC-1001 received" (with a Complete payment
  button) and "Payment received"; team "New order FMC-1001" and "Order
  FMC-1001 paid"; each seller "New order FM-1451" once paid. If the buyer
  hasn't paid after 30 minutes they get one reminder with a link back to the
  payment page, and the team is told.
- **Payments (Lenco):** with `LENCO_SECRET_KEY` set, the payment page sends the
  PIN prompt and waits; Lenco also confirms by webhook at
  `/api/payments/lenco/webhook` (references `FMC-1001-1` for checkouts,
  `FM-1042-1` for older single orders). Up to 5 attempts; never marked paid
  for less than the amount due. Without a key, the order is placed and the
  team arranges payment. Sandbox test numbers: Airtel 0971111111 approves,
  0972222222 fails.
- **Lipila (mobile money):** with `LIPILA_API_KEY` in `.env`, Lipila takes
  over from Lenco for cart checkouts. At checkout the buyer picks Airtel
  Money, MTN MoMo or Zamtel Kwacha and enters the number (filled in from their
  WhatsApp number). **Pay** places the order and sends the PIN prompt through
  Lipila (`POST /collections/mobile-money`, reference `FMC-1001-1`, number as
  `260...`, ZMW). The buyer stays on our "Check your phone" page, which asks
  Lipila (`GET /collections/check-status`) every few seconds and shows
  Payment received. Lipila also calls `/api/payments/lipila/callback`; that
  call is never trusted on its own, it only triggers a status check. Open
  payments are re-checked every 5 minutes. Failed or no prompt: send again or
  change the number (a new reference each time). Orders are marked paid only
  when Lipila confirms the full amount.
  - Live by default (`blz.lipila.io`): payments are real. `LIPILA_ENV=sandbox`
    switches to Lipila's test system (`api.lipila.dev`, needs a test key),
    where 0977000001 succeeds, 0977000002 fails and 0977000003 stays pending.
  - Money collected goes to Frontier's Lipila wallet; payouts are set up in
    the Lipila dashboard, not in this code.
  - **Visa / Mastercard** (`LIPILA_CARDS=on`, once Lipila enables cards for
    the account): the buyer gives an address and town, goes to Lipila's card
    page (`POST /collections/card`), and returns to `/pay/return/<id>/<token>`,
    where the payment is checked with Lipila before anything is marked paid.
    A declined card can be tried again, or the buyer switches to mobile money.

## Transport (Include transport at checkout)

At checkout the buyer chooses **Self-collection** (the existing flow, unchanged) or
**Include transport**. With transport they give the province, district, address,
who receives it and the exact point on a map. The server then, for each seller in
the cart (one journey per pickup point, never combined):

1. takes the seller's pickup point (sellers set it in their profile; Frontier's own
   stock uses Frontier's pickup point, Admin > Transport pricing);
2. gets the **road** distance from the routing service (`ROUTING_PROVIDER` in .env);
3. prices it with the active band for that distance (base fee + price per km);
4. checks that at least one approved provider could take it right now.

The buyer sees products, transport and the total before paying. Everything is
worked out again on the server when the order is placed; nothing the browser
sends about fees is used. Each order's total stays the product price; the
checkout's amount to pay adds the transport fees (`checkouts.transport_total`,
`transport_bookings.fee`).

**After payment.** Bookings go to providers only once the payment is confirmed
by Lipila / Lenco's status check, or when the team marks every order of the cart
Paid. Eligible providers are approved and active, available, have coverage
switched on (set by Frontier only) that includes both the pickup and the
destination by road from their operating location, and have a free active
vehicle that can carry the load. Requests not accepted within the acceptance
window are emailed to the team; nothing is cancelled automatically.

**The delivery.** One provider accepts with one of their vehicles (row locks stop
two providers or two deliveries taking the same booking or vehicle). The seller
and the provider each record the collection on their own (photos, quantities,
livestock IDs, discrepancies; never overwritten), the seller confirms, the
provider starts and their phone shares its GPS position, arrives, and records the
delivery with photos. The buyer checks the goods and confirms with their own
photos, or reports a problem (the team resolves it: delivered or refund). On
confirmation the orders are marked delivered, received and handed over, so the
seller's payout continues in Admin > Payouts. The buyer then rates the provider
and Frontier; self-collection buyers rate Frontier once they've confirmed receipt.

Status changes only happen through `server/lib/transport/core.js` (`transition()`),
which refuses skipped steps, and every change is in `transport_events`.

| Who | Where |
|---|---|
| Buyer | Checkout; My orders > order > Delivery (tracking, confirm, report, rate) |
| Seller | Profile > Pickup point; Orders > order > Transport (ready, handover, confirm) |
| Transport provider | `/transport/` (register, vehicles, requests, deliveries, GPS, ratings) |
| Frontier | Admin > Transport: Deliveries (incl. live map), Transport providers, Pricing & settings; Admin > Feedback |

Code: `server/lib/transport/` (core, pricing, matching, bookings, views, notify,
jobs), `server/routes/transport.js` (providers), `server/routes/admin/transport.js`,
`public/js/transport-ui.js`, `public/js/transport.js`, `public/transport/`.
Provider and vehicle papers are stored privately in `storage/transport/`
(not under `public/`): back that folder up with the uploads.

## Livestock and feed

- **Browse Categories** in the header has two groups. **Livestock**: Cattle,
  Goats, Sheep, Pigs, Poultry, Pets, each opening its production purposes.
  **Feed**: Pig, Poultry, Dairy, Beef, Fish, Duck, Goat and Sheep feed, each
  opening its feed stages (e.g. Pig Feed: Creep & Starter, Weaner, Grower,
  Finisher, Sow & Lactation, Boar).
- The homepage has a **Browse Feed** section ("Select a livestock feed type
  for more information"). A feed type opens /feed.html?type=..., with stage
  chips, a province filter and the feed listings.
- Feed types are stored as animals with `kind = 'feed'`, and their stages as
  categories, so feed listings use the same listing form, photos, prices, Buy
  Now and orders. Feed is counted and priced in bags, and has no breed, type
  or age. Feed listings don't appear in the livestock grid; search covers both.
- Manage both in **Admin > Categories & Purposes**, with the Livestock / Feed
  switch at the top (add, rename, hide, photos, stages).
- `npm run db:setup` adds the feed types, stages and Pets once (new install,
  or the first upgrade to feed). Later edits in the admin are kept.

## Public filtering

The homepage filter cascades, and every option comes from the database:

**Search:** the header search box matches every word typed against listing titles, descriptions, types, provinces, animals, purposes and breeds (`GET /api/livestock?q=`), shows the top matches as you type, and Enter shows all results in the listings.

**Animal Category → Production Purpose → Breed → Province**

- No dropdown offers an "All …" option; each shows a prompt (e.g. *Select breed*) until something is picked, and **Clear all filters** resets them.
- Production Purpose stays locked until an animal is chosen, then lists only that animal's purposes. Breed stays locked until a purpose is chosen, then lists only that purpose's breeds (e.g. Goats → Meat → Boer, Kalahari Red, Savanna; Poultry → Layers → Lohmann Brown, ISA Brown, Hy-Line Brown). Visitors never see a breed that doesn't belong to their choices. The exception is **Dual-Purpose**: since dual-purpose stock can be any breed of its animal, its Breed list shows all of that animal's breeds, grouped by purpose (Dual-Purpose's own first), and admins can list e.g. a dual-purpose Jersey.

| Animal | Production purposes |
|---|---|
| Cattle | Dairy, Beef, Dual-Purpose |
| Goats | Meat, Dairy, Dual-Purpose |
| Sheep | Meat, Wool, Dual-Purpose |
| Pigs | Meat, Commercial |
| Poultry | Layers, Broilers, Dual-Purpose, Breeding |

**Browse Livestock:** the homepage section is a filter bar over the listings: one row of livestock types (All, Cattle, Goats, Sheep, Pigs, Poultry, Pets; a single swipeable line on phones) and a **Province** filter button on the right with all 10 provinces. The listings title follows the choice (e.g. "Cattle in Lusaka"). Purposes and breeds are still reachable from the header's Browse Categories menu ("Dairy Cattle").

Cattle breeds come from the client's cattle breed reference document. The other animals' breeds are common Zambian / Southern African breeds; review them in Admin → Breeds.
- Province always lists all 10 Zambian provinces (Central, Copperbelt, Eastern, Luapula, Lusaka, Muchinga, Northern, North-Western, Southern, Western), with listing counts for the earlier choices. Admins pick a listing's province from the same list.
- Filtering runs in MySQL with indexed queries and pagination. The browser never downloads the whole table.
- Filter selections are kept in the URL, so filtered results can be shared or bookmarked.

---

## Policies and contact pages

Linked from the footer on every public page (required for the payment gateway's website review):

| Page | URL |
|---|---|
| Terms of Service | `/terms.html` |
| Privacy Policy | `/privacy.html` |
| Refund Policy | `/refund-policy.html` |
| Return Policy | `/return-policy.html` |
| Cancellation Policy | `/cancellation-policy.html` |
| Contact Us | `/contact.html` |

The company email, phone numbers and office address are in the footer (`renderSiteFooter` in `public/js/main.js`) and on each of these pages. Update both if they change.

## Project structure

```
database/
  schema.sql            v2 tables (admins, animals, categories = production purposes, category_images, breeds, livestock, livestock_images, inquiries)
  seed-taxonomy.sql     5 animals, 15 production purposes, 65 breeds (reference data only)
  setup.js              npm run db:setup - create, migrate from v1, seed
scripts/
  create-admin.js       npm run create-admin
  test-email.js         npm run test-email
test/
  transport-e2e.js      npm run test:transport - providers, vehicles, sizes, checkout with transport, a delivery to the buyer's rating
  uploads-e2e.js        npm run test:uploads - the app's own upload code with a phone's files, many sign-ups at once, failures that must still be answered
  platform-e2e.js       npm run test:platform - listings and review, inquiries, a paid self-collection order to the seller's payout, newsletter, password resets, profiles
                        Both run against a test database (DB_NAME ending in "_test", after npm run db:setup); payments, maps and email are stood in for.
server/
  server.js             Express app, security headers, sessions, rate limits, v1 URL redirects
  db.js                 MySQL pool
  lib/validate.js       input validation helpers
  middleware/auth.js    admin-only auth + CSRF header check
  middleware/upload.js  photo upload, validation and WebP conversion (sharp)
  services/mailer.js    inquiry notification email (nodemailer)
  routes/public.js      public livestock, animals, purposes and cascading filter API
  routes/inquiries.js   public inquiry submission
  routes/admin/         auth, dashboard, livestock, taxonomy (animals, purposes, breeds), inquiries
public/
  index.html            homepage: hero, filters, animal tiles, listings
  listing.html          livestock details + gallery + Inquire
  admin/                login, dashboard, livestock, inquiries, animals & purposes, breeds
  js/                   main, icons, app-shell, livestock, inquiry, admin
  css/style.css         brand styles (from v1, extended)
  css/tailwind.css      prebuilt Tailwind (generated - see below)
  uploads/livestock/    listing photos (created at runtime)
  uploads/taxonomy/     animal & production-purpose photos (created at runtime)
src/tailwind.css        Tailwind entry file
```

**After changing Tailwind classes** in any HTML/JS file, rebuild the stylesheet (needs dev dependencies, so run `npm install` without `--omit=dev`):

```bash
npm run build:css
```

---

## API

**Public**

| Method | Endpoint | |
|---|---|---|
| GET | `/api/animals` | Active animal categories with purpose/listing counts |
| GET | `/api/categories?animal_id=` | Active production purposes |
| GET | `/api/livestock/filters?animal_id=&category_id=&breed_id=` | Options for the dependent dropdowns |
| GET | `/api/livestock?animal_id=&category_id=&breed_id=&location=&page=&limit=` | Published listings |
| GET | `/api/livestock/:id` | Listing details + photos |
| POST | `/api/inquiries` | `{ livestock_id, full_name, phone, email, message }` |
| POST | `/api/checkout/quote` | `{ items: [{ id, qty }] }`: prices and availability for the cart |
| POST | `/api/checkout` | `{ items, full_name, phone, email }`: places the order, returns `pay_url` |
| GET | `/api/checkout/:id?token=` | Payment status for the payment page |
| POST | `/api/checkout/:id/payment?token=` | `{ mobile_operator, payment_phone }`: sends the PIN prompt |
| GET | `/api/health` | Health check (app + database) |

**Admin** (session cookie + header `X-Frontier-Admin: 1` on every request)

| Method | Endpoint |
|---|---|
| POST | `/api/admin/auth/login`, `/api/admin/auth/logout` |
| GET | `/api/admin/auth/me` · PATCH `/api/admin/auth/me/password` |
| GET | `/api/admin/dashboard` |
| GET | `/api/admin/dashboard/insights?range=7d\|30d\|90d` |
| GET / POST | `/api/admin/livestock` (POST is multipart with `images[]`) |
| GET / PUT / DELETE | `/api/admin/livestock/:id` · PATCH `/api/admin/livestock/:id/status` |
| GET / POST / PUT / DELETE | `/api/admin/animals[/:id]`, `/api/admin/categories[/:id]`, `/api/admin/breeds[/:id]` |
| POST / DELETE | `/api/admin/animals/:id/photo` (multipart field `image`) |
| POST · DELETE · PUT | `/api/admin/categories/:id/photos` (multipart `images`, up to 8) · `/:id/photos/:photoId` · `/:id/photos/order` `{ order: [ids] }` |
| GET / PATCH / DELETE | `/api/admin/inquiries[/:id]` · POST `/api/admin/inquiries/:id/resend-email` |

---

## Security

- Admin passwords hashed with bcrypt (cost 12). Login timing doesn't reveal whether an email exists.
- Server-side sessions in MySQL: 8-hour idle timeout, regenerated on login, cookie `HttpOnly`, `SameSite=Strict`, scoped to `/api/admin` and `Secure` in production. Sessions survive PM2 restarts.
- Admin API requires a custom header, which blocks cross-site request forgery.
- Every query is parameterised. Inputs are validated server-side, and the same rules run in the browser for instant feedback.
- Uploads are re-encoded with sharp, so only real images are stored and EXIF metadata (including GPS) is stripped.
- Helmet security headers including a Content Security Policy. HSTS in production.
- Rate limits in production: login 10 / 15 min, inquiries 8 / hour per IP, plus a honeypot field against bots.
- Credentials only in `.env` (git-ignored). The app refuses to start in production without a strong `SESSION_SECRET`.

---

## Notes

- **No demo data.** Only the animal / purpose / breed reference list is seeded. Dashboard numbers are live counts.
- **Hero photos** are real photographs from Unsplash (free licence). Credits are kept in `PHOTO-CREDITS.md` (not shown on the site).
- **Terms of Service and Privacy Policy** were rewritten for the inquiry-only model. Have them reviewed before relying on them legally.
