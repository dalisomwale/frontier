// app.json plus settings that must not live in the repo. Android builds need
// a Google Maps key for the in-app maps (Maps SDK for Android): set
// GOOGLE_MAPS_ANDROID_KEY as an environment variable on expo.dev (Project >
// Environment variables), never in this file. Expo Go needs no key.
module.exports = ({ config }) => {
  const mapsKey = process.env.GOOGLE_MAPS_ANDROID_KEY;
  const plugins = [...(config.plugins || [])];
  if (mapsKey) plugins.push(["react-native-maps", { androidGoogleMapsApiKey: mapsKey }]);
  return { ...config, plugins };
};
