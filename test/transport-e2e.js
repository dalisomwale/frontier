#!/usr/bin/env node
// End-to-end check of transport: seller pickup points (registration, admin add/edit), the
// admin adding and editing transport providers, their papers and vehicles, vehicle sizes
// (checkout choice, price, matching, accepting), the payment page's delivery tracker, and a
// delivery from collection to the buyer's confirmation and rating.
//
//   DB_HOST=127.0.0.1 DB_PORT=3306 DB_USER=... DB_PASSWORD=... DB_NAME=frontier_test npm run test:transport
//
// Runs the real app against a TEST database (its name must end in "_test"; run
// `npm run db:setup` against it first). Only the road-distance service and Lipila are stood in
// for, so nothing leaves the machine and no money moves.
const path = require("path");

if (!/_test$/.test(process.env.DB_NAME || "")) {
  console.error('Refusing to run: DB_NAME must end in "_test" (this test adds and changes data).');
  process.exit(1);
}
Object.assign(process.env, {
  NODE_ENV: "test",
  SESSION_SECRET: process.env.SESSION_SECRET || "test-only-session-secret-0123456789-abcdef",
  APP_URL: "http://localhost",
  LIPILA_API_KEY: "test-key",
  LIPILA_ENV: "sandbox",
  ROUTING_PROVIDER: "osrm",
  OSRM_URL: "http://routing.test",
  SMTP_HOST: "",
});
const root = path.join(__dirname, "..");
const R = (p) => require(path.join(root, p));

// Road distances: straight line × 1.3 (a stand-in for the routing service).
const routing = R("server/services/routing.js");
const km = (a, b) => {
  const toR = (d) => (d * Math.PI) / 180;
  const dLat = toR(b.lat - a.lat);
  const dLng = toR(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toR(a.lat)) * Math.cos(toR(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * 6371 * Math.asin(Math.sqrt(h)) * 1.3 * 100) / 100;
};
Object.assign(routing, {
  enabled: () => true,
  provider: () => "osrm",
  problem: () => null,
  geocoderName: () => null,
  geocode: async () => [],
  route: async (a, b) => ({ km: km(a, b), minutes: Math.round(km(a, b)), geometry: [[a.lat, a.lng], [b.lat, b.lng]], provider: "test" }),
  matrix: async (src, dst) => src.map((s) => dst.map((d) => km(s, d))),
});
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

function client(base, header) {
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
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
    return { status: res.status, body: data };
  };
}

