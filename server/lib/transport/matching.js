// Which transport providers can take a delivery, and sending them the request.
//
// A provider is eligible when, at that moment:
//   1. Frontier approved them and their account is active;
//   2. they are available (their own on/off switch);
//   3. Frontier has switched their coverage on, and both the pickup point and
//      the destination are within their coverage distance of their operating
//      location, by road;
//   4. they have an active vehicle that isn't on another delivery, big enough
//      for the load (Admin > Transport pricing: what each size carries) and at
//      least the size the buyer chose.
// The request goes to the nearest first: ranked by how far the pickup (mostly)
// and the destination are from each provider's base, it is sent to OFFER_WAVE of them;
// when none of those accepts within WAVE_MINUTES (or they all decline), the
// next ones get it (the scheduler checks every 2 minutes).
// The coverage distance is set by the provider (Frontier can switch it off).
// A company with drivers: it counts as available while it or any of its
// drivers is online; with the company itself offline, only online drivers'
// vehicles count, and its coverage is the furthest of its online drivers'
// (each driver's own, or the company's). Which of its drivers then sees the
// request is up to driverRequests().
const pool = require("../../db");
const routing = require("../../services/routing");
const core = require("./core");
const notify = require("./notify");
const { kwacha } = require("../orders");

const OFFER_WAVE = 3;
const WAVE_MINUTES = 10;

// Nearest first: mostly how far the pickup is from each one's base (the drive
// there is empty), then the destination (the way back home).
const rankScore = (x) => (Number(x.pickup_km) || 0) + 0.5 * (Number(x.dest_km) || 0);
const byNearest = (list) => [...list].sort((a, b) => rankScore(a) - rankScore(b));

// Who gets the request now. eligible: ranked; before: provider id -> earlier
// offer status; recentOpen: requests still open that were sent in the last
// WAVE_MINUTES. Those who declined or were taken off it never get it again.
function nextWave(eligible, before, recentOpen, everyone = false) {
  const waiting = eligible.filter((x) => !before.has(x.provider.id) || before.get(x.provider.id) === "withdrawn");
  const fresh = everyone ? waiting : recentOpen ? [] : waiting.slice(0, OFFER_WAVE);
  return { waiting, fresh };
}

// Providers with their free vehicles and what each vehicle carries.
async function providersWithVehicles(conn, { providerIds = null, excludeBooking = 0 } = {}) {
  const [providers] = await conn.query(
    `SELECT * FROM transport_providers ${providerIds ? "WHERE id IN (?)" : ""} ORDER BY id`,
    providerIds ? [providerIds.length ? providerIds : [0]] : [],
  );
  if (!providers.length) return [];
  const [vehicles] = await conn.query(
    `SELECT v.*, EXISTS (SELECT 1 FROM transport_bookings b WHERE b.vehicle_id = v.id AND b.id <> ? AND b.status IN (?)) AS busy
     FROM transport_vehicles v WHERE v.provider_id IN (?) AND v.removed_at IS NULL`,
    [excludeBooking, core.VEHICLE_BUSY, providers.map((p) => p.id)],
  );
  const [cargo] = vehicles.length
    ? await conn.query("SELECT * FROM transport_vehicle_cargo WHERE vehicle_id IN (?)", [vehicles.map((v) => v.id)])
    : [[]];
  const cargoOf = new Map();
  cargo.forEach((c) => {
    if (!cargoOf.has(c.vehicle_id)) cargoOf.set(c.vehicle_id, {});
    cargoOf.get(c.vehicle_id)[c.cargo_key] = Number(c.max_quantity);
  });
  return providers.map((p) => ({
    ...p,
    vehicles: vehicles.filter((v) => v.provider_id === p.id).map((v) => ({ ...v, busy: Boolean(v.busy), cargo: cargoOf.get(v.id) || {} })),
  }));
}

// Every provider with the reasons they can't take this delivery (none =
// eligible). job: { pickup: {lat,lng}, dest: {lat,lng}, load: {key: qty} }.
// Road distances from each provider's operating location come from the
// routing service; when it can't answer, nobody is marked eligible.
// Online drivers of these companies, each with their vehicle and coverage.
async function onlineDrivers(conn, providerIds) {
  if (!providerIds.length) return [];
  const [rows] = await conn.query(
    "SELECT id, provider_id, vehicle_id, coverage_km FROM transport_drivers WHERE provider_id IN (?) AND is_active = 1 AND is_available = 1 AND vehicle_id IS NOT NULL",
    [providerIds],
  );
  return rows;
}

