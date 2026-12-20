// Photos as in the design: square thumbnails and a dashed box with a camera
// to add another (take one, or choose from the phone).
import { Alert, Platform, Pressable, StyleSheet, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { Image } from "expo-image";
import { Camera, Plus, X } from "lucide-react-native";
import { Small } from "./kit";
import { C, R } from "./theme";

export type Photo = { uri: string; name?: string | null; mimeType?: string | null; remote?: boolean };

// cameraOnly: a live photo, taken now (no choosing from the phone; the web
// build, which has no camera, still chooses a file).
type Props = { photos: Photo[]; onChange: (p: Photo[]) => void; max?: number; size?: number; plus?: boolean; cameraOnly?: boolean; error?: string };

// Phone photos are several megabytes: every photo is saved again as a JPEG
// of at most 1600 px on the long side (the largest the server keeps), so it
// sends quickly on slow mobile data and is always a type the server takes
// (an iPhone's HEIC too). If that fails, the photo is sent as it is.
const LONG_SIDE = 1600;
async function shrink(a: ImagePicker.ImagePickerAsset): Promise<Photo> {
  const original: Photo = { uri: a.uri, name: a.fileName, mimeType: a.mimeType || "image/jpeg" };
  if (Platform.OS === "web") return original;
  try {
    const ctx = ImageManipulator.manipulate(a.uri);
    if (a.width && a.height && Math.max(a.width, a.height) > LONG_SIDE) ctx.resize(a.width >= a.height ? { width: LONG_SIDE } : { height: LONG_SIDE });
    const out = await (await ctx.renderAsync()).saveAsync({ compress: 0.7, format: SaveFormat.JPEG });
    return { uri: out.uri, name: `photo-${Date.now()}.jpg`, mimeType: "image/jpeg" };
  } catch {
    return original;
  }
}

export default function PhotoSlots({ photos, onChange, max = 4, size = 92, plus = false, cameraOnly = false, error }: Props) {
  async function pick(camera: boolean) {
    const perm = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert("Permission needed", camera ? "Allow camera access to take a photo." : "Allow photo access to choose a photo.");
      return;
    }
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 0.7, allowsMultipleSelection: !camera, selectionLimit: max - photos.length, exif: false };
    const res = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (res.canceled) return;
    const added = await Promise.all(res.assets.map(shrink));
    onChange([...photos, ...added].slice(0, max));
  }

  function add() {
    if (Platform.OS === "web") return pick(false);
    if (cameraOnly) return pick(true);
    Alert.alert("Add a photo", undefined, [
      { text: "Take photo", onPress: () => pick(true) },
      { text: "Choose from phone", onPress: () => pick(false) },
      { text: "Cancel", style: "cancel" },
    ]);
  }

  return (
    <View>
      <View style={st.row}>
        {photos.map((p, i) => (
          <View key={`${p.uri}${i}`} style={[st.slot, { width: size, height: size }]}>
            <Image source={{ uri: p.uri }} style={{ width: "100%", height: "100%" }} contentFit="cover" accessibilityLabel={`Photo ${i + 1}`} />
            <Pressable onPress={() => onChange(photos.filter((_, j) => j !== i))} style={st.remove} accessibilityRole="button" accessibilityLabel={`Remove photo ${i + 1}`} hitSlop={6}>
              <X size={13} color="#fff" />
            </Pressable>
          </View>
        ))}
        {photos.length < max ? (
          <Pressable onPress={add} style={[st.slot, st.add, { width: size, height: size }, error ? { borderColor: "#E9A39E" } : null]} accessibilityRole="button" accessibilityLabel={cameraOnly ? "Take a photo" : "Add a photo"}>
            {plus ? <Plus size={22} color={C.green} /> : <Camera size={20} color={C.green} />}
          </Pressable>
        ) : null}
      </View>
      {error ? <Small style={{ color: C.redText, marginTop: 6 }}>{error}</Small> : null}
    </View>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  slot: { borderRadius: R.lg, overflow: "hidden", backgroundColor: C.fill },
  add: { backgroundColor: "transparent", borderWidth: 1.5, borderStyle: "dashed", borderColor: "#B9C7B3", alignItems: "center", justifyContent: "center" },
  remove: { position: "absolute", top: 6, right: 6, width: 22, height: 22, borderRadius: 11, backgroundColor: "rgba(16,24,16,0.6)", alignItems: "center", justifyContent: "center" },
});
