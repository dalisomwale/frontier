// Where the phone is, without ever holding up what the person is doing:
// indoors or with a weak signal the phone can search for its position for
// minutes (or for ever), and "Done loading" must not wait for that.
import * as Location from "expo-location";

const within = <T,>(work: Promise<T>, ms: number): Promise<T | null> => {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<null>((done) => { timer = setTimeout(() => done(null), ms); });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
};

// The position now, else a recent one, else null.
export async function currentPosition(ms = 8000): Promise<Location.LocationObject | null> {
  try {
    const now = await within(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }), ms);
    if (now) return now;
  } catch {
    // Location is off or not allowed.
  }
  try {
    return await within(Location.getLastKnownPositionAsync({ maxAge: 5 * 60_000 }), 2000);
  } catch {
    return null;
  }
}