(async () => {
  const server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const q = (sql, p) => pool.query(sql, p).then(([rows]) => rows);
  const stamp = Date.now();
  const tag = String(stamp % 100000);
  // Phone numbers sign people in, so each run uses its own (n: 0-9).
  const uphone = (n) => `096${n}${String(stamp).slice(-6)}`;
  try {
    const pw = await bcrypt.hash("Admin#Pass123", 10);
    await q("INSERT INTO admins (name, email, password_hash) VALUES ('Test Admin', ?, ?)", [`admin${stamp}@test.zm`, pw]);
    const admin = client(base, "X-Frontier-Admin");
    ok((await admin("POST", "/api/admin/auth/login", { email: `admin${stamp}@test.zm`, password: "Admin#Pass123" })).status === 200, "admin signs in");

    // ------------------------------------------------------------ pickup points
    console.log("Seller pickup points");
    const seller = client(base, "X-Frontier-Seller");
    const reg = (email, extra) =>
      seller("POST", "/api/seller/auth/register", {
        name: "Grace Banda", business_name: "Banda Farm", phone: uphone(1), email, province: "Lusaka", address: "Chongwe", password: "Green#Pasture7", ...extra,
      });
    const bad = await reg(`bad${stamp}@test.zm`, { pickup_district: "Chongwe", pickup_address: "Farm 9" });
    ok(bad.status === 422 && bad.body.errors && bad.body.errors.pickup_point, "registration refuses a pickup point without a map pin", bad.body);
    const wrongProv = await reg(`wp${stamp}@test.zm`, { pickup_district: "Kitwe", pickup_address: "Farm 9", pickup_lat: -15.33, pickup_lng: 28.68 });
    ok(wrongProv.status === 422 && wrongProv.body.errors.pickup_district, "registration refuses a district outside the seller's province", wrongProv.body);
    const good = await reg(`grace${stamp}@test.zm`, { pickup_district: "chongwe", pickup_address: "Farm 9, off Great East Rd", pickup_lat: -15.33, pickup_lng: 28.68 });
    ok(good.status === 201, "seller registers with a pickup point", good.body);
    const [g] = await q("SELECT id, pickup_district, pickup_lat FROM sellers WHERE email = ?", [`grace${stamp}@test.zm`]);
    ok(g && g.pickup_district === "Chongwe" && Number(g.pickup_lat) === -15.33, "pickup point saved with the district's proper name", g);
    const plain = await client(base, "X-Frontier-Seller")("POST", "/api/seller/auth/register", { name: "Peter Phiri", phone: "0971000002", email: `peter${stamp}@test.zm`, province: "Lusaka", password: "Green#Pasture7" });
    ok(plain.status === 422 && plain.body.errors.pickup_district, "a seller must give their pickup point to register", plain.body);
    // As the app signs a seller up: just the pin and the place's name (no farm step, no district).
    const pinOnly = await client(base, "X-Frontier-Seller")("POST", "/api/seller/auth/register", { name: "Ruth Banda", phone: uphone(8), email: `ruthb${stamp}@test.zm`, password: "Green#Pasture7", confirm_password: "Green#Pasture7", accept_terms: true, pickup_address: "Kabwe Road farm gate", pickup_lat: -14.45, pickup_lng: 28.45 });
    ok(pinOnly.status === 201, "a seller registers with just their pickup pin", pinOnly.body);
    const [rb] = await q("SELECT province, pickup_address, pickup_lat FROM sellers WHERE email = ?", [`ruthb${stamp}@test.zm`]);
    ok(rb && rb.province === "Central" && rb.pickup_address === "Kabwe Road farm gate" && Number(rb.pickup_lat) === -14.45, "their province comes from the pin (Kabwe: Central)", rb);
    const added = await admin("POST", "/api/admin/sellers", { name: "Admin Added", phone: "0971000003", province: "Lusaka", status: "active", pickup_district: "Kafue", pickup_address: "Plot 4, Kafue Rd", pickup_lat: -15.77, pickup_lng: 28.18 });
    ok(added.status === 201 && Number(added.body.data.pickup_lat) === -15.77, "admin adds a seller with a pickup point", added.body);
    const sid = added.body.data.id;
    const keep = await admin("PUT", `/api/admin/sellers/${sid}`, { name: "Admin Added Ltd", phone: "0971000003", province: "Lusaka", status: "active" });
    ok(keep.status === 200 && Number(keep.body.data.pickup_lat) === -15.77, "an edit without pickup fields keeps the pickup point", keep.body);
    const moved = await admin("PUT", `/api/admin/sellers/${sid}`, { name: "Admin Added Ltd", phone: "0971000003", province: "Lusaka", status: "active", pickup_district: "Chilanga", pickup_address: "Farm 2", pickup_lat: -15.55, pickup_lng: 28.27 });
    ok(moved.status === 200 && moved.body.data.pickup_district === "Chilanga", "admin moves the pickup point", moved.body);

    // --------------------------------------------- the admin adds a provider
    console.log("Admin adds providers and vehicles");
    const pf = (fields, files = []) => {
      const fd = new FormData();
      for (const [k, v] of Object.entries(fields)) fd.append(k, v);
      for (const [name, buf, file, type, docType, owner] of files) {
        fd.append(name, new Blob([buf], { type }), file);
        if (docType) fd.append("doc_types", docType);
        if (owner !== undefined) fd.append("doc_owner", String(owner));
      }
      return fd;
    };
    const pdf = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
    // Only this run's providers take part (the test database keeps earlier runs' data).
    await q("UPDATE transport_providers SET is_available = 0");
    const noPin = await admin("POST", "/api/admin/transport/providers", pf({ kind: "individual", name: "John Tembo", phone: "0977111222", email: `john${stamp}@test.zm`, province: "Lusaka", district: "Lusaka", address: "Plot 5, Cairo Rd" }), { form: true });
    ok(noPin.status === 422 && noPin.body.errors.base_point, "adding a provider needs the operating location on the map", noPin.body);
    const prov = await admin(
      "POST",
      "/api/admin/transport/providers",
      pf({ kind: "company", name: "Swift Haulage", contact_person: "John Tembo", phone: "0977111222", email: `swift${stamp}@test.zm`, province: "Lusaka", district: "Lusaka", address: "Plot 5, Cairo Rd", base_lat: -15.4167, base_lng: 28.2833, coverage_km: 300, licence_number: "TL-123" },
        [["documents", pdf, "nrc.pdf", "application/pdf", "nrc"]]),
      { form: true },
    );
    ok(prov.status === 201 && prov.body.data.status === "approved" && prov.body.data.coverage_active, "admin adds a provider: approved, coverage on", prov.body);
    ok(prov.body.setup_link && /\/transport\/reset\?token=[a-f0-9]{64}$/.test(prov.body.setup_link), "the admin gets a link for the provider to choose a password", prov.body.setup_link);
    const pid = prov.body.data.id;
    ok((prov.body.data.documents || []).length === 1, "the provider's NRC is stored", prov.body.data.documents);
    const dup = await admin("POST", "/api/admin/transport/providers", pf({ kind: "individual", name: "Copy", phone: "0977111223", email: `swift${stamp}@test.zm`, province: "Lusaka", district: "Lusaka", address: "Plot 6", base_lat: -15.41, base_lng: 28.28 }), { form: true });
    ok(dup.status === 422 && dup.body.errors.email, "the same email can't be used twice", dup.body);
    // The provider chooses a password with the link, then signs in.
    const token = prov.body.setup_link.split("token=")[1];
    const provider = client(base, "X-Frontier-Transport");
    const setPw = await provider("POST", "/api/transport/auth/reset", { token, password: "Truck#Pass123" });
    ok(setPw.status === 200, "the provider chooses a password with the link", setPw.body);
    ok((await provider("POST", "/api/transport/auth/login", { email: `swift${stamp}@test.zm`, password: "Truck#Pass123" })).status === 200, "the provider signs in");
    // The provider moves their operating location themselves (then back, as
    // the deliveries below are matched from the original one).
    const locHome = (await provider("GET", "/api/transport/auth/me")).body.data;
    const locNoPin = await provider("PUT", "/api/transport/me/location", { province: "Copperbelt", district: "Ndola", address: "Plot 5, Broadway" });
    ok(locNoPin.status === 422 && locNoPin.body.errors.base_point, "moving needs a point on the map", locNoPin.body);
    const locWrong = await provider("PUT", "/api/transport/me/location", { province: "Copperbelt", district: "Chongwe", address: "Plot 5, Broadway", base_lat: -12.96, base_lng: 28.64 });
    ok(locWrong.status === 422 && locWrong.body.errors.district, "and a district in the chosen province", locWrong.body);
    const locAbroad = await provider("PUT", "/api/transport/me/location", { province: "Copperbelt", district: "Ndola", address: "Plot 5, Broadway", base_lat: -26.2, base_lng: 28.04 });
    ok(locAbroad.status === 422 && locAbroad.body.errors.base_point, "and a point in Zambia", locAbroad.body);
    const locMoved = await provider("PUT", "/api/transport/me/location", { province: "Copperbelt", district: "Ndola", address: "Plot 5, Broadway", base_lat: -12.9587, base_lng: 28.6366 });
    ok(locMoved.status === 200 && locMoved.body.data.district === "Ndola" && Math.abs(locMoved.body.data.base_lat + 12.9587) < 1e-4 && locMoved.body.data.address === "Plot 5, Broadway", "the provider moves their operating location", locMoved.body);
    const locContact = await provider("PUT", "/api/transport/me", { contact_person: locHome.contact_person || "", phone: locHome.phone, email: locHome.email });
    ok(locContact.status === 200 && locContact.body.data.address === "Plot 5, Broadway", "saving contact details leaves the location alone", locContact.body);
    const locBack = await provider("PUT", "/api/transport/me/location", { province: locHome.province, district: locHome.district, address: locHome.address, base_lat: locHome.base_lat, base_lng: locHome.base_lng });
    ok(locBack.status === 200 && locBack.body.data.base_lat === locHome.base_lat && locBack.body.data.base_lng === locHome.base_lng, "and back again", locBack.body);
    const det = await admin("PUT", `/api/admin/transport/providers/${pid}/details`, { kind: "company", name: "Swift Haulage Ltd", contact_person: "John Tembo", phone: "0977111999", email: `swift${stamp}@test.zm`, licence_number: "TL-999", registration_number: "PACRA-1" });
    ok(det.status === 200 && det.body.data.name === "Swift Haulage Ltd" && det.body.data.phone === "0977111999", "admin edits the provider's details", det.body);
    const docs = await admin("POST", `/api/admin/transport/providers/${pid}/documents`, pf({}, [["documents", pdf, "permit.pdf", "application/pdf", "permit"]]), { form: true });
    ok(docs.status === 201 && docs.body.data.documents.length === 2, "admin adds a document", docs.body);
    const link2 = await admin("POST", `/api/admin/transport/providers/${pid}/password-link`, {});
    ok(link2.status === 200 && /token=/.test(link2.body.setup_link), "admin sends a new password link", link2.body);

    // ------------------------------------- the admin does what sign-up does
    console.log("Admin: customers, sellers and transport, as at sign-up");
    const tokenOf = (link) => String(link || "").split("token=")[1];
    // Customers
    const cu = await admin("POST", "/api/admin/customers", { full_name: "Chileshe Mwansa", phone: "0977 444 001", email: `chileshe${stamp}@test.zm`, send_link: "1" });
    ok(cu.status === 201 && /\/account\/reset\?token=/.test(cu.body.setup_link), "admin adds a customer and gets their password link", cu.body);
    ok((await admin("POST", "/api/admin/customers", { full_name: "Copy", phone: "0977444002", email: `chileshe${stamp}@test.zm` })).status === 422, "the same customer email can't be added twice");
    const cuClient = client(base, "X-Frontier-Buyer");
    ok((await cuClient("POST", "/api/buyer/auth/reset", { token: tokenOf(cu.body.setup_link), password: "Blue#Lake2024" })).status === 200, "the customer chooses a password with the link");
    ok((await cuClient("POST", "/api/buyer/auth/login", { email: `chileshe${stamp}@test.zm`, password: "Blue#Lake2024" })).status === 200, "and signs in");
    const cuEdit = await admin("PUT", `/api/admin/customers/${cu.body.data.id}`, { full_name: "Chileshe M. Mwansa", phone: "0977 444 009", email: `chileshe${stamp}@test.zm` });
    ok(cuEdit.status === 200 && cuEdit.body.data.phone === "0977 444 009" && cuEdit.body.data.email_verified_at, "admin edits a customer (email unchanged stays confirmed)", cuEdit.body);
    await admin("PATCH", `/api/admin/customers/${cu.body.data.id}/status`, { active: false });
    ok((await client(base, "X-Frontier-Buyer")("POST", "/api/buyer/auth/login", { email: `chileshe${stamp}@test.zm`, password: "Blue#Lake2024" })).status === 403, "a switched-off customer can't sign in");
    const cuList = await admin("GET", `/api/admin/customers?q=chileshe${stamp}`);
    ok(cuList.status === 200 && cuList.body.data.length === 1 && cuList.body.data[0].status === "inactive", "the customer list finds them", cuList.body);
    // Sellers
    const se = await admin("POST", "/api/admin/sellers", { name: "Mutale Farms", phone: "0966 300 100", email: `mutale${stamp}@test.zm`, province: "Lusaka", status: "active", pickup_district: "Chongwe", pickup_address: "Plot 4", pickup_lat: -15.33, pickup_lng: 28.68, send_link: "1" });
    ok(se.status === 201 && /\/seller\/reset\?token=/.test(se.body.setup_link), "admin adds a seller with a sign-in link", se.body);
    const seClient = client(base, "X-Frontier-Seller");
    ok((await seClient("POST", "/api/seller/auth/reset", { token: tokenOf(se.body.setup_link), password: "Green#Hills55" })).status === 200, "the seller chooses a password with the link");
    const seLogin = await seClient("POST", "/api/seller/auth/login", { email: `mutale${stamp}@test.zm`, password: "Green#Hills55" });
    ok(seLogin.status === 200, "and signs in", seLogin.body);
    const [seRow] = await q("SELECT account_status FROM sellers WHERE email = ?", [`mutale${stamp}@test.zm`]);
    ok(seRow.account_status === "approved", "their account is approved", seRow);
    const seLink = await admin("POST", `/api/admin/sellers/${se.body.data.id}/password-link`, {});
    ok(seLink.status === 200 && /token=/.test(seLink.body.setup_link), "admin sends a seller a new password link", seLink.body);
    // Transport: a company with drivers (each with their vehicle and papers), an owner-driver with a vehicle
    const adCo = await admin("POST", "/api/admin/transport/providers", pf({
      kind: "company", name: "Admin Fleet Ltd", contact_person: "Joe Banda", phone: "0977 600 100", email: `adfleet${stamp}@test.zm`, province: "Lusaka", district: "Lusaka", address: "Plot 9", base_lat: -15.41, base_lng: 28.28, coverage_km: 120,
      drivers: JSON.stringify([{ name: "Driver One", phone: `0955 ${tag.padStart(5, "0")}3`, vehicle_type: "Hino 500", registration: `ADF ${tag}`, size_class: "large" }, { name: "Driver Two", phone: `0955 ${tag.padStart(5, "0")}4`, vehicle_type: "Toyota Dyna", registration: `ADG ${tag}`, size_class: "medium" }]),
    }, [["documents", pdf, "permit.pdf", "application/pdf", "permit", ""], ["documents", pdf, "d1nrc.pdf", "application/pdf", "nrc", 0]]), { form: true });
    ok(adCo.status === 201 && adCo.body.data.drivers.length === 2 && adCo.body.data.drivers.every((d) => d.vehicle), "admin adds a company with 2 drivers, each with their vehicle", adCo.body);
    ok(adCo.body.data.drivers.find((d) => d.name === "Driver One").documents.length === 1 && adCo.body.data.documents.some((d) => d.doc_type === "permit" && !d.driver_name), "the driver's NRC and the company's permit are stored as theirs", adCo.body.data.documents);
    const adSolo = await admin("POST", "/api/admin/transport/providers", pf({
      kind: "individual", name: "Admin Solo", phone: "0977 600 200", email: `adsolo${stamp}@test.zm`, province: "Lusaka", district: "Lusaka", address: "Plot 10", base_lat: -15.42, base_lng: 28.29,
      vehicles: JSON.stringify([{ vehicle_type: "Honda Motorbike", registration: `ADB ${tag}`, size_class: "bike" }]),
    }), { form: true });
    ok(adSolo.status === 201 && adSolo.body.data.vehicle_list.length === 1 && adSolo.body.data.vehicle_list[0].size_class === "bike", "admin adds an owner-driver with their vehicle", adSolo.body);
    const coId = adCo.body.data.id;
    const spareVeh = await admin("POST", `/api/admin/transport/providers/${coId}/vehicles`, pf({ registration: `ADH ${tag}`, vehicle_type: "Toyota Hilux", size_class: "small" }), { form: true });
    const spareId = spareVeh.body.data.vehicle_list.find((v) => v.registration === `ADH ${tag}`).id;
    const adDrv = await admin("POST", `/api/admin/transport/providers/${coId}/drivers`, pf({ name: "Driver Three", phone: `0955 ${tag.padStart(5, "0")}5`, vehicle_id: spareId }, [["documents", pdf, "lic.pdf", "application/pdf", "drivers_licence"]]), { form: true });
    ok(adDrv.status === 201 && /^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(adDrv.body.code) && adDrv.body.data.vehicle.id === spareId && adDrv.body.data.documents.length === 1, "admin adds a driver with their vehicle and licence, and gets their sign-in code", adDrv.body);
    const takenV = await admin("POST", `/api/admin/transport/providers/${coId}/drivers`, pf({ name: "Driver Four", phone: `0955 ${tag.padStart(5, "0")}6`, vehicle_id: spareId }), { form: true });
    ok(takenV.status === 422 && takenV.body.errors.vehicle_id, "one vehicle per driver, from the admin side too", takenV.body);
    ok((await admin("POST", `/api/admin/transport/providers/${adSolo.body.data.id}/drivers`, pf({ name: "X", phone: "0955000111" }), { form: true })).status === 409, "owner-drivers don't have drivers");
    const dc = client(base, "X-Frontier-Transport");
    ok((await dc("POST", "/api/transport/auth/driver-login", { phone: adDrv.body.data.phone, password: adDrv.body.code })).status === 200, "the driver signs in with the code from admin");
    const adEdit = await admin("PUT", `/api/admin/transport/drivers/${adDrv.body.data.id}`, pf({ name: "Driver Three B", phone: adDrv.body.data.phone, vehicle_id: spareId }), { form: true });
    ok(adEdit.status === 200 && adEdit.body.provider.drivers.some((d) => d.name === "Driver Three B"), "admin edits a driver", adEdit.body);
    const adCode = await admin("POST", `/api/admin/transport/drivers/${adDrv.body.data.id}/code`, {});
    ok(adCode.status === 200 && adCode.body.code !== adDrv.body.code, "admin makes a new sign-in code");
    const adOff = await admin("PATCH", `/api/admin/transport/drivers/${adDrv.body.data.id}/status`, { active: false });
    ok(adOff.status === 200 && (await dc("GET", "/api/transport/auth/me")).status === 401, "admin switches a driver off: they're signed out");
    // These two stay out of the delivery checks below.
    await q("UPDATE transport_providers SET is_available = 0 WHERE id IN (?)", [[coId, adSolo.body.data.id]]);
    // A company registers with its drivers and vehicles (D: drivers).
    // A company registers: each driver with their own vehicle and papers.
    const driverDocs = (i) => [["documents", pdf, `nrc${i}.pdf`, "application/pdf", "nrc", i], ["documents", pdf, `lic${i}.pdf`, "application/pdf", "drivers_licence", i]];
    const coReg = (extra, files = [...driverDocs(0), ...driverDocs(1)]) => client(base, "X-Frontier-Transport")("POST", "/api/transport/auth/register", pf({
      kind: "company", name: "Kafue Haulage", contact_person: "Ben Tembo", phone: uphone(3), email: `kafue${stamp}@test.zm`, province: "Lusaka", district: "Kafue", address: "Plot 1, Kafue Rd", base_lat: -15.77, base_lng: 28.18, preferred_coverage_km: 200, password: "Truck#Pass123", confirm_password: "Truck#Pass123", accept_terms: "1", ...extra,
    }, files), { form: true });
    // As the app signs a company up: name, phone and email, address, password. No drivers, contact person or distance yet.
    const bare = await client(base, "X-Frontier-Transport")("POST", "/api/transport/auth/register", pf({
      kind: "company", name: "Chongwe Movers", phone: uphone(7), email: `chongwe${stamp}@test.zm`, province: "Lusaka", district: "Chongwe", address: "Plot 9, Great East Rd", base_lat: -15.33, base_lng: 28.68, password: "Truck#Pass123", confirm_password: "Truck#Pass123", accept_terms: "1",
    }), { form: true });
    ok(bare.status === 201 && bare.body.data.kind === "company" && bare.body.data.preferred_coverage_km === null, "a company signs up with just its name, contact, address and password (drivers come later)", bare.body);
    const bareFleet = await q("SELECT COUNT(*) AS n FROM transport_drivers d JOIN transport_providers p ON p.id = d.provider_id WHERE p.email = ?", [`chongwe${stamp}@test.zm`]);
    ok(Number(bareFleet[0].n) === 0, "and has no drivers until it adds them");
    const crew = [
      { name: "Alice Phiri", phone: `0977 ${tag.padStart(5, "0")}9`, vehicle_type: "Isuzu FTR", registration: `KFH ${tag}`, size_class: "large" },
      { name: "Bob Zulu", phone: `0977 ${tag.padStart(5, "0")}8`, licence_number: "DL-9", vehicle_type: "Toyota Hilux", registration: `KFS ${tag}`, size_class: "small" },
    ];
    const noVeh = await coReg({ drivers: JSON.stringify([crew[0], { ...crew[1], registration: "" }]) });
    ok(noVeh.status === 422 && /^Driver 2's vehicle: Please enter the registration number/.test(noVeh.body.errors.drivers), "each driver needs their vehicle", noVeh.body.errors);
    const noDocs = await coReg({ drivers: JSON.stringify(crew) }, driverDocs(0));
    ok(noDocs.status === 422 && /^Driver 2: please upload their NRC and driver's licence/.test(noDocs.body.errors.drivers), "each driver needs their NRC and licence", noDocs.body.errors);
    const twice = await coReg({ drivers: JSON.stringify([crew[0], { ...crew[1], phone: crew[0].phone.replace(/^0/, "+260 ") }]) });
    ok(twice.status === 422 && /Driver 2: This phone number is listed twice/.test(twice.body.errors.drivers), "the same driver number twice is caught", twice.body.errors);
    const co = await coReg({ drivers: JSON.stringify(crew) });
    ok(co.status === 201, "the company registers with 2 drivers, each with their vehicle and papers", co.body);
    const [[coRow]] = [await q("SELECT id FROM transport_providers WHERE email = ?", [`kafue${stamp}@test.zm`])];
    const coDrivers = await q("SELECT d.name, d.password_hash, v.registration, v.size_class, (SELECT COUNT(*) FROM transport_provider_documents x WHERE x.driver_id = d.id) AS docs FROM transport_drivers d JOIN transport_vehicles v ON v.id = d.vehicle_id WHERE d.provider_id = ? ORDER BY d.id", [coRow.id]);
    ok(coDrivers.length === 2 && coDrivers[0].registration === `KFH ${tag}` && coDrivers[1].size_class === "small" && coDrivers.every((d) => Number(d.docs) === 2 && d.password_hash === null), "each driver is saved with their vehicle and their 2 documents", coDrivers);
    const soloReg = (extra, c = client(base, "X-Frontier-Transport"), more = []) => c("POST", "/api/transport/auth/register", pf({
      kind: "individual", name: "Solo Driver", phone: uphone(4), email: `solo${stamp}@test.zm`, province: "Lusaka", district: "Lusaka", address: "Plot 2", base_lat: -15.41, base_lng: 28.28, preferred_coverage_km: 50, password: "Truck#Pass123", confirm_password: "Truck#Pass123", accept_terms: "1", ...extra,
    }, [["documents", pdf, "nrc.pdf", "application/pdf", "nrc"], ["documents", pdf, "lic.pdf", "application/pdf", "drivers_licence"], ...more]), { form: true });
    const soloNoVeh = await soloReg({});
    ok(soloNoVeh.status === 422 && soloNoVeh.body.errors.vehicles && !soloNoVeh.body.errors.drivers, "an owner-driver must add their vehicle (no drivers asked)", soloNoVeh.body.errors);
    const soloClient = client(base, "X-Frontier-Transport");
    const solo = await soloReg({ vehicles: JSON.stringify([{ registration: `SOLO ${tag}`, vehicle_type: "Honda Motorbike", size_class: "bike" }, { registration: `SOLO2 ${tag}`, vehicle_type: "Second", size_class: "small" }]) }, soloClient,
      [["photos", await sharp({ create: { width: 30, height: 20, channels: 3, background: "#555" } }).jpeg().toBuffer(), "van.jpg", "image/jpeg"]]);
    ok(solo.status === 201, "an owner-driver registers with their vehicle", solo.body);
    const soloVeh = await q("SELECT v.size_class FROM transport_vehicles v JOIN transport_providers p ON p.id = v.provider_id WHERE p.email = ?", [`solo${stamp}@test.zm`]);
    ok(soloVeh.length === 1 && soloVeh[0].size_class === "bike", "the owner-driver's one vehicle is saved (a Bike, no load limits needed; a 2nd is ignored)", soloVeh);
    const soloPhotos = await q("SELECT f.image_path FROM transport_vehicle_files f JOIN transport_vehicles v ON v.id = f.vehicle_id JOIN transport_providers p ON p.id = v.provider_id WHERE p.email = ? AND f.kind = 'photo'", [`solo${stamp}@test.zm`]);
    ok(soloPhotos.length === 1 && soloPhotos[0].image_path, "the photo taken while signing up is saved on their vehicle", soloPhotos);
    const solo2 = await soloClient("POST", "/api/transport/vehicles", pf({ registration: `SOLO3 ${tag}`, vehicle_type: "Van", size_class: "small" }, [["photos", await sharp({ create: { width: 20, height: 20, channels: 3, background: "#777" } }).png().toBuffer(), "v.png", "image/png"]]), { form: true });
    ok(solo2.status === 409, "an owner-driver can't add a second vehicle", solo2.body);
    // Vehicles are the provider's own to change: no approval, even before the account is approved.
    const soloList = (await soloClient("GET", "/api/transport/vehicles")).body.data;
    const soloDel = await soloClient("DELETE", `/api/transport/vehicles/${soloList[0].id}`);
    ok(soloDel.status === 200 && !(await soloClient("GET", "/api/transport/vehicles")).body.data.length, "an owner-driver deletes their vehicle straight away", soloDel.body);
    ok(!(await q("SELECT id FROM transport_vehicles WHERE id = ?", [soloList[0].id])).length, "a vehicle never used on a delivery is removed completely");
    const soloNew = await soloClient("POST", "/api/transport/vehicles", pf({ registration: `SOLO4 ${tag}`, vehicle_type: "Van", size_class: "small" }, [["photos", await sharp({ create: { width: 20, height: 20, channels: 3, background: "#777" } }).png().toBuffer(), "v.png", "image/png"]]), { form: true });
    ok(soloNew.status === 201, "then adds their new vehicle, no approval needed", soloNew.body);
    ok(solo2.status === 409 && (await soloClient("POST", "/api/transport/vehicles", pf({ registration: `SOLO5 ${tag}`, vehicle_type: "Van", size_class: "small" }, [["photos", await sharp({ create: { width: 20, height: 20, channels: 3, background: "#777" } }).png().toBuffer(), "v.png", "image/png"]]), { form: true })).status === 409, "and still only one vehicle as an individual");

    // Vehicles, added by the admin (photos optional here).
    const vf = (reg2, size) => pf({ registration: reg2, vehicle_type: "Truck with crate", ...(size ? { size_class: size } : {}), cargo_a1: "10" });
    const vNoSize = await admin("POST", `/api/admin/transport/providers/${pid}/vehicles`, vf(`NS ${tag}`, null), { form: true });
    ok(vNoSize.status === 422 && vNoSize.body.errors.size_class, "a vehicle needs a size", vNoSize.body);
    const vMed = await admin("POST", `/api/admin/transport/providers/${pid}/vehicles`, vf(`MED ${tag}`, "medium"), { form: true });
    ok(vMed.status === 201 && vMed.body.data.vehicle_list.some((v) => v.size_label === "Medium"), "admin adds a Medium vehicle", vMed.body);
    const medId = vMed.body.data.vehicle_list.find((v) => v.size_class === "medium").id;
    const vEdit = await admin("PUT", `/api/admin/transport/vehicles/${medId}`, vf(`MED ${tag}`, "large"), { form: true });
    ok(vEdit.status === 200 && vEdit.body.data.vehicle_list.find((v) => v.id === medId).size_class === "large", "admin changes a vehicle's size", vEdit.body);
    await admin("PUT", `/api/admin/transport/vehicles/${medId}`, vf(`MED ${tag}`, "medium"), { form: true });
    // The provider adds one too (photos required there).
    const photo = await sharp({ create: { width: 40, height: 30, channels: 3, background: "#888" } }).png().toBuffer();
    const small = await provider("POST", "/api/transport/vehicles", pf({ registration: `SML ${tag}`, vehicle_type: "Pickup", size_class: "small", cargo_a1: "10" }, [["photos", photo, "v.png", "image/png"]]), { form: true });
    ok(small.status === 201 && small.body.data.size_class === "small", "the provider adds a Small vehicle");

    // ------------------------------------------------------- sizes and checkout
    console.log("Vehicle sizes at checkout");
    await admin("POST", "/api/admin/transport/bands", { min_km: 0, max_km: "", base_fee: 200, per_km: 10, is_active: true });
    const sizes = await admin("PUT", "/api/admin/transport/settings", { enabled: "1", accept_window_minutes: 60, gps_stale_minutes: 15, commission_pct: 10, auto_complete_hours: 24, size_pct_small: 100, size_pct_medium: 130, size_pct_large: 160, size_pct_extra_large: 200 });
    ok(sizes.status === 200 && sizes.body.data.size_pct.medium === 130, "admin sets the price of each vehicle size", sizes.body);
    await q("UPDATE sellers SET account_status = 'approved' WHERE id = ?", [g.id]);
    const [[cat]] = await pool.query("SELECT c.id FROM categories c JOIN animals a ON a.id = c.animal_id WHERE a.id = 1 LIMIT 1");
    const [lv] = await pool.query(
      "INSERT INTO livestock (title, category_id, quantity, price, price_unit, location, status, published_at, seller_id, review_status) VALUES ('Boran heifers', ?, 20, 5000, 'head', 'Lusaka', 'published', NOW(), ?, 'approved')",
      [cat.id, g.id],
    );
    const buyer = client(base, "X-Frontier-Buyer");
    const br = await buyer("POST", "/api/buyer/auth/register", { full_name: "Mary Mwale", email: `mary${stamp}@test.zm`, phone: uphone(5), password: "Blue#River42", accept_terms: true });
    ok(br.status === 201, "buyer registers", br.body);
    const dest = { dest_province: "Lusaka", dest_district: "Lusaka", dest_address: "12 Kabulonga Rd", contact_name: "Mary Mwale", contact_phone: "0961000001", dest_lat: -15.42, dest_lng: 28.32 };
    const items = [{ id: lv.insertId, qty: 2 }];
    const d = (await buyer("POST", "/api/checkout/transport-quote", { items, ...dest })).body.data || {};
    const byKey = Object.fromEntries((d.size_options || []).map((o) => [o.key, o]));
    ok(d.available && byKey.small.available && byKey.medium.available && !byKey.large.available && !byKey.extra_large.available, "only sizes with a free vehicle can be chosen (Small, Medium)", d.size_options);
    ok(byKey.bike && !byKey.bike.available, "Bike is one of the sizes (none free here)", byKey.bike);
    ok(byKey.large.why_not === "No vehicle free nearby" && byKey.small.why_not === null, "buyers see every size, with why one can't be chosen", d.size_options);
    ok(d.vehicle_size === "small", "the smallest free size is chosen first", d.vehicle_size);
    ok(d.journeys[0].providers >= 1, "the buyer is told how many transport providers are free near the pickup", d.journeys[0]);
    // The quantity and weight decide the smallest size (Admin > Transport pricing).
    // Listings without a weight count a cow as about 400 kg.
    const base0 = { enabled: "1", accept_window_minutes: 60, gps_stale_minutes: 15, commission_pct: 10, auto_complete_hours: 24 };
    const limits = { kg_bike: 10, kg_small: 1000, kg_medium: 4000, kg_large: 10000, kg_extra_large: 30000, cap_bike_cattle: 0, cap_small_cattle: 4, cap_medium_cattle: 12, cap_large_cattle: 25, cap_extra_large_cattle: 60 };
    const setLimits = await admin("PUT", "/api/admin/transport/settings", { ...base0, ...limits });
    ok(setLimits.status === 200 && setLimits.body.data.max_kg.small === 1000 && setLimits.body.data.capacity.small.cattle === 4, "admin sets each size's weight limit and room", setLimits.body.data && { kg: setLimits.body.data.max_kg, cap: setLimits.body.data.capacity.small });
    const sameKg = await admin("PUT", "/api/admin/transport/settings", { ...base0, kg_small: 10 });
    ok(sameKg.status === 422 && /Same as Bike/.test(sameKg.body.errors.kg_small || ""), "each vehicle type needs its own weight limit", sameKg.body);
    const quote = async (id, qty) => (await buyer("POST", "/api/checkout/transport-quote", { items: [{ id, qty }], ...dest })).body.data || {};
    const q3 = await quote(lv.insertId, 3);
    const k3 = Object.fromEntries((q3.size_options || []).map((o) => [o.key, o]));
    ok(q3.available && !k3.small.available && k3.medium.available && q3.vehicle_size === "medium", "3 cattle (about 1.2 t) are too heavy for a Small: Medium is chosen", q3.size_options);
    ok(k3.small.why_not === "Too small for this order", "a size too small says so", k3.small);
    ok(k3.small.range === "10 kg – 1 t" && k3.medium.range === "1 t – 4 t", "buyers see each size's weight range", { small: k3.small.range, medium: k3.medium.range });
    const q12 = await quote(lv.insertId, 12);
    ok(!q12.available && /big enough \(Large or bigger\)/.test(q12.reason || ""), "12 cattle need a Large: nobody here has one free", q12.reason);
    await pool.query("UPDATE livestock SET quantity = 40 WHERE id = ?", [lv.insertId]);
    const q30 = await quote(lv.insertId, 30);
    await pool.query("UPDATE livestock SET quantity = 20 WHERE id = ?", [lv.insertId]);
    ok(!q30.available && /big enough \(Extra Large\)/.test(q30.reason || ""), "30 cattle need an Extra Large", q30.reason);
    await admin("PUT", "/api/admin/transport/settings", { ...base0, kg_small: 1500 });
    ok((await quote(lv.insertId, 3)).vehicle_size === "small", "with a Small allowed 1.5 t, 3 cattle fit it");
    await admin("PUT", "/api/admin/transport/settings", { ...base0, kg_small: 1000 });
    // A seller's listing of calves, 50 - 150 kg each (about 100 kg).
    const [calves] = await pool.query(
      "INSERT INTO livestock (title, category_id, quantity, price, price_unit, location, status, published_at, seller_id, review_status, weight_min, weight_max) VALUES ('Calves', ?, 20, 2000, 'head', 'Lusaka', 'published', NOW(), ?, 'approved', 50, 150)",
      [cat.id, g.id],
    );
    ok((await quote(calves.insertId, 4)).vehicle_size === "small", "4 calves (about 400 kg) fit a Small");
    const c5 = await quote(calves.insertId, 5);
    ok(c5.vehicle_size === "medium", "5 calves are light enough for a Small but need more room: Medium", c5.vehicle_size);
    await pool.query("UPDATE livestock SET status = 'unpublished' WHERE id = ?", [calves.insertId]);
    const baseFee = d.journeys[0].fee;
    ok(Math.abs(byKey.medium.fee_total - Math.round(baseFee * 1.3 * 100) / 100) < 0.02, "Medium costs 130% of the distance price", { baseFee, medium: byKey.medium.fee_total });
    const order = (size) => buyer("POST", "/api/checkout", { items, accept_terms: true, payment_method: "mobile_money", mobile_operator: "airtel", payment_phone: "0971234567", delivery_option: "transport", ...dest, ...(size ? { vehicle_size: size } : {}) });
    ok((await order(null)).status === 422, "an order with transport needs a vehicle size");
    const large = await order("large");
    ok(large.status === 409 && /Large vehicle is no longer free/.test(large.body.message), "a size nobody has free is refused, never swapped", large.body);
    const placed = await order("medium");
    ok(placed.status === 201, "order placed with a Medium vehicle", placed.body);
    const cid = placed.body.data.id;
    const [bk] = await q("SELECT id, vehicle_size, fee FROM transport_bookings WHERE checkout_id = ?", [cid]);
    ok(bk && bk.vehicle_size === "medium" && Math.abs(Number(bk.fee) - byKey.medium.fee_total) < 0.02, "the delivery records the Medium size and its fee", bk);

    // ------------------------------------------------ rates per vehicle type
    console.log("Rates per vehicle type");
    // Start with no rates (the test database may keep them from an earlier run).
    const zero = { base_fee: 0, per_km: 0, per_min: 0, per_kg: 0, min_fee: 0 };
    const allTypes = (await admin("GET", "/api/admin/transport/rates")).body.data.types;
    await admin("PUT", "/api/admin/transport/rates", { pricing_mode: "bands", rates: Object.fromEntries(allTypes.map((t) => [t.key, zero])) });
    const noRates = await admin("PUT", "/api/admin/transport/rates", { pricing_mode: "rates", rates: {} });
    ok(noRates.status === 422 && noRates.body.errors.pricing_mode, "can't price by vehicle type before any type has rates", noRates.body);
    const badRate = await admin("PUT", "/api/admin/transport/rates", { pricing_mode: "rates", rates: { medium: { per_km: -2 } } });
    ok(badRate.status === 422 && badRate.body.errors.rate_per_km_medium, "a negative rate is refused", badRate.body);
    const setRates = await admin("PUT", "/api/admin/transport/rates", { pricing_mode: "rates", rates: {
      small: { base_fee: 100, per_km: 8, per_min: 1, per_kg: 0.05, min_fee: 300 },
      medium: { base_fee: 250, per_km: 12, per_min: 2, per_kg: 0.1, min_fee: 0 },
    } });
    ok(setRates.status === 200 && setRates.body.data.pricing_mode === "rates" && setRates.body.data.types.find((t) => t.key === "medium").rates.per_min === 2, "admin prices transport by vehicle type", setRates.body);
    ok(/have no rates/.test(setRates.body.message), "the admin is told which types have no rates", setRates.body.message);
    const rq = await quote(lv.insertId, 3);
    const rj = rq.journeys && rq.journeys[0];
    const rKg = 3 * 400;
    // Priced on the route's usual driving time (not today's traffic), like the distance.
    const expect = Math.round((250 + 12 * rj.distance_km + 2 * rj.price_parts.minutes + 0.1 * rKg) * 100) / 100;
    ok(rq.available && rq.vehicle_size === "medium" && Math.abs(rj.fee - expect) < 0.02, "the fee is base + per km + per minute + per kg for the type", { fee: rj && rj.fee, expect, rj });
    ok(rj.price_parts && rj.price_parts.time === 2 * rj.price_parts.minutes && rj.price_parts.minutes === Math.round(rj.distance_km) && rj.price_parts.weight === 120, "the buyer's quote shows how the fee is made up", rj.price_parts);
    const rOpts = rq.size_options.map((o) => o.key);
    ok(rOpts.includes("small") && rOpts.includes("medium") && !rOpts.includes("large"), "only types with rates are offered", rOpts);
    const check = (await admin("GET", "/api/admin/transport/price-check?km=10&minutes=20&kg=100")).body.data;
    const smallCheck = check.types.find((x) => x.key === "small").price;
    ok(smallCheck.fee === 300 && smallCheck.minimum_applied, "a short journey costs the minimum charge", smallCheck);
    ok(check.types.find((x) => x.key === "medium").price.fee === 250 + 120 + 40 + 10, "the admin's price check uses the rates", check.types);
    const rOrder = await order("medium");
    ok(rOrder.status === 201, "an order is placed with rates pricing", rOrder.body);
    const [rbk] = await q("SELECT id, fee, pricing_mode, per_min, per_kg, load_kg, base_fee, per_km FROM transport_bookings WHERE checkout_id = ?", [rOrder.body.data.id]);
    ok(rbk && rbk.pricing_mode === "rates" && Number(rbk.per_min) === 2 && Number(rbk.per_kg) === 0.1 && Number(rbk.base_fee) === 250 && Number(rbk.per_km) === 12 && Number(rbk.load_kg) > 0, "the delivery keeps the rates it was priced with", rbk);
    const rView = (await admin("GET", `/api/admin/transport/bookings/${rbk.id}`)).body.data;
    ok(rView.money.pricing_mode === "rates" && rView.band === "Vehicle type rates", "the admin sees the delivery was priced by rates", { band: rView.band, money: rView.money });
    await pool.query("UPDATE orders SET status = 'cancelled' WHERE checkout_id = ?", [rOrder.body.data.id]);
    await pool.query("UPDATE transport_bookings SET status = 'cancelled' WHERE id = ?", [rbk.id]);
    const toBands = await admin("PUT", "/api/admin/transport/rates", { pricing_mode: "bands" });
    ok(toBands.status === 200 && toBands.body.data.pricing_mode === "bands", "admin switches back to distance bands", toBands.body);
    const bq = await quote(lv.insertId, 3);
    ok(Math.abs(bq.journeys[0].fee - byKey.medium.fee_total) > 0.01 || bq.journeys[0].price_parts === null, "bands pricing is back", bq.journeys[0]);

    // ------------------------------------------------ payment and the tracker
    console.log("Payment and tracking");
    const checkout = R("server/lib/checkout.js");
    await checkout.refreshLipila({ ...(await checkout.load(cid)), payment_checked_at: null });
    const page = (await buyer("GET", `/api/checkout/${cid}?token=${placed.body.data.token}`)).body.data;
    const t = page.transport[0];
    ok(page.status === "paid", "payment confirmed");
    ok(t.step.n === 1 && /Finding a transport provider/.test(t.step.label), "success page tracker: finding a provider", t.step);
    ok(t.track_url === `/account/?tab=orders&delivery=${bk.id}` && t.vehicle_size === "Medium", "success page links straight to the delivery, with its size", t);
    // The request goes out in the background after payment: wait for it (up to 10 s).
    let offer;
    for (let i = 0; i < 50 && !offer; i++) {
      [offer] = await q("SELECT status FROM transport_offers WHERE booking_id = ? AND provider_id = ?", [bk.id, pid]);
      if (!offer) await new Promise((r) => setTimeout(r, 200));
    }
    ok(offer && offer.status === "offered", "the request went to the provider with a free Medium vehicle", offer);
    // ------------------------------------------- a company's drivers (D: drivers)
    console.log("Company drivers");
    const covBefore = (await provider("GET", "/api/transport/auth/me")).body.data.coverage_km;
    const cov = await provider("PATCH", "/api/transport/me/coverage", { preferred_coverage_km: 250 });
    ok(cov.status === 200 && Number(cov.body.data.coverage_km) === 250, "an approved provider's coverage change is saved straight away (no approval)", cov.body);
    await provider("PATCH", "/api/transport/me/coverage", { preferred_coverage_km: covBefore });
    const addDrv = await provider("POST", "/api/transport/drivers", { name: "Moses Daka", phone: `0955 ${tag.padStart(5, "0").slice(0, 3)} ${tag.padStart(5, "0").slice(3)}1`, vehicle_id: medId });
    ok(addDrv.status === 201 && /^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(addDrv.body.code), "the company adds a driver and gets a sign-in code", addDrv.body);
    const drvPhone = addDrv.body.data.phone;
    const dup2 = await provider("POST", "/api/transport/drivers", { name: "Copy", phone: `+260 ${drvPhone.replace(/\D/g, "").slice(1)}` });
    ok(dup2.status === 422 && dup2.body.errors.phone, "the same number (written another way) can't be added twice", dup2.body);
    const driver = client(base, "X-Frontier-Transport");
    const badLogin = await driver("POST", "/api/transport/auth/driver-login", { phone: drvPhone, password: "WRONG-CODE" });
    ok(badLogin.status === 401, "a wrong code is refused");
    const dLogin = await driver("POST", "/api/transport/auth/driver-login", { phone: `+260${drvPhone.replace(/\D/g, "").slice(1)}`, password: addDrv.body.code.toLowerCase().replace("-", "") });
    ok(dLogin.status === 200 && dLogin.body.data.role === "driver", "the driver signs in with their phone number and code (any format)", dLogin.body);
    ok(dLogin.body.data.driver && dLogin.body.data.driver.must_change_password === true, "signed in with a code: they're asked for their own password", dLogin.body.data.driver);
    const sameAsCode = await driver("PATCH", "/api/transport/me/password", { new_password: addDrv.body.code });
    ok(sameAsCode.status === 422, "the new password can't be the code", sameAsCode.body);
    const ownPw = await driver("PATCH", "/api/transport/me/password", { new_password: "Moses#Drive2026" });
    ok(ownPw.status === 200 && ownPw.body.data.driver.must_change_password === false, "they choose their own password without typing the code again", ownPw.body);
    const pwOnly = client(base, "X-Frontier-Transport");
    ok((await pwOnly("POST", "/api/transport/auth/driver-login", { phone: drvPhone, password: addDrv.body.code })).status === 401
      && (await pwOnly("POST", "/api/transport/auth/driver-login", { phone: drvPhone, password: "Moses#Drive2026" })).status === 200, "the code stops working; their password works");
    ok((await driver("PATCH", "/api/transport/me/password", { new_password: "Moses#Drive2027" })).status === 422, "after that, changing it needs the current password");
    ok((await driver("GET", "/api/transport/drivers")).status === 403, "a driver can't manage drivers");
    ok((await driver("POST", "/api/transport/vehicles", pf({ registration: "XX 1", vehicle_type: "Van", size_class: "small", cargo_a1: "1" }), { form: true })).status === 403, "a driver can't add vehicles");
    ok((await driver("GET", "/api/transport/me/documents")).status === 403, "a driver can't see the company's documents");
    const offReq = await driver("GET", "/api/transport/requests");
    ok(offReq.status === 200 && !offReq.body.data.length, "an offline driver gets no requests", offReq.body);
    const goOn = await driver("PATCH", "/api/transport/me/availability", { available: true });
    ok(goOn.status === 200 && goOn.body.data.driver.is_available === true, "the driver goes online with their own switch", goOn.body);
    const dReq = await driver("GET", "/api/transport/requests");
    ok(dReq.status === 200 && dReq.body.data.some((r) => r.id === bk.id), "online, the driver sees the company's request their vehicle fits", dReq.body);
    await pool.query("UPDATE transport_drivers SET coverage_km = 5 WHERE id = ?", [addDrv.body.data.id]);
    ok(!(await driver("GET", "/api/transport/requests")).body.data.some((r) => r.id === bk.id), "beyond the driver's own coverage: not shown to them");
    await pool.query("UPDATE transport_drivers SET coverage_km = NULL WHERE id = ?", [addDrv.body.data.id]);
    const dDecl = await driver("POST", `/api/transport/bookings/${bk.id}/decline`, { reason: "x" });
    ok(dDecl.status === 200 && !(await driver("GET", "/api/transport/requests")).body.data.some((r) => r.id === bk.id), "a driver's decline hides it from them", dDecl.body);
    const [stillOffered] = await q("SELECT status FROM transport_offers WHERE booking_id = ? AND provider_id = ?", [bk.id, pid]);
    ok(stillOffered.status === "offered" && (await provider("GET", "/api/transport/requests")).body.data.some((r) => r.id === bk.id), "but the company still has it", stillOffered);
    const dHist = await driver("GET", "/api/transport/requests/history");
    ok(dHist.body.data.length === 1 && dHist.body.data[0].outcome === "declined", "the driver's history: only their own", dHist.body.data);
    await pool.query("DELETE FROM transport_driver_declines WHERE driver_id = ?", [addDrv.body.data.id]);
    const wrong = await driver("POST", `/api/transport/bookings/${bk.id}/accept`, { vehicle_id: small.body.data.id });
    ok([400, 409, 422].includes(wrong.status), "accepting with the Small vehicle is refused", wrong.body);
    const right = await driver("POST", `/api/transport/bookings/${bk.id}/accept`, { vehicle_id: medId });
    ok(right.status === 200, "the driver accepts with the company's Medium vehicle", right.body);
    const [bd] = await q("SELECT driver_id FROM transport_bookings WHERE id = ?", [bk.id]);
    ok(Number(bd.driver_id) === Number(addDrv.body.data.id), "the delivery is with that driver", bd);
    const mine = await driver("GET", "/api/transport/bookings");
    ok(mine.body.data.length === 1 && mine.body.data[0].id === bk.id, "the driver's deliveries: only theirs", mine.body.data.map((x) => x.id));
    const coList = await provider("GET", "/api/transport/bookings");
    ok(coList.body.data.find((x) => x.id === bk.id).driver_name === "Moses Daka", "the company sees who drives it");
    const takenVeh = await provider("POST", "/api/transport/drivers", { name: "Copy Cat", phone: `0966 ${tag.padStart(5, "0")}7`, vehicle_id: medId });
    ok(takenVeh.status === 422 && /Moses Daka's/.test(takenVeh.body.errors.vehicle_id), "a vehicle can't be given to two drivers", takenVeh.body);
    const add2 = await provider("POST", "/api/transport/drivers", { name: "Ruth Mbewe", phone: `0966 ${tag.padStart(5, "0")}2`, vehicle_id: small.body.data.id });
    const driver2 = client(base, "X-Frontier-Transport");
    await driver2("POST", "/api/transport/auth/driver-login", { phone: add2.body.data.phone, password: add2.body.code });
    ok((await driver2("GET", `/api/transport/bookings/${bk.id}`)).status === 404, "another driver can't open it");
    ok((await driver2("POST", `/api/transport/bookings/${bk.id}/location`, { lat: -15.4, lng: 28.3 })).status === 403, "another driver can't act on it");
    const busyOff = await provider("PATCH", `/api/transport/drivers/${addDrv.body.data.id}/status`, { active: false });
    ok(busyOff.status === 409, "a driver on a delivery can't be switched off", busyOff.body);
    const smallDrv = await provider("PATCH", `/api/transport/bookings/${bk.id}/driver`, { driver_id: add2.body.data.id });
    ok(smallDrv.status === 422 && /not the size the customer chose/.test(smallDrv.body.errors.driver_id), "a driver whose vehicle is the wrong size can't take it", smallDrv.body);
    const med2 = await admin("POST", `/api/admin/transport/providers/${pid}/vehicles`, vf(`MED2 ${tag}`, "medium"), { form: true });
    const med2Id = med2.body.data.vehicle_list.find((v) => v.registration === `MED2 ${tag}`).id;
    await provider("PUT", `/api/transport/drivers/${add2.body.data.id}`, { name: "Ruth Mbewe", phone: add2.body.data.phone, vehicle_id: med2Id });
    const reassigned = await provider("PATCH", `/api/transport/bookings/${bk.id}/driver`, { driver_id: add2.body.data.id });
    ok(reassigned.status === 200, "the company gives the delivery to another driver", reassigned.body);
    const [bv] = await q("SELECT vehicle_id, vehicle_registration FROM transport_bookings WHERE id = ?", [bk.id]);
    ok(Number(bv.vehicle_id) === Number(med2Id), "and the delivery moves to that driver's own vehicle", bv);
    const dDocs = await provider("POST", `/api/transport/drivers/${add2.body.data.id}/documents`, pf({}, [["documents", pdf, "nrc.pdf", "application/pdf", "nrc"]]), { form: true });
    ok(dDocs.status === 201 && dDocs.body.data.documents.length === 1 && dDocs.body.data.documents[0].doc_type === "nrc", "the company adds a driver's NRC", dDocs.body);
    ok((await driver2("GET", `/api/transport/bookings/${bk.id}`)).status === 200 && (await driver("GET", `/api/transport/bookings/${bk.id}`)).status === 404, "now only the new driver sees it");
    const detail = (await buyer("GET", `/api/checkout/${cid}?token=${placed.body.data.token}`)).body.data;
    ok(detail.status === "paid", "buyer's order still paid");
    const off = await provider("PATCH", `/api/transport/drivers/${addDrv.body.data.id}/status`, { active: false });
    ok(off.status === 200 && (await driver("GET", "/api/transport/auth/me")).status === 401, "a switched-off driver is signed out");
    const newCode = await provider("POST", `/api/transport/drivers/${add2.body.data.id}/code`, {});
    const relog = client(base, "X-Frontier-Transport");
    ok((await relog("POST", "/api/transport/auth/driver-login", { phone: add2.body.data.phone, password: add2.body.code })).status === 401
      && (await relog("POST", "/api/transport/auth/driver-login", { phone: add2.body.data.phone, password: newCode.body.code })).status === 200, "a new code replaces the old one");
    const after = (await buyer("GET", `/api/checkout/${cid}?token=${placed.body.data.token}`)).body.data.transport[0];
    ok(after.step.n === 2, "tracker moves to Driver Assigned", after.step);

    // ------------------------------------------------ the delivery, to the end
    console.log("The delivery, to the end");
    const drv = relog;
    const sell = client(base, "X-Frontier-Seller");
    ok((await sell("POST", "/api/seller/auth/login", { email: `grace${stamp}@test.zm`, password: "Green#Pasture7" })).status === 200, "the seller signs in");
    const ready = await sell("POST", `/api/seller/transport/${bk.id}/ready`, {});
    ok(ready.status === 200, "the seller marks the goods ready for collection", ready.body);
    const noPhoto = await drv("POST", `/api/transport/bookings/${bk.id}/collection`, pf({ comment: "ok" }), { form: true });
    ok(noPhoto.status === 422 && noPhoto.body.errors.images, "the collection needs a photo of the goods", noPhoto.body);
    const noComment = await drv("POST", `/api/transport/bookings/${bk.id}/collection`, pf({}, [["images", photo, "goods.png", "image/png"]]), { form: true });
    ok(noComment.status === 422 && noComment.body.errors.comment, "and a comment on their condition", noComment.body);
    const early = await drv("POST", `/api/transport/bookings/${bk.id}/start`, {});
    ok(early.status === 409, "the delivery can't start before the collection is recorded", early.body);
    const beforeCollect = (await buyer("GET", `/api/buyer/deliveries/${bk.id}`)).body.data;
    ok(!beforeCollect.handover_code, "no delivery code before the goods are collected", beforeCollect.handover_code);
    const [noCodeYet] = await q("SELECT handover_code FROM transport_bookings WHERE id = ?", [bk.id]);
    ok(!noCodeYet.handover_code, "and none has been made yet", noCodeYet);
    const coll = await drv("POST", `/api/transport/bookings/${bk.id}/collection`, pf({ comment: "ok", lat: -15.33, lng: 28.68 }, [["images", photo, "goods.png", "image/png"]]), { form: true });
    ok(coll.status === 200, "the driver records the collection with a photo", coll.body);
    const [collected] = await q("SELECT status FROM transport_bookings WHERE id = ?", [bk.id]);
    ok(collected.status === "in_transit", "Collected confirms the collection and starts the delivery", collected);
    // The live route: from where the provider is to the delivery point.
    await q("UPDATE transport_bookings SET last_lat = pickup_lat + 0.01, last_lng = pickup_lng, last_location_at = NOW() WHERE id = ?", [bk.id]);
    const liveFor = async (who, url) => (await who("GET", url)).body.data;
    const lp = await liveFor(drv, `/api/transport/bookings/${bk.id}/route`);
    ok(lp && lp.target === "destination" && lp.geometry.length >= 2 && lp.minutes >= 1 && lp.eta, "the provider sees the live route to the delivery point, with the time left", lp);
    const lb = await liveFor(buyer, `/api/buyer/deliveries/${bk.id}/route`);
    ok(lb && lb.target === "destination" && lb.eta, "the buyer sees it with the arrival time", lb);
    ok((await liveFor(sell, `/api/seller/transport/${bk.id}/route`)) && (await liveFor(admin, `/api/admin/transport/bookings/${bk.id}/route`)), "and so do the seller and Frontier");
    const onWay = (await buyer("GET", `/api/buyer/deliveries/${bk.id}`)).body.data;
    ok(/^\d{4}$/.test(onWay.handover_code || ""), "the code appears once the delivery is on the way", onWay.handover_code);
    const again = await drv("POST", `/api/transport/bookings/${bk.id}/collection`, pf({ comment: "ok" }, [["images", photo, "goods.png", "image/png"]]), { form: true });
    ok(again.status === 409, "the collection is recorded once", again.body);
    ok((await drv("POST", `/api/transport/bookings/${bk.id}/start`, {})).status === 409, "there's no separate Start step any more");
    const loc = await drv("POST", `/api/transport/bookings/${bk.id}/location`, { lat: -15.38, lng: 28.5, accuracy: 12 });
    ok(loc.status === 200, "the driver's location is recorded on the way", loc.body);
    const tracking = (await buyer("GET", `/api/buyer/deliveries/${bk.id}/track`)).body;
    ok(tracking && tracking.success, "the buyer can follow the delivery", tracking);
    const arrived = await drv("POST", `/api/transport/bookings/${bk.id}/arrive`, { lat: -15.42, lng: 28.32 });
    ok(arrived.status === 200, "the driver marks arrival", arrived.body);
    // Proof of delivery: the buyer's 4-digit code, never shown to the driver.
    const buyerView = (await buyer("GET", `/api/buyer/deliveries/${bk.id}`)).body.data;
    ok(/^\d{4}$/.test(buyerView.handover_code || ""), "the buyer sees their delivery code", buyerView.handover_code);
    const driverView = (await drv("GET", `/api/transport/bookings/${bk.id}`)).body.data;
    ok(driverView.handover_code === undefined, "the driver never sees the code");
    const noCode = await drv("POST", `/api/transport/bookings/${bk.id}/delivery`, { lat: -15.42, lng: 28.32 });
    ok(noCode.status === 422 && noCode.body.errors.code, "delivering needs the buyer's code", noCode.body);
    const wrongCode = buyerView.handover_code === "0000" ? "1111" : "0000";
    const badCode = await drv("POST", `/api/transport/bookings/${bk.id}/delivery`, { code: wrongCode });
    ok(badCode.status === 422 && /tries left/.test(badCode.body.errors.code), "a wrong code is refused", badCode.body);
    const delivered = await drv("POST", `/api/transport/bookings/${bk.id}/delivery`, { code: buyerView.handover_code, lat: -15.42, lng: 28.32 });
    ok(delivered.status === 200, "the driver records the delivery with the buyer's code", delivered.body);
    const [atConfirm] = await q("SELECT status FROM transport_bookings WHERE id = ?", [bk.id]);
    ok(atConfirm.status === "awaiting_confirmation", "the delivery waits for the buyer", atConfirm);
    const rateEarly = await buyer("POST", `/api/buyer/deliveries/${bk.id}/rating`, { stars: 5 });
    ok(rateEarly.status === 409, "the provider can't be rated before the buyer confirms", rateEarly.body);
    const received = await buyer("POST", `/api/buyer/deliveries/${bk.id}/confirm`, pf({ note: "All well" }), { form: true });
    ok(received.status === 200, "the buyer confirms they received it", received.body);
    const [doneBk] = await q("SELECT status FROM transport_bookings WHERE id = ?", [bk.id]);
    ok(doneBk.status === "completed", "the delivery is complete", doneBk);
    ok((await buyer("POST", `/api/buyer/deliveries/${bk.id}/confirm`, pf({}), { form: true })).status === 409, "it can't be confirmed twice");
    const badStars = await buyer("POST", `/api/buyer/deliveries/${bk.id}/rating`, { stars: 9 });
    ok(badStars.status === 422, "stars must be 1 to 5", badStars.body);
    const rated = await buyer("POST", `/api/buyer/deliveries/${bk.id}/rating`, { stars: 5, feedback: "Careful and on time" });
    ok(rated.status === 200 || rated.status === 201, "the buyer rates the provider", rated.body);
    ok((await buyer("POST", `/api/buyer/deliveries/${bk.id}/rating`, { stars: 4 })).status === 409, "a delivery is rated once");
    const theirRatings = await provider("GET", "/api/transport/ratings");
    ok(theirRatings.status === 200 && JSON.stringify(theirRatings.body).includes("Careful and on time"), "the provider sees the rating", theirRatings.body);
    const history = await provider("GET", "/api/transport/bookings?group=history");
    ok(history.status === 200, "the delivery is in the provider's history", history.body);

    // The request goes to the nearest transporters first, in waves.
    const matching = R("server/lib/transport/matching.js");
    const cand = (id, pickup, dest) => ({ provider: { id }, pickup_km: pickup, dest_km: dest });
    const ranked = matching.byNearest([cand(1, 40, 5), cand(2, 5, 60), cand(3, 10, 10), cand(4, 2, 2), cand(5, 30, 0)]);
    ok(ranked.map((x) => x.provider.id).join() === "4,3,5,2,1", "nearest the pickup first, then the way back from the destination", ranked.map((x) => x.provider.id));
    const w1 = matching.nextWave(ranked, new Map(), 0);
    ok(w1.fresh.map((x) => x.provider.id).join() === "4,3,5", "the nearest 3 get it first", w1.fresh.map((x) => x.provider.id));
    const sent1 = new Map([[4, "offered"], [3, "offered"], [5, "offered"]]);
    ok(!matching.nextWave(ranked, sent1, 3).fresh.length, "the others wait while those requests are new");
    ok(matching.nextWave(ranked, sent1, 0).fresh.map((x) => x.provider.id).join() === "2,1", "after the wait, the next ones get it");
    const declined = new Map([[4, "declined"], [3, "declined"], [5, "declined"]]);
    ok(matching.nextWave(ranked, declined, 0).fresh.map((x) => x.provider.id).join() === "2,1", "when the first ones decline, the next ones get it straight away (never those who declined)");
    ok(matching.nextWave(ranked, new Map(), 0, true).fresh.length === 5, "Frontier's 'send now' sends to everyone");

    // Frontier manages the vehicle types.
    console.log("Vehicle types");
    const vt = await admin("GET", "/api/admin/transport/vehicle-types");
    ok(vt.status === 200 && vt.body.data.map((t) => t.key).join() === "bike,small,medium,large,extra_large", "the five types, lightest first", vt.body.data && vt.body.data.map((t) => t.key));
    ok(vt.body.data.find((t) => t.key === "small").vehicles >= 1, "with how many vehicles use each", vt.body.data);
    const badType = await admin("POST", "/api/admin/transport/vehicle-types", { label: "Copy", art: "large", max_kg: 10000 });
    ok(badType.status === 422 && badType.body.errors.max_kg, "a new type needs its own weight limit", badType.body);
    const tractor = await admin("POST", "/api/admin/transport/vehicle-types", { label: "Tractor and Trailer", art: "large", max_kg: 20000, price_pct: 180 });
    ok(tractor.status === 201 && tractor.body.data.map((t) => t.key).join() === "bike,small,medium,large,tractor_and_trailer,extra_large", "admin adds Tractor and Trailer: it takes its place by weight", tractor.body.data && tractor.body.data.map((t) => t.key));
    const tt = tractor.body.data.find((t) => t.key === "tractor_and_trailer");
    ok(tt.range === "10 t – 20 t" && tt.price_pct === 180, "with its weight range and price", tt);
    const forms = await provider("GET", "/api/transport/vehicles");
    ok(forms.body.sizes.some((x) => x.key === "tractor_and_trailer" && x.label === "Tractor and Trailer" && x.art === "large"), "transporters can choose it for their vehicles", forms.body.sizes);
    const renamed = await admin("PUT", "/api/admin/transport/vehicle-types/tractor_and_trailer", { label: "Tractor + Trailer", art: "extra_large" });
    ok(renamed.status === 200 && renamed.body.data.find((t) => t.key === "tractor_and_trailer").label === "Tractor + Trailer", "admin renames it and changes its picture", renamed.body);
    const hidden = await admin("PUT", "/api/admin/transport/vehicle-types/tractor_and_trailer", { active: 0 });
    ok(hidden.status === 200 && !(await provider("GET", "/api/transport/vehicles")).body.sizes.some((x) => x.key === "tractor_and_trailer"), "a hidden type isn't offered", hidden.body);
    const usedDelete = await admin("DELETE", "/api/admin/transport/vehicle-types/small");
    ok(usedDelete.status === 409 && /Hide it instead/.test(usedDelete.body.message), "a type vehicles use can't be deleted, only hidden", usedDelete.body);
    const gone = await admin("DELETE", "/api/admin/transport/vehicle-types/tractor_and_trailer");
    ok(gone.status === 200 && !gone.body.data.some((t) => t.key === "tractor_and_trailer"), "an unused type is deleted", gone.body);

    // Deleting a vehicle that was used on this delivery: gone from the lists,
    // kept for the delivery's records; adding it again brings it back.
    const [usedRow] = await q("SELECT vehicle_id FROM transport_bookings WHERE id = ?", [bk.id]);
    const usedV = (await q("SELECT id, registration, provider_id FROM transport_vehicles WHERE id = ?", [usedRow.vehicle_id]))[0];
    const ownerOf = usedV && (await q("SELECT email FROM transport_providers WHERE id = ?", [usedV.provider_id]))[0];
    const usedDel = await provider("DELETE", `/api/transport/vehicles/${usedV.id}`);
    ok(usedDel.status === 200, "the provider deletes a vehicle used on a past delivery", { body: usedDel.body, ownerOf });
    const [kept] = await q("SELECT removed_at, status FROM transport_vehicles WHERE id = ?", [usedV.id]);
    ok(kept && kept.removed_at && kept.status === "inactive", "it's kept for the delivery's records, out of use", kept);
    ok(!(await provider("GET", "/api/transport/vehicles")).body.data.some((v) => v.id === usedV.id), "and no longer in their vehicle list");
    const [stillThere] = await q("SELECT vehicle_registration FROM transport_bookings WHERE id = ?", [bk.id]);
    ok(stillThere && stillThere.vehicle_registration === usedV.registration, "the delivery still shows which vehicle did it", stillThere);
    const back = await provider("POST", "/api/transport/vehicles", pf({ registration: usedV.registration, vehicle_type: "Pickup", size_class: "small" }, [["photos", photo, "v.png", "image/png"]]), { form: true });
    ok(back.status === 201 && back.body.data.id === usedV.id, "adding the same plate again brings the vehicle back", back.body);
  } catch (error) {
    failures += 1;
    console.log("  ERROR", error.stack);
  } finally {
    server.close();
    await pool.end().catch(() => {});
    console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
    process.exit(failures ? 1 : 0);
  }
})();
