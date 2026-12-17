#!/usr/bin/env node
// Checks place search for the maps (the address -> pin lookup at checkout).
//
//   npm run maps:check                 searches "Kabulonga, Lusaka"
//   npm run maps:check -- "Cairo Road"  searches what you give it
//
// Asks each Google service the maps use (the address search, the
// suggestions while typing, the place search and the pin -> address lookup)
// and shows its real answer or error. Nothing is changed.
require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });
require("dns").setDefaultResultOrder("ipv4first"); // as the server does
const https = require("https");
const routing = require("../server/services/routing");

const q = process.argv.slice(2).join(" ").trim() || "Kabulonga, Lusaka";
const show = (rows) => (rows.length ? rows.slice(0, 4).map((r) => `    ${r.label}${r.lat != null ? `  (${r.lat}, ${r.lng})` : ""}`).join("\n") : "    (nothing found)");
let broken = 0;

async function check(label, fn, tip) {
  console.log(`\n${label}:`);
  try {
    const out = await fn();
    console.log(Array.isArray(out) ? show(out) : `    ${out ? out.label : "(nothing found)"}`);
    return out;
  } catch (error) {
    broken += 1;
    console.log(`    FAILED: ${error.message}`);
    // Google's bare HTML 403 page: the network address is blocked (see the
    // connection test). "Permission denied on the service": the key isn't
    // allowed this service (its API restrictions) or the project can't use it.
    if (/Error 403 \(Forbidden\)/i.test(error.message)) {
      console.log("    Google blocked this request by the server's network address, before reading the key: see the connection test at the top.");
    } else if (/Permission denied on the service/i.test(error.message)) {
      console.log(`    Tip: the key isn't allowed this service.${tip ? ` ${tip}` : ""}`);
    } else if (tip) console.log(`    Tip: ${tip}`);
    return null;
  }
}

// Can this server reach Google's place service at all? Asked without a key
// over IPv4 and over IPv6: Google answers a normal (JSON) refusal when the
// network is fine, and a bare HTML "403 Forbidden" page when it blocks the
// network address itself.
function reach(host, family) {
  return new Promise((resolve) => {
    const req = https.request({ host, family, method: "POST", path: "/v1/places:autocomplete", headers: { "Content-Type": "application/json" }, timeout: 8000 }, (res) => {
      let body = "";
      res.on("data", (d) => { body += d; });
      res.on("end", () => resolve(/^\s*[{[]/.test(body) ? "reachable" : `BLOCKED (HTTP ${res.statusCode}, "Forbidden" page)`));
    });
    req.on("timeout", () => req.destroy(new Error("no answer")));
    req.on("error", (e) => resolve(/ENETUNREACH|EADDRNOTAVAIL|ENOTFOUND|EAI_AGAIN|ENODATA|EHOSTUNREACH|no answer/.test(`${e.code} ${e.message}`) ? "not available on this server" : `error: ${e.message}`));
    req.end('{"input":"test"}');
  });
}

(async () => {
  const name = routing.geocoderName();
  console.log("This server's connection to Google's place service:");
  const v4 = await reach("places.googleapis.com", 4);
  const v6 = await reach("places.googleapis.com", 6);
  console.log(`    over IPv4: ${v4}\n    over IPv6: ${v6}`);
  if (v4.startsWith("BLOCKED")) {
    console.log("    Google blocks this server's IPv4 address for the place service. Ask the VPS company for a new IP address");
    console.log("    (or move the server), and tell Google Maps Platform support the address is blocked.");
  } else if (v6.startsWith("BLOCKED")) {
    console.log("    Google blocks this server's IPv6 address; the server uses IPv4 (fine).");
  }
  console.log("");
  console.log(`Searching: "${q}"\n`);
  if (!name) {
    console.log("Place search is off: set GOOGLE_MAPS_API_KEY (the server key) in .env.");
    return;
  }
  {
    const KEY = "the GOOGLE_MAPS_API_KEY in .env";
    const RESTRICT = `In Google Cloud Console > APIs & Services > Credentials, open ${KEY}: under "Application restrictions" choose None or IP addresses (this server's IP), not Android/iOS apps or websites; under "API restrictions" allow`;
    await check("Google address search (Geocoding API)", () => routing.geocode(q, { strict: true }), `enable the Geocoding API (APIs & Services > Library). ${RESTRICT} Geocoding API.`);
    const placesTip = `enable "Places API (New)" (APIs & Services > Library; the old "Places API" is not enough). ${RESTRICT} Places API (New). Billing must be on for the project.`;
    const sugg = await check("Google suggestions while typing (Places API New: Autocomplete)", () => routing.googleSuggest(q, null, null), placesTip);
    await check("Google place search: shops, schools, farms (Places API New: Text Search)", () => routing.googleSearch(q), placesTip);
    if (sugg && sugg[0]) await check(`Google pin for the first suggestion (Places API New: Place Details)`, () => routing.placeDetails(sugg[0].place_id), placesTip);
    await check("Google pin -> address (Geocoding API, reverse): Cairo Road, Lusaka", async () => {
      const out = await routing.reverse({ lat: -15.4167, lng: 28.2833 });
      if (!out) throw new Error("no answer (see the error above in the log)");
      return out;
    });
  }
  console.log(broken ? `\n${broken} check(s) FAILED: see the tips above.` : "\nAll checks passed.");
})();
