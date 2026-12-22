// Phone photos are several megabytes: every photo (and photo of a document) is
// saved again as a JPEG of at most 1600 px on the long side, so it sends
// quickly on slow mobile data and is always a type the server takes (an
// iPhone's HEIC too). If that fails, the photo is sent as it is.
import { Platform } from "react-native";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";

const LONG_SIDE = 1600;
type Picked = { uri: string; name?: string | null; mimeType?: string | null; width?: number; height?: number };

export async function shrinkPhoto(p: Picked): Promise<{ uri: string; name: string; mimeType: string }> {
  const original = { uri: p.uri, name: p.name || `photo-${Date.now()}.jpg`, mimeType: p.mimeType || "image/jpeg" };
  if (Platform.OS === "web") return original;
  try {
    let { width, height } = p;
    if (!width || !height) ({ width, height } = await ImageManipulator.manipulate(p.uri).renderAsync());
    const ctx = ImageManipulator.manipulate(p.uri);
    if (Math.max(width, height) > LONG_SIDE) ctx.resize(width >= height ? { width: LONG_SIDE } : { height: LONG_SIDE });
    const out = await (await ctx.renderAsync()).saveAsync({ compress: 0.7, format: SaveFormat.JPEG });
    const base = String(p.name || "").replace(/\.\w+$/, "");
    return { uri: out.uri, name: `${base || `photo-${Date.now()}`}.jpg`, mimeType: "image/jpeg" };
  } catch {
    return original;
  }
}
