// app.json plus settings that must not live in the repo. Android builds need
// a Google Maps key for the in-app maps (Maps SDK for Android): set
// GOOGLE_MAPS_ANDROID_KEY as an environment variable on expo.dev (Project >
// Environment variables), never in this file. Expo Go needs no key.
//
// Code shrinking stays off for Android release builds (enableMinifyInReleaseBuilds
// in app.json). It strips the constructor of WorkManager's database, which the
// maps library brings in and Android starts at launch, so the app crashes
// before it opens. Test on a real phone before turning it on.
module.exports = ({ config }) => {
  const mapsKey = process.env.GOOGLE_MAPS_ANDROID_KEY;
  const plugins = [...(config.plugins || [])];
  if (mapsKey) plugins.push(["react-native-maps", { androidGoogleMapsApiKey: mapsKey }]);
  return { ...config, plugins };
};
