#!/usr/bin/env node
// Checks place search for the maps (the address -> pin lookup at checkout).
//
//   npm run maps:check                 searches "Kabulonga, Lusaka"
//   npm run maps:check -- "Cairo Road"  searches what you give it
//
// Shows which geocoder .env sets up and its real answer or error (with
// Google: the address search, the suggestions while typing, the place search
// and the pin -> address lookup), then the two OpenStreetMap backups.
// Nothing is changed.
require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });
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
    // "Permission denied on the service" or Google's HTML 403 page: Google
    // refused before looking at the key's settings.
    if (/HTTP 403\): (Permission denied on the service|.*Error 403 \(Forbidden\))/i.test(error.message)) {
      console.log("    Google refused this service for the whole project, before checking the key (its address search above can still work).");
      console.log("    Tip: in Google Cloud Console check Billing (account active, payment OK) and IAM & Admin > Organization policies; if all is fine, open a Google Maps Platform support case with the project number.");
    } else if (tip) console.log(`    Tip: ${tip}`);
    return null;
  }
}

(async () => {
  const name = routing.geocoderName();
  console.log(`Searching: "${q}"\n`);
  console.log(`Main geocoder: ${name === "photon" || !name ? "none set up (GOOGLE_MAPS_API_KEY, GEOCODER, ROUTING_PROVIDER ors/google, or NOMINATIM_URL)" : name}`);
  if (name === "google") {
    const KEY = "the GOOGLE_MAPS_API_KEY in .env";
    const RESTRICT = `In Google Cloud Console > APIs & Services > Credentials, open ${KEY}: under "Application restrictions" choose None or IP addresses (this server's IP), not Android/iOS apps or websites; under "API restrictions" allow`;
    await check("Google address search (Geocoding API)", () => routing.geocode(q, { strict: true }), `enable the Geocoding API (APIs & Services > Library). ${RESTRICT} Geocoding API.`);
    const placesTip = `enable "Places API (New)" (APIs & Services > Library; the old "Places API" is not enough). ${RESTRICT} Places API (New). Billing must be on for the project.`;
    const sugg = await check("Google suggestions while typing (Places API New: Autocomplete)", () => routing.googleSuggest(q, null, null), placesTip);
    await check("Google place search: shops, schools, farms (Places API New: Text Search)", () => routing.googleSearch(q), placesTip);
    if (sugg && sugg[0]) await check(`Google pin for the first suggestion (Places API New: Place Details)`, () => routing.placeDetails(sugg[0].place_id), placesTip);
    await check("Google pin -> address (Geocoding API, reverse): Cairo Road, Lusaka", async () => {
      const saved = process.env.PLACE_SEARCH_FALLBACK;
      process.env.PLACE_SEARCH_FALLBACK = "off";
      try {
        const out = await routing.reverse({ lat: -15.4167, lng: 28.2833 });
        if (!out) throw new Error("no answer (see the error above in the log)");
        return out;
      } finally {
        process.env.PLACE_SEARCH_FALLBACK = saved;
      }
    });
  } else if (name && name !== "photon") {
    await check(`${name} search`, () => routing.geocode(q, { strict: true }), name === "ors" ? "check ORS_API_KEY and its daily quota at openrouteservice.org (Dashboard)." : null);
  }
  for (const [label, fn] of [["OpenStreetMap backup 1 (Photon)", routing.photon], ["OpenStreetMap backup 2 (Nominatim)", routing.osmSearch]]) {
    await check(label, () => fn(q));
  }
  if (name === "google") {
    console.log(routing.fallbackOn()
      ? "\nThe OpenStreetMap backup is on (PLACE_SEARCH_FALLBACK=on): it answers whenever Google fails or finds nothing."
      : "\nThe OpenStreetMap backup answers only when Google fails (PLACE_SEARCH_FALLBACK=on: also when Google finds nothing; =off: never).");
  } else {
    console.log(routing.fallbackOn() ? "\nThe backup is on: it answers whenever the main geocoder fails or finds nothing." : "\nThe OpenStreetMap backup is OFF (PLACE_SEARCH_FALLBACK=off).");
  }
  console.log(broken ? `\n${broken} check(s) FAILED: see the tips above.` : "\nAll checks passed.");
})();
