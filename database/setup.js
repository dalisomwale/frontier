#!/usr/bin/env node
// Database setup & migration for Frontier Marketplace v2.
//
//   npm run db:setup
//
// Safe to run on every deploy. It:
//   1. creates the database if it does not exist (when the MySQL user may);
//   2. archives v1 tables (users, listings, messages, ...) by renaming them to
//      legacy_v1_* - nothing is dropped, so old data can still be inspected;
//   3. creates the v2 tables (schema.sql) if they are missing;
//   4. carries v1 admin accounts (users.role = 'admin') across into `admins`,
//      keeping their existing password hashes so they can still sign in;
//   5. upgrades earlier v2 databases to animal categories (Animal ->
//      Production Purpose -> Breed): existing purposes become Cattle's;
//   6. seeds the animal / purpose / breed reference list when the animals
//      table is empty (new install, or the first upgrade to animals).
require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });

const fs = require("fs");
const path = require("path");
const mysql = require("mysql2/promise");

const DB_NAME = process.env.DB_NAME || "frontier_marketplace";
const LEGACY_PREFIX = "legacy_v1_";
const LEGACY_TABLES = [
  "reports",
  "favorites",
  "messages",
  "listing_documents",
  "listing_media",
  "inquiries",
  "listings",
  "users",
];

function readSql(file) {
  return fs.readFileSync(path.join(__dirname, file), "utf8");
}

async function tableExists(conn, table) {
  const [rows] = await conn.query(
    "SELECT 1 FROM information_schema.tables WHERE table_schema = ? AND table_name = ?",
    [DB_NAME, table],
  );
  return rows.length > 0;
}

async function columnExists(conn, table, column) {
  const [rows] = await conn.query(
    "SELECT 1 FROM information_schema.columns WHERE table_schema = ? AND table_name = ? AND column_name = ?",
    [DB_NAME, table, column],
  );
  return rows.length > 0;
}

// Foreign key names must be unique across the whole database in MySQL, and
// the archived v1 tables (legacy_v1_*) still hold some of the old names.
// Returns `base`, or the first free variant of it.
async function freeConstraintName(conn, base) {
  for (let n = 1; n < 20; n++) {
    const name = n === 1 ? base : `${base}_${n}`;
    const [rows] = await conn.query(
      "SELECT 1 FROM information_schema.table_constraints WHERE constraint_schema = ? AND constraint_name = ?",
      [DB_NAME, name],
    );
    if (!rows.length) return name;
  }
  throw new Error(`No free constraint name for ${base}`);
}

