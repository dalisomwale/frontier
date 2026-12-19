// Push notifications on phones (expo-notifications): each signed-in buyer,
// seller or transport account registers this phone's token with the server,
// which then sends every new notification here with a sound. While the app
// is open, a push doesn't show the system banner: the app's own pop-up and
// chime show it instead (alerts.ts). Tapping a notification opens it.
//
// Android needs Firebase set up for push (see app.config.js); until then,
// and in Expo Go on Android, getting a token fails and the app relies on
// its 20-second check for new notifications.
import { Platform } from "react-native";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { AndroidImportance, IosAuthorizationStatus } from "expo-notifications";
import { api, Role } from "./api";

const BASE: Partial<Record<Role, string>> = { buyer: "/api/buyer", seller: "/api/seller", transport: "/api/transport" };
export type PushData = { role?: Role; id?: number; link?: string | null };

// Once, at start: how notifications show, the Android channel, and what
// happens when one arrives (app open) or is tapped.
export function setupPush(onArrive: (d: PushData) => void, onOpen: (d: PushData) => void): () => void {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: false, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  });
  if (Platform.OS === "android") {
    Notifications.setNotificationChannelAsync("alerts", {
      name: "Orders and deliveries",
      importance: AndroidImportance.MAX,
      vibrationPattern: [0, 250, 150, 250],
      lightColor: "#166534",
    }).catch(() => null);
  }
  const data = (n: Notifications.Notification) => (n.request.content.data || {}) as PushData;
  const arrived = Notifications.addNotificationReceivedListener((n) => onArrive(data(n)));
  const opened = Notifications.addNotificationResponseReceivedListener((r) => onOpen(data(r.notification)));
  // Opened from a notification while the app was closed.
  Notifications.getLastNotificationResponseAsync().then((r) => {
    if (r) {
      onOpen(data(r.notification));
      Notifications.clearLastNotificationResponseAsync().catch(() => null);
    }
  }).catch(() => null);
  return () => { arrived.remove(); opened.remove(); };
}

// This phone's token, sent to the account; null when push isn't possible
// (permission refused, no Firebase on Android, Expo Go on Android).
export async function registerPush(role: Role): Promise<string | null> {
  const base = BASE[role];
  if (!base) return null;
  try {
    let perm = await Notifications.getPermissionsAsync();
    if (!perm.granted && perm.canAskAgain) perm = await Notifications.requestPermissionsAsync();
    const ok = perm.granted || perm.ios?.status === IosAuthorizationStatus.PROVISIONAL;
    if (!ok) return null;
    const projectId = Constants?.expoConfig?.extra?.eas?.projectId ?? Constants?.easConfig?.projectId;
    const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    await api(role, `${base}/push-token`, { body: { token, platform: Platform.OS } });
    return token;
  } catch {
    return null;
  }
}

// Signed out: this phone stops getting that account's notifications.
export async function unregisterPush(role: Role, token: string) {
  const base = BASE[role];
  if (!base) return;
  await api(null, `${base}/push-token/remove`, { body: { token } }).catch(() => null);
}
