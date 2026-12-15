// Small things kept on the phone between visits: the cart, the account the
// person last used. Sessions themselves are cookies, kept by the phone.
import AsyncStorage from "@react-native-async-storage/async-storage";

export async function load<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(`frontier.${key}`);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

export async function save(key: string, value: unknown) {
  try {
    if (value === undefined || value === null) await AsyncStorage.removeItem(`frontier.${key}`);
    else await AsyncStorage.setItem(`frontier.${key}`, JSON.stringify(value));
  } catch {
    // Storage full or blocked: the app still works, it just forgets.
  }
}