async function main() {
  const base = {
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    multipleStatements: true,
    charset: "utf8mb4",
  };

  const server = await mysql.createConnection(base);
  try {
    await server.query(
      `CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
  } catch (error) {
    console.warn(
      `Could not create database "${DB_NAME}" (${error.code}). Continuing, assuming it already exists.`,
    );
  }
  await server.end();

  const conn = await mysql.createConnection({ ...base, database: DB_NAME });
  console.log(`Connected to ${base.host}:${base.port}/${DB_NAME}`);

  // --- 1. Archive v1 tables -------------------------------------------------
  // v1's `inquiries` had buyer_id/seller_id; v2's does not. Only archive it
  // when it is the v1 shape, so re-running this script never touches v2 data.
  const legacyInquiries =
    (await tableExists(conn, "inquiries")) &&
    (await columnExists(conn, "inquiries", "buyer_id"));

  const toArchive = [];
  for (const table of LEGACY_TABLES) {
    if (table === "inquiries" && !legacyInquiries) continue;
    if (await tableExists(conn, table)) toArchive.push(table);
  }

  if (toArchive.length) {
    await conn.query("SET FOREIGN_KEY_CHECKS = 0");
    for (const table of toArchive) {
      let target = LEGACY_PREFIX + table;
      if (await tableExists(conn, target)) target += `_${Date.now()}`;
      await conn.query(`RENAME TABLE \`${table}\` TO \`${target}\``);
      console.log(`  archived v1 table ${table} -> ${target}`);
    }
    await conn.query("SET FOREIGN_KEY_CHECKS = 1");
  }

  // Feed (and Pets) arrive with the animals.kind column: seeded once, when
  // the column is first added or on a new install, then managed in the admin.
  const upgradingToFeed = (await tableExists(conn, "animals")) && !(await columnExists(conn, "animals", "kind"));

  // --- 2. v2 schema ---------------------------------------------------------
  await conn.query(readSql("schema.sql"));
  console.log("Schema is up to date.");

  // Decided before step 4 adds "Cattle", so an upgrade still gets the
  // other animals seeded.
  const [[{ animalCount }]] = await conn.query("SELECT COUNT(*) AS animalCount FROM animals");
  const seedTaxonomy = Number(animalCount) === 0;

  // --- 3. Carry v1 admins across -------------------------------------------
  const legacyUsers = LEGACY_PREFIX + "users";
  if (await tableExists(conn, legacyUsers)) {
    const [result] = await conn.query(
      `INSERT IGNORE INTO admins (name, email, password_hash, created_at)
       SELECT name, LOWER(email), password_hash, created_at FROM \`${legacyUsers}\`
       WHERE role = 'admin' AND status = 'active'`,
    );
    if (result.affectedRows) {
      console.log(`  carried over ${result.affectedRows} v1 admin account(s)`);
    }
  }

  // --- 4. Upgrade to animal categories -------------------------------------
  // Databases set up before animals existed have categories (Dairy, Beef,
  // Dual-Purpose) without an animal. They were all cattle, so attach them
  // to "Cattle"; breeds and listings keep pointing at the same rows.
  if (!(await columnExists(conn, "categories", "animal_id"))) {
    await conn.query(
      `INSERT IGNORE INTO animals (name, description, sort_order)
       VALUES ('Cattle', 'Dairy, beef and dual-purpose cattle.', 1)`,
    );
    const [[cattle]] = await conn.query("SELECT id FROM animals WHERE name = 'Cattle'");
    await conn.query("ALTER TABLE categories ADD COLUMN animal_id INT UNSIGNED NULL AFTER id");
    await conn.query("UPDATE categories SET animal_id = ?", [cattle.id]);
    await conn.query(
      `ALTER TABLE categories
         MODIFY animal_id INT UNSIGNED NOT NULL,
         ADD CONSTRAINT fk_categories_animal FOREIGN KEY (animal_id)
           REFERENCES animals(id) ON DELETE RESTRICT ON UPDATE CASCADE,
         ADD UNIQUE KEY uniq_categories_animal_name (animal_id, name)`,
    );
    const [oldIndex] = await conn.query(
      "SHOW INDEX FROM categories WHERE Key_name = 'uniq_categories_name'",
    );
    if (oldIndex.length) await conn.query("ALTER TABLE categories DROP INDEX uniq_categories_name");
    console.log("  upgraded categories to production purposes under Cattle");
  }

  // livestock_type was a cattle-only list; it now depends on the animal.
  const [[typeColumn]] = await conn.query(
    `SELECT DATA_TYPE AS type FROM information_schema.columns
     WHERE table_schema = ? AND table_name = 'livestock' AND column_name = 'livestock_type'`,
    [DB_NAME],
  );
  if (typeColumn && typeColumn.type === "enum") {
    await conn.query("ALTER TABLE livestock MODIFY livestock_type VARCHAR(40) NULL");
    console.log("  livestock type is now per animal");
  }

  if (!(await columnExists(conn, "inquiries", "animal_name"))) {
    await conn.query("ALTER TABLE inquiries ADD COLUMN animal_name VARCHAR(100) NULL AFTER livestock_title");
    await conn.query("UPDATE inquiries SET animal_name = 'Cattle' WHERE animal_name IS NULL");
    console.log("  inquiries now record the animal");
  }

  // Listings record when they were published and whether they are verified.
  if (!(await columnExists(conn, "livestock", "published_at"))) {
    await conn.query("ALTER TABLE livestock ADD COLUMN published_at DATETIME NULL AFTER status");
    await conn.query("UPDATE livestock SET published_at = created_at WHERE status = 'published'");
    console.log("  listings now record their publish date");
  }
  if (!(await columnExists(conn, "livestock", "verification"))) {
    await conn.query(
      "ALTER TABLE livestock ADD COLUMN verification ENUM('unverified', 'verified') NOT NULL DEFAULT 'unverified' AFTER published_at",
    );
    console.log("  listings can now be marked verified");
  }

  // Sellers (admin only). The sellers table itself comes from schema.sql;
  // existing listings and inquiries get a link to it.
  if (!(await columnExists(conn, "livestock", "seller_id"))) {
    const fk = await freeConstraintName(conn, "fk_livestock_seller");
    await conn.query(
      `ALTER TABLE livestock ADD COLUMN seller_id INT UNSIGNED NULL AFTER verification,
         ADD INDEX idx_livestock_seller (seller_id),
         ADD CONSTRAINT ${fk} FOREIGN KEY (seller_id) REFERENCES sellers(id) ON DELETE SET NULL`,
    );
    console.log("  listings can now be linked to a seller");
  }
  if (!(await columnExists(conn, "inquiries", "seller_id"))) {
    const fk = await freeConstraintName(conn, "fk_inquiries_seller_ref");
    await conn.query(
      `ALTER TABLE inquiries ADD COLUMN seller_id INT UNSIGNED NULL AFTER breed_name,
         ADD COLUMN seller_name VARCHAR(150) NULL AFTER seller_id,
         ADD INDEX idx_inquiries_seller (seller_id),
         ADD CONSTRAINT ${fk} FOREIGN KEY (seller_id) REFERENCES sellers(id) ON DELETE SET NULL`,
    );
    console.log("  inquiries now record the seller");
  }

  // Seller accounts (self-registration), listing review and inquiry
  // forwarding.
  const addColumns = async (table, columns, message) => {
    let added = false;
    for (const [name, definition] of columns) {
      if (!(await columnExists(conn, table, name))) {
        await conn.query(`ALTER TABLE ${table} ADD COLUMN ${name} ${definition}`);
        added = true;
      }
    }
    if (added) console.log(`  ${message}`);
  };
  await addColumns("sellers", [
    ["password_hash", "VARCHAR(255) NULL AFTER status"],
    ["account_status", "ENUM('pending', 'approved', 'rejected') NULL AFTER password_hash"],
    ["account_note", "VARCHAR(500) NULL AFTER account_status"],
    ["approved_at", "DATETIME NULL AFTER account_note"],
    ["last_login_at", "DATETIME NULL AFTER approved_at"],
  ], "sellers can now register and sign in");
  await addColumns("livestock", [
    ["review_status", "ENUM('approved', 'pending', 'rejected') NOT NULL DEFAULT 'approved' AFTER seller_id"],
    ["review_note", "VARCHAR(500) NULL AFTER review_status"],
    ["submitted_at", "DATETIME NULL AFTER review_note"],
  ], "listings can now be submitted for review");
  await addColumns("livestock", [
    ["price", "DECIMAL(12,2) NULL AFTER quantity"],
    ["price_unit", "ENUM('head', 'lot', 'bale', 'tonne', 'load', 'item') NOT NULL DEFAULT 'head' AFTER price"],
    ["price_negotiable", "TINYINT(1) NOT NULL DEFAULT 0 AFTER price_unit"],
  ], "listings can now have a price");
  await addColumns("livestock", [
    ["went_live_at", "DATETIME NULL AFTER published_at"],
  ], "listings remember when they first went live");
  await conn.query("UPDATE livestock SET went_live_at = published_at WHERE went_live_at IS NULL AND published_at IS NOT NULL");
  if (await tableExists(conn, "orders")) {
    await addColumns("orders", [
      ["mobile_operator", "ENUM('airtel', 'mtn', 'zamtel') NULL AFTER payment_method"],
      ["payment_phone", "VARCHAR(30) NULL AFTER mobile_operator"],
      ["payment_bank", "VARCHAR(80) NULL AFTER payment_phone"],
      ["payment_account", "VARCHAR(30) NULL AFTER payment_bank"],
      ["card_brand", "VARCHAR(20) NULL AFTER payment_account"],
      ["card_last4", "CHAR(4) NULL AFTER card_brand"],
    ], "orders now record how the buyer will pay");
    await addColumns("orders", [
      ["payment_status", "ENUM('unpaid', 'pending', 'paid', 'failed') NOT NULL DEFAULT 'unpaid' AFTER card_last4"],
      ["payment_reference", "VARCHAR(64) NULL AFTER payment_status"],
      ["payment_provider_ref", "VARCHAR(80) NULL AFTER payment_reference"],
      ["payment_failure", "VARCHAR(255) NULL AFTER payment_provider_ref"],
      ["payment_attempts", "TINYINT UNSIGNED NOT NULL DEFAULT 0 AFTER payment_failure"],
      ["payment_checked_at", "DATETIME NULL AFTER payment_attempts"],
      ["paid_at", "DATETIME NULL AFTER payment_checked_at"],
      ["public_token", "CHAR(32) NULL AFTER paid_at"],
      ["payment_reminder_at", "DATETIME NULL AFTER public_token"],
    ], "orders can now be paid by mobile money on the website (Lenco)");
    await addColumns("orders", [
      ["checkout_id", "INT UNSIGNED NULL AFTER payment_reminder_at, ADD INDEX idx_orders_checkout (checkout_id)"],
    ], "orders can now be grouped into one cart checkout");
    await addColumns("orders", [
      ["hold_until", "DATETIME NULL AFTER stock_deducted"],
    ], "items can be held while a buyer pays");
    await addColumns("checkouts", [
      ["payment_provider", "VARCHAR(20) NULL AFTER payment_status"],
      ["payment_url", "VARCHAR(500) NULL AFTER payment_provider"],
      ["payment_started_at", "DATETIME NULL AFTER payment_checked_at"],
      ["payment_alert_at", "DATETIME NULL AFTER payment_started_at"],
      ["payment_check_error", "VARCHAR(255) NULL AFTER payment_alert_at"],
      ["failure_emailed_ref", "VARCHAR(40) NULL AFTER payment_check_error"],
      ["terms_accepted_at", "DATETIME NULL AFTER failure_emailed_ref"],
    ], "cart checkouts can record the payment provider");
    await addColumns("checkouts", [
      ["payment_method", "ENUM('mobile_money', 'card', 'bank_transfer') NOT NULL DEFAULT 'mobile_money' AFTER payment_status"],
    ], "cart checkouts can be paid by card or bank transfer");
    const [[paymentColumn]] = await conn.query(
      "SELECT COLUMN_TYPE AS type FROM information_schema.columns WHERE table_schema = ? AND table_name = 'orders' AND column_name = 'payment_method'",
      [DB_NAME],
    );
    if (paymentColumn && !paymentColumn.type.includes("'card'")) {
      await conn.query("ALTER TABLE orders MODIFY payment_method ENUM('mobile_money', 'bank_transfer', 'card') NOT NULL DEFAULT 'mobile_money'");
      console.log("  orders can now be paid by card");
    }
  }
  await addColumns("checkouts", [
    ["buyer_id", "INT UNSIGNED NULL AFTER public_token, ADD INDEX idx_checkouts_buyer (buyer_id)"],
  ], "checkouts can belong to a buyer account");
  await addColumns("orders", [
    ["buyer_id", "INT UNSIGNED NULL AFTER seller_notified_at, ADD INDEX idx_orders_buyer (buyer_id)"],
    ["handover_method", "ENUM('collected', 'delivered') NULL AFTER buyer_id"],
    ["handed_over_at", "DATETIME NULL AFTER handover_method"],
    ["handed_over_by", "VARCHAR(150) NULL AFTER handed_over_at"],
    ["received_at", "DATETIME NULL AFTER handed_over_by"],
    ["received_note", "VARCHAR(500) NULL AFTER received_at"],
  ], "orders record the handover and the buyer's confirmation");
  await addColumns("orders", [
    ["sent_method", "ENUM('collected', 'delivered') NULL AFTER received_note"],
    ["sent_at", "DATETIME NULL AFTER sent_method"],
    ["sent_by", "VARCHAR(150) NULL AFTER sent_at"],
    ["sent_note", "VARCHAR(500) NULL AFTER sent_by"],
  ], "orders record the seller's delivery or collection, with photos");
  await addColumns("order_receipt_photos", [
    ["party", "ENUM('buyer', 'seller') NOT NULL DEFAULT 'buyer' AFTER order_id"],
  ], "order photos say who took them");
  await addColumns("orders", [
    ["seller_paid_at", "DATETIME NULL AFTER sent_note"],
    ["seller_paid_by", "VARCHAR(150) NULL AFTER seller_paid_at"],
    ["seller_paid_ref", "VARCHAR(150) NULL AFTER seller_paid_by"],
  ], "orders record when Frontier paid the seller");
  // Transport: sellers' pickup points, orders carried by a transport
  // booking, and checkouts that include transport (fee kept apart from the
  // product total).
  await addColumns("sellers", [
    ["pickup_district", "VARCHAR(80) NULL AFTER address"],
    ["pickup_address", "VARCHAR(255) NULL AFTER pickup_district"],
    ["pickup_lat", "DECIMAL(9,6) NULL AFTER pickup_address"],
    ["pickup_lng", "DECIMAL(9,6) NULL AFTER pickup_lat"],
  ], "sellers can set a pickup point for transport");
  await addColumns("sellers", [
    ["supplier_slug", "VARCHAR(40) NULL AFTER notes, ADD INDEX idx_sellers_supplier (supplier_slug)"],
  ], "sellers can be linked to a trusted supplier");
  await addColumns("livestock", [
    ["supplier_slug", "VARCHAR(40) NULL AFTER seller_id, ADD INDEX idx_livestock_supplier (supplier_slug)"],
  ], "listings can be ticked for a trusted supplier");
  // Pickup points: a name for the seller's main one, and which pickup point
  // (store branch, seller_pickups from schema.sql) each listing is collected from.
  await addColumns("sellers", [
    ["pickup_name", "VARCHAR(80) NULL AFTER address"],
  ], "sellers can name their main pickup point");
  await addColumns("livestock", [
    ["pickup_id", "INT UNSIGNED NULL AFTER seller_id, ADD INDEX idx_livestock_pickup (pickup_id)"],
  ], "listings say which pickup point they are collected from");
  {
    const [[col]] = await conn.query("SELECT IS_NULLABLE AS n FROM information_schema.columns WHERE table_schema = ? AND table_name = 'seller_pickups' AND column_name = 'name'", [DB_NAME]);
    if (col && col.n === "NO") {
      await conn.query("ALTER TABLE seller_pickups MODIFY name VARCHAR(80) NULL");
      console.log("  + store branches no longer need a name");
    }
  }
  // Trusted suppliers (table from schema.sql): the first four when it's new.
  if (await require("../server/lib/suppliers").seedSuppliers(conn)) console.log("  + trusted suppliers added (Novatek, Farmers Barn, Farmfeed, Livestock Services)");
  await addColumns("orders", [
    ["transport_booking_id", "INT UNSIGNED NULL AFTER seller_paid_ref, ADD INDEX idx_orders_transport (transport_booking_id)"],
  ], "orders can be carried by a transport provider");
  await addColumns("checkouts", [
    ["delivery_option", "ENUM('collect', 'transport') NOT NULL DEFAULT 'collect' AFTER total"],
    ["transport_total", "DECIMAL(12,2) NOT NULL DEFAULT 0 AFTER delivery_option"],
  ], "checkouts can include transport");
  // Bookings keep the chosen vehicle's details as they were at the time, and
  // can be held back from providers until the team sends them.
  await addColumns("transport_bookings", [
    ["vehicle_registration", "VARCHAR(30) NULL AFTER provider_paid_by"],
    ["vehicle_type", "VARCHAR(60) NULL AFTER vehicle_registration"],
    ["on_hold", "TINYINT(1) NOT NULL DEFAULT 0 AFTER vehicle_type"],
  ], "transport bookings record the vehicle used");
  // Vehicle sizes (Small to Extra Large): providers set them, buyers choose one.
  await addColumns("transport_vehicles", [
    ["size_class", "VARCHAR(30) NULL AFTER vehicle_type"],
  ], "vehicles have a size");
  await addColumns("transport_bookings", [
    ["vehicle_size", "VARCHAR(30) NULL AFTER cargo_summary"],
  ], "deliveries record the vehicle size the buyer chose");
  // Rates per vehicle type (Admin > Transport pricing, "Rates per vehicle type").
  if (await tableExists(conn, "transport_vehicle_types")) {
    await addColumns("transport_vehicle_types", [
      ["base_fee", "DECIMAL(12,2) NOT NULL DEFAULT 0 AFTER price_pct"],
      ["per_km", "DECIMAL(10,2) NOT NULL DEFAULT 0 AFTER base_fee"],
      ["per_min", "DECIMAL(10,2) NOT NULL DEFAULT 0 AFTER per_km"],
      ["per_kg", "DECIMAL(10,4) NOT NULL DEFAULT 0 AFTER per_min"],
      ["min_fee", "DECIMAL(12,2) NOT NULL DEFAULT 0 AFTER per_kg"],
    ], "vehicle types can have their own rates (per km, per minute, per kg)");
  }
  await addColumns("transport_bookings", [
    ["pricing_mode", "VARCHAR(10) NULL AFTER per_km"],
    ["per_min", "DECIMAL(10,2) NULL AFTER pricing_mode"],
    ["per_kg", "DECIMAL(10,4) NULL AFTER per_min"],
    ["min_fee", "DECIMAL(12,2) NULL AFTER per_kg"],
    ["load_kg", "INT UNSIGNED NULL AFTER min_fee"],
  ], "deliveries record the rates they were priced with");
  // Providers state how far they'd like to travel; Frontier sets the coverage.
  await addColumns("transport_providers", [
    ["preferred_coverage_km", "DECIMAL(7,1) NULL AFTER coverage_active"],
    ["preferred_coverage_at", "DATETIME NULL AFTER preferred_coverage_km"],
  ], "transport providers can state a preferred coverage");
  // Vehicle types are managed by Frontier (transport_vehicle_types), so the
  // type columns hold any type's key rather than a fixed list.
  for (const [table, column] of [["transport_vehicles", "size_class"], ["transport_bookings", "vehicle_size"]]) {
    const [[col]] = await conn.query("SELECT COLUMN_TYPE AS type FROM information_schema.columns WHERE table_schema = ? AND table_name = ? AND column_name = ?", [DB_NAME, table, column]);
    if (col && /^enum/i.test(col.type)) {
      await conn.query(`ALTER TABLE ${table} MODIFY ${column} VARCHAR(30) NULL`);
      console.log(`  ${table}.${column} takes any vehicle type`);
    }
  }
  // Company drivers (D: drivers): the delivery records which one does it.
  await addColumns("transport_bookings", [
    ["driver_id", "INT UNSIGNED NULL AFTER vehicle_id, ADD INDEX idx_tb_driver (driver_id, status)"],
  ], "deliveries record the company driver");
  // Each company driver has their own vehicle and their own papers.
  await addColumns("transport_drivers", [
    ["vehicle_id", "INT UNSIGNED NULL AFTER licence_number, ADD UNIQUE KEY uq_td_vehicle (vehicle_id)"],
  ], "each driver has their vehicle");
  await addColumns("transport_provider_documents", [
    ["driver_id", "INT UNSIGNED NULL AFTER provider_id, ADD INDEX idx_tp_documents_driver (driver_id)"],
  ], "drivers have their own documents");
  const [[partyColumn]] = await conn.query(
    "SELECT COLUMN_TYPE AS type FROM information_schema.columns WHERE table_schema = ? AND table_name = 'order_receipt_photos' AND column_name = 'party'",
    [DB_NAME],
  );
  if (partyColumn && !partyColumn.type.includes("'payout'")) {
    await conn.query("ALTER TABLE order_receipt_photos MODIFY party ENUM('buyer', 'seller', 'payout') NOT NULL DEFAULT 'buyer'");
    console.log("  order photos can hold proof of payment to the seller");
  }
  await addColumns("inquiries", [
    ["forwarded_at", "DATETIME NULL AFTER seller_name"],
    ["forward_message", "TEXT NULL AFTER forwarded_at"],
    ["seller_reply", "TEXT NULL AFTER forward_message"],
    ["seller_replied_at", "DATETIME NULL AFTER seller_reply"],
    ["seller_seen_at", "DATETIME NULL AFTER seller_replied_at"],
  ], "inquiries can now be forwarded to sellers");
  // Messages sent before conversations existed become the first entries.
  const [[{ threads }]] = await conn.query("SELECT COUNT(*) AS threads FROM inquiry_messages");
  if (!Number(threads)) {
    const [moved] = await conn.query(
      `INSERT INTO inquiry_messages (inquiry_id, sender, body, to_seller, created_at)
       SELECT id, 'admin', forward_message, 1, forwarded_at FROM inquiries WHERE forward_message IS NOT NULL`,
    );
    await conn.query(
      `INSERT INTO inquiry_messages (inquiry_id, sender, body, created_at)
       SELECT id, 'seller', seller_reply, seller_replied_at FROM inquiries WHERE seller_reply IS NOT NULL`,
    );
    if (moved.affectedRows) console.log("  earlier seller messages moved into conversations");
  }
  for (const [index, column] of [["idx_sellers_email", "email"], ["idx_sellers_account", "account_status"]]) {
    const [found] = await conn.query(
      "SELECT 1 FROM information_schema.statistics WHERE table_schema = ? AND table_name = 'sellers' AND index_name = ?",
      [DB_NAME, index],
    );
    if (!found.length) await conn.query(`ALTER TABLE sellers ADD INDEX ${index} (${column})`);
  }
  {
    const [found] = await conn.query(
      "SELECT 1 FROM information_schema.statistics WHERE table_schema = ? AND table_name = 'livestock' AND index_name = 'idx_livestock_review'",
      [DB_NAME],
    );
    if (!found.length) await conn.query("ALTER TABLE livestock ADD INDEX idx_livestock_review (review_status)");
  }

  // Photos for animal categories and production purposes (shown as tiles on
  // the website, uploaded in Admin > Animals & Purposes).
  for (const table of ["animals", "categories"]) {
    if (!(await columnExists(conn, table, "image_path"))) {
      await conn.query(`ALTER TABLE ${table} ADD COLUMN image_path VARCHAR(500) NULL AFTER description`);
      console.log(`  ${table} can now have a photo`);
    }
  }

  // Production purposes now have several photos (category_images) that the
  // website slides through. Carry each single photo across as the first one.
  if (await columnExists(conn, "categories", "image_path")) {
    const [moved] = await conn.query(
      `INSERT INTO category_images (category_id, image_path, sort_order)
       SELECT c.id, c.image_path, 0 FROM categories c
       WHERE c.image_path IS NOT NULL
         AND NOT EXISTS (SELECT 1 FROM category_images ci
                         WHERE ci.category_id = c.id AND ci.image_path = c.image_path)`,
    );
    await conn.query("UPDATE categories SET image_path = NULL WHERE image_path IS NOT NULL");
    if (moved.affectedRows) console.log(`  moved ${moved.affectedRows} purpose photo(s) into the slideshow table`);
  }

  if (upgradingToFeed) {
    await conn.query(
      "ALTER TABLE animals ADD COLUMN kind ENUM('livestock', 'feed') NOT NULL DEFAULT 'livestock' AFTER image_path",
    );
  }

  // --- 5. Reference data ----------------------------------------------------
  if (seedTaxonomy) {
    await conn.query(readSql("seed-taxonomy.sql"));
    const [[seeded]] = await conn.query(
      `SELECT (SELECT COUNT(*) FROM animals) AS animals,
              (SELECT COUNT(*) FROM categories) AS purposes,
              (SELECT COUNT(*) FROM breeds) AS breeds`,
    );
    console.log(
      `Reference data: ${seeded.animals} animals, ${seeded.purposes} production purposes, ${seeded.breeds} breeds.`,
    );
  } else {
    console.log("Animals already present - reference seed skipped.");
  }
  if (seedTaxonomy || upgradingToFeed) {
    await conn.query(readSql("seed-feed.sql"));
    const [[feed]] = await conn.query(
      "SELECT COUNT(*) AS types, (SELECT COUNT(*) FROM categories c JOIN animals a ON a.id = c.animal_id WHERE a.kind = 'feed') AS stages FROM animals WHERE kind = 'feed'",
    );
    console.log(`Feed: ${feed.types} feed types with ${feed.stages} stages, and Pets added.`);
  }

  // Farm supplies (Phase 1): manure & compost and farm equipment beside
  // livestock and feed, sold per bale, tonne, truck load or item too.
  for (const [table, column, type, has] of [
    ["animals", "kind", "ENUM('livestock', 'feed', 'manure', 'equipment')", "'manure'"],
    ["livestock", "price_unit", "ENUM('head', 'lot', 'bale', 'tonne', 'load', 'item')", "'item'"],
    ["orders", "price_unit", "ENUM('head', 'lot', 'bale', 'tonne', 'load', 'item')", "'item'"],
  ]) {
    const [[col]] = await conn.query("SELECT COLUMN_TYPE AS type, COLUMN_DEFAULT AS def FROM information_schema.columns WHERE table_schema = ? AND table_name = ? AND column_name = ?", [DB_NAME, table, column]);
    if (col && !col.type.includes(has)) {
      await conn.query(`ALTER TABLE ${table} MODIFY ${column} ${type} NOT NULL DEFAULT '${column === "kind" ? "livestock" : "head"}'`);
      console.log(`  ${table}.${column} takes the farm supply values`);
    }
  }
  await addColumns("livestock", [
    ["weight_min", "DECIMAL(8,2) NULL AFTER age_months"],
    ["weight_max", "DECIMAL(8,2) NULL AFTER weight_min"],
  ], "listings have a weight per animal or bag");
  await addColumns("livestock", [
    ["item_condition", "ENUM('new', 'used') NULL AFTER weight_max"],
  ], "farm equipment can be new or used");
  const [[supplies]] = await conn.query("SELECT COUNT(*) AS n FROM animals WHERE kind IN ('manure', 'equipment')");
  if (!Number(supplies.n)) {
    await conn.query(readSql("seed-supplies.sql"));
    console.log("Farm supplies: Hay & Fodder, Manure & Compost and Farm Equipment categories added.");
  }

  // --- 6. Retired reference data ------------------------------------------
  // "Indigenous/Local" production purposes were dropped from the taxonomy.
  // Remove them (and their breeds) where nothing uses them; if a listing
  // already uses one, disable it instead so that listing isn't broken.
  const [retired] = await conn.query(
    `SELECT c.id, a.name AS animal,
       (SELECT COUNT(*) FROM livestock l WHERE l.category_id = c.id) AS used
     FROM categories c JOIN animals a ON a.id = c.animal_id
     WHERE c.name = 'Indigenous/Local'`,
  );
  for (const purpose of retired) {
    if (Number(purpose.used) === 0) {
      await conn.query("DELETE FROM breeds WHERE category_id = ?", [purpose.id]);
      await conn.query("DELETE FROM categories WHERE id = ?", [purpose.id]);
      console.log(`  removed ${purpose.animal} > Indigenous/Local`);
      if (purpose.animal === "Poultry") {
        // Close the gap it left in poultry's display order.
        await conn.query(
          `UPDATE categories c JOIN animals a ON a.id = c.animal_id
           SET c.sort_order = 4
           WHERE a.name = 'Poultry' AND c.name = 'Breeding' AND c.sort_order = 5`,
        );
      }
    } else {
      const [result] = await conn.query(
        "UPDATE categories SET status = 'disabled' WHERE id = ? AND status <> 'disabled'",
        [purpose.id],
      );
      if (result.affectedRows) {
        console.log(`  disabled ${purpose.animal} > Indigenous/Local (used by ${purpose.used} listing(s) - edit them, then delete it in Admin)`);
      }
    }
  }
  // Seeded animal descriptions that mentioned "indigenous" (left alone if an
  // admin has since rewritten them).
  for (const [name, from, to] of [
    ["Goats", "Meat, dairy, dual-purpose and indigenous goats.", "Meat, dairy and dual-purpose goats."],
    ["Sheep", "Meat, wool, dual-purpose and indigenous sheep.", "Meat, wool and dual-purpose sheep."],
    ["Pigs", "Meat, commercial and indigenous pigs.", "Meat and commercial pigs."],
    ["Poultry", "Layers, broilers, dual-purpose, indigenous and breeding stock.", "Layers, broilers, dual-purpose and breeding stock."],
  ]) {
    await conn.query("UPDATE animals SET description = ? WHERE name = ? AND description = ?", [to, name, from]);
  }

  const [[{ admins }]] = await conn.query(
    "SELECT COUNT(*) AS admins FROM admins",
  );
  await conn.end();

  console.log("\nDatabase ready.");
  if (Number(admins) === 0) {
    console.log(
      "No administrator exists yet. Create one with:  npm run create-admin",
    );
  }
}

main().catch((error) => {
  console.error("\nDatabase setup failed:", error.message);
  process.exit(1);
});
