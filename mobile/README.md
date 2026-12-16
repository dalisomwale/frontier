# Frontier Marketplace app

The phone and tablet app (Expo SDK 58, React Native, Expo Router). It uses the
same server and accounts as the website: nothing is stored twice.

## Try it on your phone

1. Install **Expo Go** from the Play Store or App Store.
2. On this computer:

   ```bash
   cd mobile
   npm install
   npx expo start
   ```

3. Scan the QR code with Expo Go (Android) or the Camera app (iPhone). The phone
   and computer must be on the same Wi-Fi.

By default the app talks to the live site, `https://marketplace.frontierfc.co.zm`.
To use a server on this computer instead, give its address on your Wi-Fi:

```bash
EXPO_PUBLIC_API_URL=http://192.168.1.20:3000 npx expo start
```

## Checks

```bash
npx tsc --noEmit      # types
npm run export:web    # the web build (used for testing in a browser)
```

## Store builds

Built in Expo's cloud (no Android Studio or Xcode needed):

```bash
npx eas-cli@latest build --platform android   # or ios
```

Google Maps on Android store builds needs a Maps API key in `app.json`
(`react-native-maps` plugin); Expo Go needs none.

## iPhone testers, without this computer

```bash
npm run publish:iphone
```

This puts the current app on Expo's servers. Testers install **Expo Go** and open
`exp://u.expo.dev/e1247013-3788-44d4-97cd-11896456649b?channel-name=expo-go`
(the link never changes; run the command again after changing the app). Anyone
with the link can open it, and it uses the live site. Customers need TestFlight
or the App Store instead.

## Layout

- `src/app/` — screens (each file is a route): `auth/`, `shop/` (buyers),
  `seller/`, `transport/`, `admin/`
- `src/ui/` — the design's building blocks (theme, buttons, fields, rows, map picker…)
- `src/lib/` — talking to the server, sessions, cart, formatting
- `src/shared/` — password rules and Zambia's districts, copied from
  `public/js` by `scripts/sync-shared.js` (edit the originals, not the copies)
