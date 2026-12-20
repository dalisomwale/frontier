// Push notifications to the app (Expo's push service): every stored
// notification for a buyer, seller or transport provider is also sent to the
// phones they are signed in on, with a sound, so it shows on the lock screen.
// The app registers each phone's token (POST /api/<role>/push-token).
//
// Android phones need Firebase (FCM) credentials uploaded to the Expo project
// (expo.dev > Project > Credentials > Android > FCM V1 service account key).
// EXPO_ACCESS_TOKEN in .env is used if push security is turned on there.
const express = require("express");
const pool = require("../db");

const ROLES = ["buyer", "seller", "transport"];
const EXPO_PUSH = "https://exp.host/--/api/v2/push/send";
const goodToken = (t) => /^(Exponent|Expo)PushToken\[[A-Za-z0-9_-]{10,}\]$/.test(String(t || ""));

// A phone signed in to an account: remember its token (moving it from any
// other account of the same kind, as one phone has one person signed in).
async function register(role, accountId, token, { platform = null, driverId = null } = {}) {
  if (!ROLES.includes(role) || !accountId || !goodToken(token)) return false;
  await pool.query(
    `INSERT INTO push_devices (role, account_id, driver_id, token, platform) VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE account_id = VALUES(account_id), driver_id = VALUES(driver_id), platform = VALUES(platform), last_seen_at = CURRENT_TIMESTAMP`,
    [role, accountId, driverId, token, platform ? String(platform).slice(0, 20) : null],
  );
  return true;
}

async function unregister(role, token) {
  if (!ROLES.includes(role) || !goodToken(token)) return;
  await pool.query("DELETE FROM push_devices WHERE role = ? AND token = ?", [role, token]);
}

// Never throws, never waits for Expo: a notification must not slow down or
// break the action behind it.
function send(role, accountId, row) {
  if (!row || !accountId || process.env.PUSH_NOTIFICATIONS === "off") return;
  (async () => {
    // A transport company's phones and its drivers' phones: a driver gets
    // their own deliveries' alerts and new requests while they're online;
    // the company gets everything.
    const [devices] = role === "transport"
      ? await pool.query(
        `SELECT p.token FROM push_devices p LEFT JOIN transport_drivers d ON d.id = p.driver_id
         WHERE p.role = 'transport' AND p.account_id = ?
           AND (p.driver_id IS NULL OR p.driver_id = ? OR (? = 'request' AND d.is_available = 1 AND d.is_active = 1))`,
        [accountId, row.driver_id || 0, row.type || ""],
      )
      : await pool.query("SELECT token FROM push_devices WHERE role = ? AND account_id = ?", [role, accountId]);
    if (!devices.length) return;
    const messages = devices.map(({ token }) => ({
      to: token,
      title: String(row.title || "Frontier Marketplace").slice(0, 120),
      body: row.body ? String(row.body).slice(0, 240) : undefined,
      sound: "default",
      priority: "high",
      channelId: "alerts",
      data: { role, id: row.id, link: row.link || null, type: row.type || null },
    }));
    const headers = { "Content-Type": "application/json", Accept: "application/json" };
    if (process.env.EXPO_ACCESS_TOKEN) headers.Authorization = `Bearer ${process.env.EXPO_ACCESS_TOKEN}`;
    const res = await fetch(EXPO_PUSH, { method: "POST", headers, body: JSON.stringify(messages), signal: AbortSignal.timeout(10000) });
    const out = await res.json().catch(() => null);
    if (!res.ok) throw new Error((out && out.errors && out.errors[0] && out.errors[0].message) || `HTTP ${res.status}`);
    // Phones that no longer have the app (or this account) are forgotten.
    const gone = ((out && out.data) || [])
      .map((t, i) => (t.status === "error" && t.details && t.details.error === "DeviceNotRegistered" ? devices[i].token : null))
      .filter(Boolean);
    if (gone.length) await pool.query("DELETE FROM push_devices WHERE role = ? AND token IN (?)", [role, gone]);
    const failed = ((out && out.data) || []).find((t) => t.status === "error" && !(t.details && t.details.error === "DeviceNotRegistered"));
    if (failed) console.error(`Push notification (${role}) not delivered: ${failed.message}`);
  })().catch((error) => console.error(`Push notification (${role}) failed: ${error.message}`));
}

// POST /push-token { token, platform } and POST /push-token/remove { token },
// behind the role's own sign-in check. account(req) -> { id, driverId }.
function routes(role, requireAccount, account) {
  const router = express.Router();
  router.post("/push-token", requireAccount, async (req, res, next) => {
    try {
      const who = account(req);
      const ok = await register(role, who.id, req.body && req.body.token, { platform: req.body && req.body.platform, driverId: who.driverId || null });
      res.json({ success: ok });
    } catch (error) {
      next(error);
    }
  });
  // No sign-in needed: signing out calls it after the session may be gone.
  router.post("/push-token/remove", async (req, res, next) => {
    try {
      await unregister(role, req.body && req.body.token);
      res.json({ success: true });
    } catch (error) {
      next(error);
    }
  });
  return router;
}

module.exports = { register, unregister, send, routes, goodToken };
