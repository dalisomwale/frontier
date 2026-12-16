// app.json plus settings that must not live in the repo. Android builds need
// a Google Maps key for the in-app maps (Maps SDK for Android): set
// GOOGLE_MAPS_ANDROID_KEY as an environment variable on expo.dev (Project >
// Environment variables), never in this file. Expo Go needs no key.
//
// Code shrinking stays off for Android release builds (enableMinifyInReleaseBuilds
// in app.json). It strips the constructor of WorkManager's database, which the
// maps library brings in and Android starts at launch, so the app crashes
// before it opens. Test on a real phone before turning it on.
//
// EXPO_GO_LINK is set only by "npm run publish:iphone", which puts the app on
// Expo's servers for testers to open in Expo Go on an iPhone. It leaves the
// maps key out, because anyone with the link can read what is published.
const EXPO_GO = "exposdk:58.0.0"; // must match the Expo SDK in package.json

module.exports = ({ config }) => {
  if (process.env.EXPO_GO_LINK) {
    return {
      ...config,
      runtimeVersion: EXPO_GO,
      updates: { url: `https://u.expo.dev/${config.extra.eas.projectId}` },
    };
  }
  const mapsKey = process.env.GOOGLE_MAPS_ANDROID_KEY;
  const plugins = [...(config.plugins || [])];
  if (mapsKey) plugins.push(["react-native-maps", { androidGoogleMapsApiKey: mapsKey }]);
  return { ...config, plugins };
};
