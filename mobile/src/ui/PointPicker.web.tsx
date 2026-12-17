// The web build has no native map: search a place or use your position.
import { useState } from "react";
import { View } from "react-native";
import { MapPin } from "lucide-react-native";
import { Small, Txt } from "./kit";
import { MyLocationButton, PlaceSearch, Point } from "./place";
import { C, F, R } from "./theme";

type Props = { value: Point | null; onChange: (p: Point, label?: string) => void; near?: string; error?: string };

export default function PointPicker({ value, onChange, near, error }: Props) {
  const [label, setLabel] = useState("");
  const [note, setNote] = useState("");
  const set = (p: Point, l?: string) => { setNote(""); setLabel(l || "Your position"); onChange(p, l); };
  return (
    <View>
      <PlaceSearch near={near} focus={value} onPick={set} />
      <View style={{ borderRadius: R.lg, borderWidth: 1, borderColor: error ? "#F2B8B5" : C.line, backgroundColor: C.fill, padding: 14, gap: 10 }}>
        {value ? (
          <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
            <MapPin size={18} color={C.green} />
            <View style={{ flex: 1 }}>
              <Txt style={{ fontFamily: F.bold, fontSize: 14 }} numberOfLines={2}>{label || "Point set"}</Txt>
              <Small>{value.lat.toFixed(5)}, {value.lng.toFixed(5)}</Small>
            </View>
          </View>
        ) : <Small>No point yet. Search the place above, or use your position.</Small>}
        <MyLocationButton onPoint={(p) => set(p)} onError={setNote} />
      </View>
      {error || note ? <Small style={{ marginTop: 6, color: C.redText }}>{error || note}</Small> : null}
    </View>
  );
}