// A company as matching sees it, with its online drivers taken into account.
function withDrivers(p, online) {
  const mine = online.filter((d) => Number(d.provider_id) === Number(p.id));
  if (p.kind !== "company" || !mine.length) return p;
  const own = Number(p.coverage_km) || 0;
  const reach = mine.map((d) => (d.coverage_km === null ? own : Number(d.coverage_km)));
  const coverage = Math.max(p.is_available ? own : 0, ...reach);
  const vehicles = p.is_available ? p.vehicles : p.vehicles.filter((v) => mine.some((d) => Number(d.vehicle_id) === Number(v.id)));
  return { ...p, is_available: 1, coverage_km: coverage > 0 ? coverage : p.coverage_km, vehicles };
}

async function assess(conn, job, { providerIds = null, excludeBooking = 0 } = {}) {
  const raw = await providersWithVehicles(conn, { providerIds, excludeBooking });
  const online = await onlineDrivers(conn, raw.filter((p) => p.kind === "company").map((p) => p.id));
  const list = raw.map((p) => withDrivers(p, online));
  const ctx = await core.fitContext(conn);
  const needs = core.smallestSize(job.load, ctx, job.kg);
  const out = list.map((p) => {
    const reasons = [];
    if (p.status !== "approved") reasons.push(p.status === "pending" ? "Not approved yet" : p.status === "suspended" ? "Suspended" : "Not approved");
    if (!p.is_active) reasons.push("Deactivated by Frontier");
    if (!p.is_available) reasons.push("Marked unavailable");
    if (!p.coverage_active || !(Number(p.coverage_km) > 0)) reasons.push("Coverage not set or switched off by Frontier");
    if (!core.point(p.base_lat, p.base_lng)) reasons.push("No operating location");
    const active = p.vehicles.filter((v) => v.status === "active");
    // Big enough for the load (any size the buyer might choose).
    const suitable = active.filter((v) => core.vehicleSuits(v, { load: job.load, kg: job.kg }, ctx));
    const freeAny = suitable.filter((v) => !v.busy);
    // At least the size the buyer chose (D: vehicle sizes).
    const free = freeAny.filter((v) => core.vehicleSuits(v, job, ctx));
    if (!active.length) reasons.push("No active vehicle");
    else if (!needs) reasons.push("The load is more than one vehicle carries");
    else if (!suitable.length) reasons.push(`No vehicle big enough for this load (needs ${core.sizeLabel(needs)}${needs === core.SIZE_KEYS[core.SIZE_KEYS.length - 1] ? "" : " or bigger"})`);
    else if (!freeAny.length) reasons.push("Vehicles big enough are on other deliveries");
    else if (!free.length) reasons.push(`No free ${core.sizeLabel(job.size) || job.size} or bigger vehicle`);
    // Sizes the buyer could choose that this provider can do: from the
    // smallest that carries the load up to their biggest free vehicle.
    const biggest = Math.max(-1, ...freeAny.map((v) => core.sizeRank(v.size_class)));
    return {
      provider: p,
      vehicles: free,
      sizes: core.SIZE_KEYS.filter((k) => core.sizeFits(k, job.load, ctx, job.kg) && core.sizeRank(k) <= biggest),
      pickup_km: null,
      dest_km: null,
      reasons,
    };
  });
  // Road distance only for those otherwise eligible.
  const check = out.filter((x) => !x.reasons.length);
  if (check.length) {
    let km = null;
    let failure = null;
    try {
      km = await routing.matrix(check.map((x) => core.point(x.provider.base_lat, x.provider.base_lng)), [job.pickup, job.dest]);
    } catch (error) {
      failure = error.message;
    }
    check.forEach((x, i) => {
      if (!km) {
        x.reasons.push(`Road distance unavailable (${failure})`);
        return;
      }
      const [toPickup, toDest] = km[i];
      x.pickup_km = toPickup;
      x.dest_km = toDest;
      const cover = Number(x.provider.coverage_km);
      if (toPickup === null) x.reasons.push("No road route to the pickup point");
      else if (toPickup > cover) x.reasons.push(`Pickup is ${toPickup} km away; coverage is ${cover} km`);
      if (toDest === null) x.reasons.push("No road route to the destination");
      else if (toDest > cover) x.reasons.push(`Destination is ${toDest} km away; coverage is ${cover} km`);
    });
  }
  return out.map((x) => ({ ...x, eligible: !x.reasons.length }));
}

const eligibleOnly = async (conn, job, opts) => (await assess(conn, job, opts)).filter((x) => x.eligible);

