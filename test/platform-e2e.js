#!/usr/bin/env node
// End-to-end check of the marketplace outside transport: a seller's listing from
// submission to review and the public site, inquiries, a self-collection order paid by
// mobile money through handover, the buyer's receipt and the seller's payout, the
// newsletter, password resets by email for buyers, sellers and transport providers,
// and profile changes.
//
//   DB_HOST=127.0.0.1 DB_PORT=3306 DB_USER=... DB_PASSWORD=... DB_NAME=frontier_test npm run test:platform
//
// Runs the real app against a TEST database (its name must end in "_test"; run
// `npm run db:setup` against it first). Lipila is stood in for and emails go to a small
// mail catcher inside this test, so nothing leaves the machine and no money moves.
const path = require("path");
const net = require("net");

if (!/_test$/.test(process.env.DB_NAME || "")) {
  console.error('Refusing to run: DB_NAME must end in "_test" (this test adds and changes data).');
  process.exit(1);
}

// A tiny SMTP server that keeps every message it receives.
const mails = [];
function mailCatcher() {
  return new Promise((resolve) => {
    const srv = net.createServer((sock) => {
      let data = false;
      let buf = "";
      let msg = "";
      sock.write("220 test ESMTP\r\n");
      sock.on("data", (chunk) => {
        buf += chunk.toString("utf8");
        let i;
        while ((i = buf.indexOf("\r\n")) >= 0) {
          const line = buf.slice(0, i);
          buf = buf.slice(i + 2);
          if (data) {
            if (line === ".") {
              data = false;
              mails.push(msg);
              msg = "";
              sock.write("250 OK\r\n");
            } else msg += `${line.startsWith("..") ? line.slice(1) : line}\n`;
            continue;
          }
          const cmd = line.slice(0, 4).toUpperCase();
          if (cmd === "EHLO" || cmd === "HELO") sock.write("250-test\r\n250 SIZE 10000000\r\n");
          else if (cmd === "DATA") { data = true; sock.write("354 go ahead\r\n"); }
          else if (cmd === "QUIT") { sock.write("221 bye\r\n"); sock.end(); }
          else sock.write("250 OK\r\n");
        }
      });
      sock.on("error", () => {});
    });
    srv.listen(0, "127.0.0.1", () => resolve(srv));
  });
}

