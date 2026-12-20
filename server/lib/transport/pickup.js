// A seller's pickup point: where transport providers collect their goods.
// One check for every place it is set: the seller's registration and profile,
// and the admin's Add / Edit Seller and Transport pages.
//
//   readPickup(body, province, { required })
//     -> { errors, pickup }   pickup: { district, address, lat, lng }, or null
//        when nothing was given and it isn't required.
const { text } = require("../validate");
const core = require("./core");
const zambia = require("../../../public/js/zambia-districts");

const inZambia = (p) => p.lat >= -18.2 && p.lat <= -8.1 && p.lng >= 21.8 && p.lng <= 33.8;

// anyDistrict: a district isn't needed (the seller signs up with just a pin;
// the map didn't name the district).
function readPickup(body = {}, province = null, { required = false, who = "seller", anyDistrict = false } = {}) {
  const district = text(body.pickup_district, 80);
  const address = text(body.pickup_address, 255);
  const point = core.point(body.pickup_lat, body.pickup_lng);
  const errors = {};
  // Optional and left empty: no pickup point (it can be added later).
  if (!required && !district && !address && !point) return { errors, pickup: null };
  const yours = who === "seller" ? "your" : "the seller's";
  if (!district || district.length < 2) { if (!anyDistrict) errors.pickup_district = "Please choose the district."; }
  else if (province && zambia.list(province).length && !zambia.match(province, district)) {
    errors.pickup_district = `Please choose one of ${province} Province's districts (${yours} province).`;
  } else if (!zambia.provinceOf(district)) errors.pickup_district = "Please choose a district from the list.";
  if (!address || address.length < 3) errors.pickup_address = "Please enter the address or directions to the pickup point.";
  if (!point) errors.pickup_point = "Please mark the pickup point on the map.";
  else if (!inZambia(point)) errors.pickup_point = "The pickup point must be in Zambia.";
  if (Object.keys(errors).length) return { errors, pickup: null };
  const clean = district ? zambia.match(province, district) || zambia.match(zambia.provinceOf(district), district) || district : null;
  return { errors, pickup: { district: clean, address, lat: point.lat, lng: point.lng } };
}

// The province and district at a point: from the map (Google), else the
// province whose capital is nearest (the district stays unknown).
const CAPITALS = {
  Lusaka: [-15.4167, 28.2833], Central: [-14.4469, 28.4464], Copperbelt: [-12.9587, 28.6366], Eastern: [-13.6333, 32.65], Luapula: [-11.1998, 28.8943],
  Muchinga: [-10.5414, 32.0816], Northern: [-10.2129, 31.1808], "North-Western": [-12.1833, 26.4], Southern: [-16.8065, 26.9531], Western: [-15.2484, 23.1274],
};
async function placeOf(point) {
  let found = null;
  try {
    found = await require("../../services/routing").reverse(point);
  } catch (error) {
    console.error(`Pickup place lookup failed: ${error.message}`);
  }
  const district = found && found.district ? found.district : null;
  let province = (found && found.province) || (district && zambia.provinceOf(district)) || null;
  if (!province) {
    const near = (c) => (c[0] - point.lat) ** 2 + ((c[1] - point.lng) * Math.cos((point.lat * Math.PI) / 180)) ** 2;
    province = Object.keys(CAPITALS).sort((a, b) => near(CAPITALS[a]) - near(CAPITALS[b]))[0];
  }
  return { province, district: district && zambia.match(province, district) ? zambia.match(province, district) : null, label: found ? found.label : null };
}

module.exports = { readPickup, inZambia, placeOf };