async function jobOf(conn, booking) {
  const orders = (await core.bookingOrders(conn, booking.id)).filter((o) => o.status !== "cancelled");
  const ctx = await core.fitContext(conn);
  return {
    orders,
    job: {
      pickup: core.point(booking.pickup_lat, booking.pickup_lng),
      dest: core.point(booking.dest_lat, booking.dest_lng),
      load: core.loadOf(orders),
      kg: core.loadKg(orders, ctx),
      size: booking.vehicle_size || null,
    },
  };
}

// Sends the request to every eligible provider who hasn't had it yet, and
// moves the booking on: Awaiting provider acceptance when someone has it,
// Awaiting reassignment (and the team is told) when nobody can take it.
// Safe to run again (the scheduler does, for new or newly free providers).
// all: send to every eligible provider at once (Frontier's "send now").
async function offer(bookingId, { actor = "system", actorName = null, all: everyone = false } = {}) {
  let sent = [];
  let booking = null;
  let none = false;
  let routeError = null;
  const OPEN = ["payment_confirmed", "awaiting_provider", "awaiting_reassignment"];
  const [[b0]] = await pool.query("SELECT * FROM transport_bookings WHERE id = ?", [bookingId]);
  if (!b0 || !OPEN.includes(b0.status) || b0.on_hold) return { sent: [] };
  // Road distances are looked up before the booking is locked, so a slow
  // routing service never holds up a provider accepting.
  const { job } = await jobOf(pool, b0);
  const all = await assess(pool, job, { excludeBooking: b0.id });
  await core.withBooking(bookingId, async (conn, b) => {
    booking = b;
    if (!OPEN.includes(b.status) || b.on_hold) return;
    if (all.some((x) => x.reasons.some((r) => r.startsWith("Road distance unavailable")))) {
      routeError = all.find((x) => x.reasons.some((r) => r.startsWith("Road distance unavailable"))).reasons.find((r) => r.startsWith("Road distance"));
    }
    const eligible = byNearest(all.filter((x) => x.eligible));
    const [had] = await conn.query("SELECT provider_id, status FROM transport_offers WHERE booking_id = ?", [b.id]);
    const before = new Map(had.map((o) => [o.provider_id, o.status]));
    // Providers who haven't had it, or whose offer was only withdrawn because
    // someone else accepted (the delivery is open again). Never those who
    // declined or were taken off it.
    // In waves: the nearest few, and the next ones only when the requests sent
    // in the last WAVE_MINUTES haven't been taken (declined ones don't wait).
    const [[recent]] = await conn.query(
      "SELECT COUNT(*) AS n FROM transport_offers WHERE booking_id = ? AND status = 'offered' AND offered_at > NOW() - INTERVAL ? MINUTE",
      [b.id, WAVE_MINUTES],
    );
    const { waiting, fresh } = nextWave(eligible, before, Number(recent.n), everyone);
    for (const x of fresh) {
      await conn.query(
        `INSERT INTO transport_offers (booking_id, provider_id, pickup_km, dest_km) VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE status = 'offered', reason = NULL, responded_at = NULL, offered_at = NOW(), pickup_km = VALUES(pickup_km), dest_km = VALUES(dest_km)`,
        [b.id, x.provider.id, x.pickup_km, x.dest_km],
      );
    }
    sent = fresh.map((x) => x.provider.id);
    const open = had.filter((o) => o.status === "offered").length + fresh.length;
    if (fresh.length) {
      const left = waiting.length - fresh.length;
      await core.logEvent(conn, b.id, { event: "offers_sent", actor, actorName, detail: `Request sent to ${fresh.length} ${everyone ? "" : "nearest "}eligible provider${fresh.length === 1 ? "" : "s"}: ${fresh.map((x) => `${x.provider.name} (${x.pickup_km} km to pickup)`).join(", ")}.${left > 0 ? ` ${left} more will get it if they don't accept within ${WAVE_MINUTES} minutes.` : ""}` });
    }
    if (open && b.status !== "awaiting_provider") {
      await core.transition(conn, b, "awaiting_provider", { event: "awaiting_provider", actor, actorName, detail: "Waiting for a provider to accept.", set: { offers_sent_at: { raw: "NOW()" } } });
    } else if (open && fresh.length) {
      await conn.query("UPDATE transport_bookings SET offers_sent_at = COALESCE(offers_sent_at, NOW()) WHERE id = ?", [b.id]);
    } else if (!open && b.status !== "awaiting_reassignment" && !routeError) {
      none = true;
      await core.transition(conn, b, "awaiting_reassignment", {
        event: "no_provider", actor, actorName,
        detail: `No eligible provider right now. ${all.length ? all.map((x) => `${x.provider.name}: ${x.reasons.join("; ")}`).join(" | ").slice(0, 700) : "No providers registered."}`,
      });
    } else if (routeError && b.status === "payment_confirmed") {
      await core.logEvent(conn, b.id, { event: "routing_error", actor: "system", detail: `Could not check providers: ${routeError}. Will try again.` });
    }
  });
  if (!booking) return { sent: [] };
  if (sent.length) {
    const [[b]] = await pool.query("SELECT * FROM transport_bookings WHERE id = ?", [bookingId]);
    for (const id of sent) {
      notify.provider(id, b, {
        request: true,
        title: `New delivery request ${core.bookingRef(b.id)}`,
        body: `${core.pickupPlace(b)} → ${core.destPlace(b)} · ${Number(b.distance_km)} km · ${b.cargo_summary || ""}`.trim(),
        subject: `New delivery request ${core.bookingRef(b.id)}: ${Number(b.distance_km)} km`,
        heading: "A new delivery request for you",
        paragraphs: ["A paid delivery is waiting for a transport provider. The first provider to accept it gets it. Open your dashboard to see the details and choose the vehicle."],
        rows: [
          ["Pickup", core.pickupPlace(b)],
          ["Destination", core.destPlace(b)],
          ["Road distance", `${Number(b.distance_km)} km`],
          ["Load", b.cargo_summary || "-"],
          ["Your earning", kwacha(b.provider_earning)],
        ],
      });
      // An open dashboard shows it straight away as a card sliding in from the top.
      require("../../services/notifications").pingProvider(id, "offer", {
        booking_id: b.id,
        reference: core.bookingRef(b.id),
        from: core.pickupPlace(b),
        to: core.destPlace(b),
        distance_km: Number(b.distance_km),
        cargo: b.cargo_summary || "",
        earning: Number(b.provider_earning),
      });
    }
    notify.live(b, "offers");
  }
  if (none) {
    const [[b]] = await pool.query("SELECT * FROM transport_bookings WHERE id = ?", [bookingId]);
    notify.team(b, {
      subject: `No transport provider for ${core.bookingRef(b.id)}`,
      heading: "A paid delivery has no eligible provider",
      paragraphs: ["No approved, available provider covers this pickup and destination with a suitable free vehicle. Please assign a provider from the delivery page, or contact the customer. The request has not been cancelled."],
      rows: [["Pickup", `${b.pickup_label}, ${core.pickupPlace(b)}`], ["Destination", core.destPlace(b)], ["Distance", `${Number(b.distance_km)} km`], ["Load", b.cargo_summary || "-"]],
    });
    notify.live(b, "no_provider");
  }
  return { sent, none, routeError };
}

// The requests a company's driver sees: of those sent to their company, the
// ones their own vehicle (free, active) can take, within their coverage
// (their own, or the company's), that they haven't declined; and only while
// their Online switch is on. rows: offers joined with their bookings.
async function driverRequests(conn, driver, provider, rows) {
  if (!driver.is_available || !driver.vehicle_id || !rows.length) return [];
  const [declined] = await conn.query("SELECT booking_id FROM transport_driver_declines WHERE driver_id = ? AND booking_id IN (?)", [driver.id, rows.map((r) => r.id)]);
  const no = new Set(declined.map((x) => Number(x.booking_id)));
  const reach = driver.coverage_km === null || driver.coverage_km === undefined ? Number(provider.coverage_km) || 0 : Number(driver.coverage_km);
  const ctx = await core.fitContext(conn);
  const out = [];
  for (const b of rows) {
    if (no.has(Number(b.id))) continue;
    if (reach && ((b.pickup_km !== null && Number(b.pickup_km) > reach) || (b.dest_km !== null && Number(b.dest_km) > reach))) continue;
    const [p] = await providersWithVehicles(conn, { providerIds: [provider.id], excludeBooking: b.id });
    const v = p && p.vehicles.find((x) => Number(x.id) === Number(driver.vehicle_id));
    if (!v || v.status !== "active" || v.busy) continue;
    const { job } = await jobOf(conn, b);
    if (!core.vehicleSuits(v, job, ctx)) continue;
    out.push(b);
  }
  return out;
}

module.exports = { assess, eligibleOnly, offer, jobOf, providersWithVehicles, byNearest, nextWave, driverRequests, OFFER_WAVE, WAVE_MINUTES };