(async () => {
  const smtp = await mailCatcher();
  Object.assign(process.env, {
    NODE_ENV: "test",
    SESSION_SECRET: process.env.SESSION_SECRET || "test-only-session-secret-0123456789-abcdef",
    APP_URL: "http://localhost",
    LIPILA_API_KEY: "test-key",
    LIPILA_ENV: "sandbox",
    SMTP_HOST: "127.0.0.1",
    SMTP_PORT: String(smtp.address().port),
    SMTP_SECURE: "false",
    SMTP_USER: "",
    SMTP_PASS: "",
    MAIL_FROM: "Frontier Test <test@frontier.test>",
  });
  const root = path.join(__dirname, "..");
  const R = (p) => require(path.join(root, p));
  // Lipila: the PIN prompt goes out, and the status check says it was paid.
  const lipila = R("server/services/lipila.js");
  Object.assign(lipila, {
    enabled: () => true,
    cardsEnabled: () => false,
    collect: async () => ({ status: "pending", identifier: "LIP-1", raw: null }),
    checkStatus: async () => ({ status: "paid", currency: "ZMW", raw: null }),
  });
  const bcrypt = require("bcrypt");
  const sharp = require("sharp");
  const app = R("server/server.js");
  const pool = R("server/db.js");

  let failures = 0;
  const ok = (cond, msg, extra) => {
    if (cond) console.log(`  PASS ${msg}`);
    else {
      failures += 1;
      console.log(`  FAIL ${msg}${extra !== undefined ? ` -> ${JSON.stringify(extra).slice(0, 400)}` : ""}`);
    }
  };
  const client = (base, header) => {
    const jar = new Map();
    return async (method, url, body, { form = false } = {}) => {
      const headers = { [header]: "1", Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; ") };
      let payload;
      if (form) payload = body;
      else if (body !== undefined) {
        headers["Content-Type"] = "application/json";
        payload = JSON.stringify(body);
      }
      const res = await fetch(base + url, { method, headers, body: payload, redirect: "manual" });
      for (const c of res.headers.getSetCookie ? res.headers.getSetCookie() : []) {
        const [pair] = c.split(";");
        const i = pair.indexOf("=");
        jar.set(pair.slice(0, i), pair.slice(i + 1));
      }
      const text = await res.text();
      let data;
      try { data = JSON.parse(text); } catch { data = text; }
      return { status: res.status, body: data };
    };
  };
  const form = (fields, files = []) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.append(k, v);
    for (const [name, buf, file, type] of files) fd.append(name, new Blob([buf], { type }), file);
    return fd;
  };
  const waitForMail = async (to, after) => {
    for (let i = 0; i < 50; i += 1) {
      const m = mails.slice(after).find((x) => x.includes(to));
      if (m) return m;
      await new Promise((r) => setTimeout(r, 100));
    }
    return null;
  };
  // The reset link in an email (quoted-printable soft breaks undone).
  const linkToken = (mail) => {
    const flat = (mail || "").replace(/=\r?\n/g, "").replace(/=3D/g, "=");
    const m = flat.match(/[?&]token=([A-Za-z0-9_-]{16,})/);
    return m ? m[1] : null;
  };

  const server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const q = (sql, p) => pool.query(sql, p).then(([rows]) => rows);
  const stamp = Date.now();
  // Phone numbers sign people in, so each run uses its own (n: 0-9).
  const uphone = (n) => `096${n}${String(stamp).slice(-6)}`;
  const photo = await sharp({ create: { width: 60, height: 40, channels: 3, background: "#6b8e23" } }).png().toBuffer();
  const pic = (name = "p.png") => ["images", photo, name, "image/png"];
  try {
    const pw = await bcrypt.hash("Admin#Pass123", 10);
    await q("INSERT INTO admins (name, email, password_hash) VALUES ('Test Admin', ?, ?)", [`padmin${stamp}@test.zm`, pw]);
    const admin = client(base, "X-Frontier-Admin");
    ok((await admin("POST", "/api/admin/auth/login", { email: `padmin${stamp}@test.zm`, password: "Admin#Pass123" })).status === 200, "admin signs in");

    // ----------------------------------------------------------------- listings
    console.log("A seller's listing: review and the public site");
    const seller = client(base, "X-Frontier-Seller");
    const sreg = await seller("POST", "/api/seller/auth/register", {
      name: "Grace Banda", business_name: "Banda Farm", phone: uphone(1), email: `pgrace${stamp}@test.zm`, province: "Lusaka", address: "Chongwe",
      password: "Green#Pasture7", pickup_district: "Chongwe", pickup_address: "Farm 9", pickup_lat: -15.33, pickup_lng: 28.68,
    });
    ok(sreg.status === 201, "seller registers", sreg.body);
    const [srow] = await q("SELECT id FROM sellers WHERE email = ?", [`pgrace${stamp}@test.zm`]);
    const notYet = await seller("POST", "/api/seller/listings", form({ title: "Too early" }, [pic()]), { form: true });
    ok(notYet.status === 403, "a seller can't list before approval", notYet.body);
    await q("UPDATE sellers SET account_status = 'approved' WHERE id = ?", [srow.id]);
    const tax = await seller("GET", "/api/seller/taxonomy");
    ok(tax.status === 200, "the seller gets the categories", tax.body);
    const [[cat]] = await pool.query("SELECT c.id, (SELECT b.id FROM breeds b WHERE b.category_id = c.id AND b.status = 'active' LIMIT 1) AS breed_id FROM categories c JOIN animals a ON a.id = c.animal_id WHERE a.id = 1 AND c.status = 'active' HAVING breed_id IS NOT NULL LIMIT 1");
    const listing = { title: `Boran heifers ${stamp}`, category_id: cat.id, breed_id: cat.breed_id, age_months: 18, weight_range: "350-500", quantity: 10, price: 5000, price_unit: "head", location: "Lusaka", description: "Healthy, vaccinated heifers." };
    const ranges = await client(base, "X-Frontier-Buyer")("GET", "/api/weight-ranges");
    const wr = ranges.body.data || {};
    ok(ranges.status === 200 && wr.animals[1] === "cattle" && wr.ranges.cattle.some((r) => r.value === "350-500" && r.label === "350 – 500 kg (cows)") && wr.ranges.cattle[wr.ranges.cattle.length - 1].label === "Over 700 kg (bulls, oxen)", "sellers get realistic weight ranges for cattle", wr.ranges && wr.ranges.cattle);
    ok(wr.ranges.poultry[0].label === "Under 0.5 kg (chicks)" && wr.ranges.goat.some((r) => /kids/.test(r.label)), "poultry and goats have their own ranges", { poultry: wr.ranges.poultry, goat: wr.ranges.goat });
    ok(wr.ranges.feed.some((r) => r.value === "50-50" && r.label === "50 kg bag"), "feed is in bag sizes", wr.ranges.feed);
    const { weight_range: _w, ...noWeightListing } = listing;
    const noWeight = await seller("POST", "/api/seller/listings", form(noWeightListing, [pic("cow.png")]), { form: true });
    ok(noWeight.status === 422 && noWeight.body.errors.weight_range, "a listing needs its weight per animal", noWeight.body);
    const badWeight = await seller("POST", "/api/seller/listings", form({ ...listing, weight_range: "500-300" }, [pic("cow.png")]), { form: true });
    ok(badWeight.status === 422 && badWeight.body.errors.weight_range, "the weight must be a valid range", badWeight.body);
    const noPhoto = await seller("POST", "/api/seller/listings", form(listing), { form: true });
    ok(noPhoto.status === 422 && noPhoto.body.errors.images, "a listing needs a photo", noPhoto.body);
    const made = await seller("POST", "/api/seller/listings", form(listing, [pic("cow.png")]), { form: true });
    ok(made.status === 201 && Number(made.body.data.weight_min) === 350 && Number(made.body.data.weight_max) === 500, "the seller adds a listing with a photo and its weight", made.body);
    const lid = made.body.data && made.body.data.id;
    const publicList = async () => JSON.stringify((await client(base, "X-Frontier-Buyer")("GET", "/api/livestock?limit=100")).body);
    ok(!(await publicList()).includes(listing.title), "it isn't on the website before review");
    ok((await client(base, "X-Frontier-Buyer")("GET", `/api/livestock/${lid}`)).status === 404, "and its page isn't open yet");
    const rejectNoNote = await admin("POST", `/api/admin/livestock/${lid}/review`, { action: "reject" });
    ok(rejectNoNote.status === 400, "rejecting needs a note for the seller", rejectNoNote.body);
    const rejected = await admin("POST", `/api/admin/livestock/${lid}/review`, { action: "reject", note: "Please add the age." });
    ok(rejected.status === 200, "admin sends it back with a note", rejected.body);
    const resub = await seller("PUT", `/api/seller/listings/${lid}`, form({ ...listing, age_months: 20 }), { form: true });
    ok(resub.status === 200, "the seller fixes it", resub.body);
    const approved = await admin("POST", `/api/admin/livestock/${lid}/review`, { action: "approve" });
    ok(approved.status === 200, "admin approves it", approved.body);
    ok((await publicList()).includes(listing.title), "it's on the website");
    const page = await client(base, "X-Frontier-Buyer")("GET", `/api/livestock/${lid}`);
    ok(page.status === 200 && page.body.data.images && page.body.data.images.length === 1, "its page shows the photo", page.body);
    ok(Number(page.body.data.weight_min) === 350 && Number(page.body.data.weight_max) === 500, "and the weight per animal", page.body.data);
    const edited = await seller("PUT", `/api/seller/listings/${lid}`, form({ ...listing, age_months: 20, price: 9999, description: "Healthy, vaccinated heifers. Ready now." }), { form: true });
    ok(edited.status === 200 && edited.body.direct && (await publicList()).includes(listing.title), "an edit to an approved listing saves straight away and stays live", edited.body);
    ok(Number(edited.body.data.price) === 9999 && /Ready now/.test(edited.body.data.description), "the seller can change the price of a live listing, no approval needed", edited.body.data);
    const back = await seller("PUT", `/api/seller/listings/${lid}`, form({ ...listing, age_months: 20, price: 5000, description: "Healthy, vaccinated heifers. Ready now." }), { form: true });
    ok(back.status === 200 && Number(back.body.data.price) === 5000 && back.body.data.status === "published", "and change it back, still live", back.body.data);
    const filters = await client(base, "X-Frontier-Buyer")("GET", "/api/livestock/filters");
    ok(filters.status === 200, "the website's filters load", filters.body);

    // ---------------------------------------------------------------- inquiries
    console.log("Inquiries");
    const guest = client(base, "X-Frontier-Buyer");
    const inqBad = await guest("POST", "/api/inquiries", { livestock_id: lid });
    ok(inqBad.status === 422, "an inquiry needs the person's details", inqBad.body);
    const inq = await guest("POST", "/api/inquiries", { livestock_id: lid, full_name: "Peter Mwale", name: "Peter Mwale", phone: "0977123456", email: `peter${stamp}@test.zm`, message: "Are they in calf?", quantity: 2, province: "Lusaka" });
    ok(inq.status === 201 || inq.status === 200, "a visitor sends an inquiry", inq.body);
    const inqList = await admin("GET", "/api/admin/inquiries");
    ok(inqList.status === 200 && JSON.stringify(inqList.body).includes("Peter Mwale"), "admin sees the inquiry", inqList.body);
    const bot = await guest("POST", "/api/inquiries", { livestock_id: lid, full_name: "Bot", phone: "0977000000", message: "spam", website: "http://spam" });
    ok(bot.status < 500 && !JSON.stringify((await admin("GET", "/api/admin/inquiries")).body).includes('"Bot"'), "a spam bot's inquiry is quietly dropped", bot.body);

    // -------------------------------------------- a self-collection order, paid
    console.log("A self-collection order: payment, handover, receipt and payout");
    const buyer = client(base, "X-Frontier-Buyer");
    const breg = await buyer("POST", "/api/buyer/auth/register", { full_name: "Mary Mwale", email: `pmary${stamp}@test.zm`, phone: uphone(2), password: "Blue#River42", accept_terms: true });
    ok(breg.status === 201, "buyer registers", breg.body);
    const phoneIn = await client(base, "X-Frontier-Buyer")("POST", "/api/buyer/auth/login", { phone: `+260 ${uphone(2).slice(1)}`, password: "Blue#River42" });
    ok(phoneIn.status === 200, "the buyer signs in with their phone number (any format)", phoneIn.body);
    ok((await client(base, "X-Frontier-Buyer")("POST", "/api/buyer/auth/login", { phone: uphone(2), password: "Wrong#Pass1" })).status === 401, "a wrong password with the phone number is refused");
    const twicePhone = await client(base, "X-Frontier-Buyer")("POST", "/api/buyer/auth/register", { full_name: "Copy", email: `pcopy${stamp}@test.zm`, phone: uphone(2), password: "Blue#River42", accept_terms: true });
    ok(twicePhone.status === 422 && twicePhone.body.errors.phone, "one buyer account per phone number", twicePhone.body);
    const items = [{ id: lid, qty: 3 }];
    const quote = await buyer("POST", "/api/checkout/quote", { items });
    ok(quote.status === 200 && Number(quote.body.data.total) === 15000, "the cart is priced from the server (3 × K 5,000)", quote.body);
    const tooMany = await buyer("POST", "/api/checkout/quote", { items: [{ id: lid, qty: 999 }] });
    ok(tooMany.status === 200 && tooMany.body.data.items[0].quantity <= 10, "a cart can't hold more than is available", tooMany.body);
    const pay = { items, accept_terms: true, payment_method: "mobile_money", mobile_operator: "airtel", payment_phone: "0971234567", delivery_option: "collect" };
    const noTerms = await buyer("POST", "/api/checkout", { ...pay, accept_terms: false });
    ok(noTerms.status === 422 && noTerms.body.errors.accept_terms, "the terms must be accepted", noTerms.body);
    const zamtel = await buyer("POST", "/api/checkout", { ...pay, mobile_operator: "zamtel" });
    ok(zamtel.status === 422, "Zamtel isn't offered", zamtel.body);
    const wrongNet = await buyer("POST", "/api/checkout", { ...pay, mobile_operator: "mtn" });
    ok(wrongNet.status === 422 && wrongNet.body.errors.payment_phone, "an Airtel number with MTN chosen is caught", wrongNet.body);
    const placed = await buyer("POST", "/api/checkout", pay);
    ok(placed.status === 201, "the buyer places the order", placed.body);
    const cid = placed.body.data.id;
    const checkout = R("server/lib/checkout.js");
    await checkout.refreshLipila({ ...(await checkout.load(cid)), payment_checked_at: null });
    const paid = await buyer("GET", `/api/checkout/${cid}?token=${placed.body.data.token}`);
    ok(paid.status === 200 && paid.body.data.status === "paid", "the payment is confirmed", paid.body);
    const [stock] = await q("SELECT quantity FROM livestock WHERE id = ?", [lid]);
    ok(Number(stock.quantity) === 7, "the stock goes down by 3", stock);
    const [ord] = await q("SELECT id, status FROM orders WHERE checkout_id = ?", [cid]);
    ok(ord && ord.status === "paid", "the order is paid", ord);
    ok(JSON.stringify((await buyer("GET", "/api/buyer/orders")).body).includes(String(ord.id)), "the buyer sees it in My Orders");
    ok(JSON.stringify((await seller("GET", "/api/seller/orders")).body).includes(String(ord.id)), "the seller sees it in Orders");
    const earlyConfirm = await buyer("POST", `/api/buyer/orders/${ord.id}/confirm`, form({ method: "collected", agree: "1" }, [pic()]), { form: true });
    ok(earlyConfirm.status === 409, "the buyer can't confirm before the seller hands it over", earlyConfirm.body);
    ok((await buyer("POST", `/api/buyer/orders/${ord.id}/review`, { stars: 5 })).status === 400, "the seller can't be reviewed before the buyer has the order");
    const sentNoPhoto = await seller("POST", `/api/seller/orders/${ord.id}/sent`, form({ method: "collected" }), { form: true });
    ok(sentNoPhoto.status === 422, "the seller's handover needs a photo", sentNoPhoto.body);
    const sent = await seller("POST", `/api/seller/orders/${ord.id}/sent`, form({ method: "collected", note: "Collected at the farm" }, [pic()]), { form: true });
    ok(sent.status === 200, "the seller records that the buyer collected it", sent.body);
    const earlyHand = await seller("POST", `/api/seller/orders/${ord.id}/handover`, {});
    ok(earlyHand.status === 409, "the seller can't close it before the buyer confirms", earlyHand.body);
    const got = await buyer("POST", `/api/buyer/orders/${ord.id}/confirm`, form({ method: "collected", agree: "1", note: "All 3 in good health" }, [pic()]), { form: true });
    ok(got.status === 200, "the buyer confirms they received it", got.body);
    const canReview = (await buyer("GET", `/api/buyer/orders/${ord.id}`)).body.data.seller_review;
    ok(canReview && canReview.can === true, "then they can review the seller", canReview);
    ok((await buyer("POST", `/api/buyer/orders/${ord.id}/review`, { stars: 9 })).status === 400, "stars are 1 to 5");
    const rev = await buyer("POST", `/api/buyer/orders/${ord.id}/review`, { stars: 4, comment: "Healthy animals, easy collection" });
    ok(rev.status === 200, "the buyer reviews the seller", rev.body);
    ok((await buyer("POST", `/api/buyer/orders/${ord.id}/review`, { stars: 5 })).status === 400, "once per order");
    const pubRev = await guest("GET", `/api/livestock/${lid}/reviews`);
    ok(pubRev.status === 200 && pubRev.body.data.count >= 1 && pubRev.body.data.reviews[0].name === "Mary" && pubRev.body.data.reviews[0].stars === 4, "the review shows on the seller's listings, first name only", pubRev.body);
    const hand = await seller("POST", `/api/seller/orders/${ord.id}/handover`, {});
    ok(hand.status === 200, "the seller marks it handed over", hand.body);
    const owed = await admin("GET", "/api/admin/payouts");
    ok(owed.status === 200 && (owed.body.data || []).some((r) => Number(r.seller_id || r.id) === Number(srow.id)), "the seller is on the admin's list to pay", owed.body);
    const payNoProof = await admin("POST", `/api/admin/payouts/sellers/${srow.id}/pay`, form({ order_ids: String(ord.id) }), { form: true });
    ok(payNoProof.status === 422, "paying the seller needs proof of payment", payNoProof.body);
    const paidOut = await admin("POST", `/api/admin/payouts/sellers/${srow.id}/pay`, form({ order_ids: String(ord.id), reference: "BANK-123" }, [["images", photo, "proof.png", "image/png"]]), { form: true });
    ok(paidOut.status === 200, "admin pays the seller with proof", paidOut.body);
    const [doneOrd] = await q("SELECT status FROM orders WHERE id = ?", [ord.id]);
    ok(doneOrd.status === "completed", "the order is completed", doneOrd);
    const tx = await admin("GET", "/api/admin/transactions");
    ok(tx.status === 200 && JSON.stringify(tx.body).includes(placed.body.data.reference), "the payment is in Transactions", tx.body);
    const dash = await admin("GET", "/api/admin/dashboard");
    ok(dash.status === 200, "the admin dashboard loads", dash.body);
    const sumS = await seller("GET", "/api/seller/summary");
    ok(sumS.status === 200, "the seller's dashboard loads", sumS.body);
    const rateShop = await buyer("POST", `/api/buyer/checkouts/${cid}/rating`, { stars: 5, feedback: "Smooth" });
    ok(rateShop.status === 200 || rateShop.status === 201, "the buyer rates Frontier", rateShop.body);

    // --------------------------------------------------------------- newsletter
    console.log("Newsletter");
    const nlBad = await guest("POST", "/api/newsletter/subscribe", { email: "not-an-email" });
    ok(nlBad.status === 422 || nlBad.status === 400, "a bad email is refused", nlBad.body);
    const nl = await guest("POST", "/api/newsletter/subscribe", { email: `news${stamp}@test.zm` });
    ok(nl.status === 200 || nl.status === 201, "a visitor subscribes", nl.body);
    const [sub] = await q("SELECT * FROM newsletter_subscribers WHERE email = ?", [`news${stamp}@test.zm`]);
    ok(sub, "the subscriber is saved", sub);
    const subToken = sub && (sub.token || sub.unsubscribe_token);
    const st = await guest("GET", `/api/newsletter/status?token=${subToken}`);
    ok(st.status === 200, "the unsubscribe link opens", st.body);
    const un = await guest("POST", "/api/newsletter/unsubscribe", { token: subToken });
    ok(un.status === 200, "they unsubscribe", un.body);
    const re = await guest("POST", "/api/newsletter/resubscribe", { token: subToken });
    ok(re.status === 200, "and can subscribe again", re.body);
    ok(JSON.stringify((await admin("GET", "/api/admin/newsletter/subscribers")).body).includes(`news${stamp}`), "admin sees the subscriber");

    // ---------------------------------------------------------- password resets
    console.log("Password resets by email");
    const resets = [
      ["buyer", "X-Frontier-Buyer", "/api/buyer/auth", `pmary${stamp}@test.zm`],
      ["seller", "X-Frontier-Seller", "/api/seller/auth", `pgrace${stamp}@test.zm`],
    ];
    const tpw = await bcrypt.hash("Truck#Pass123", 10);
    await q("INSERT INTO transport_providers (kind, name, phone, email, province, district, address, password_hash, status, is_active) VALUES ('individual', 'Reset Driver', '0977333555', ?, 'Lusaka', 'Lusaka', 'Plot 1', ?, 'approved', 1)", [`preset${stamp}@test.zm`, tpw]);
    resets.push(["transport provider", "X-Frontier-Transport", "/api/transport/auth", `preset${stamp}@test.zm`]);
    for (const [who, header, auth, email] of resets) {
      const c = client(base, header);
      const before = mails.length;
      const unknown = await c("POST", `${auth}/forgot`, { email: `nobody${stamp}@test.zm` });
      ok(unknown.status === 200, `${who}: an unknown email gets the same answer (no hint who has an account)`, unknown.body);
      const f = await c("POST", `${auth}/forgot`, { email });
      ok(f.status === 200, `${who}: asks for a reset link`, f.body);
      const mail = await waitForMail(email, before);
      const token = linkToken(mail);
      ok(Boolean(token), `${who}: the email with the link arrives`, mail && mail.slice(0, 300));
      const weak = await c("POST", `${auth}/reset`, { token, password: "short", confirm_password: "short" });
      ok(weak.status === 422 || weak.status === 400, `${who}: a weak new password is refused`, weak.body);
      const done = await c("POST", `${auth}/reset`, { token, password: "New#Password55", confirm_password: "New#Password55" });
      ok(done.status === 200, `${who}: chooses a new password`, done.body);
      const reuse = await c("POST", `${auth}/reset`, { token, password: "Other#Password66", confirm_password: "Other#Password66" });
      ok(reuse.status === 400 || reuse.status === 410 || reuse.status === 422, `${who}: the link works only once`, reuse.body);
      const fresh = client(base, header);
      ok((await fresh("POST", `${auth}/login`, { email, password: "New#Password55" })).status === 200, `${who}: signs in with the new password`);
    }

    // ------------------------------------------------------------------ profiles
    console.log("Profiles");
    const b2 = client(base, "X-Frontier-Buyer");
    await b2("POST", "/api/buyer/auth/login", { email: `pmary${stamp}@test.zm`, password: "New#Password55" });
    const prof = await b2("PUT", "/api/buyer/me", { full_name: "Mary M. Mwale", email: `pmary${stamp}@test.zm`, phone: uphone(2) });
    ok(prof.status === 200 && prof.body.data.full_name === "Mary M. Mwale", "the buyer updates their details", prof.body);
    const wrongOld = await b2("PATCH", "/api/buyer/me/password", { current_password: "nope", new_password: "Fresh#Pass77" });
    ok(wrongOld.status === 422 || wrongOld.status === 400 || wrongOld.status === 401, "changing the password needs the current one", wrongOld.body);
    const chg = await b2("PATCH", "/api/buyer/me/password", { current_password: "New#Password55", new_password: "Fresh#Pass77", password: "Fresh#Pass77" });
    ok(chg.status === 200, "the buyer changes their password", chg.body);
    const notif = await b2("GET", "/api/buyer/notifications");
    ok(notif.status === 200, "the buyer's notifications load", notif.body);
    ok((await b2("POST", "/api/buyer/notifications/read", {})).status === 200, "and can be marked read");
    const sNotif = await seller("GET", "/api/seller/notifications");
    ok(sNotif.status === 200, "the seller's notifications load", sNotif.body);
    const out = await b2("POST", "/api/buyer/auth/logout", {});
    ok(out.status === 200 && (await b2("GET", "/api/buyer/auth/me")).status === 401, "signing out ends the session");
  } catch (error) {
    failures += 1;
    console.log("  ERROR", error.stack);
  } finally {
    server.close();
    smtp.close();
    await pool.end().catch(() => {});
    console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
    process.exit(failures ? 1 : 0);
  }
})();
