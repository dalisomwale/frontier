// The design's little drawn map (profile pickup point, operating area): pale
// fields, two roads and a dotted route between two points. It is a picture,
// not a live map; the address goes in text next to it.
import { StyleProp, View, ViewStyle } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { C } from "./theme";

export default function MapArt({ height = 130, style, area }: { height?: number; style?: StyleProp<ViewStyle>; area?: boolean }) {
  return (
    <View style={[{ height, borderRadius: 18, overflow: "hidden", backgroundColor: "#E4ECDC" }, style]}>
      <Svg width="100%" height="100%" viewBox="0 0 280 130" preserveAspectRatio="xMidYMid slice">
        <Rect x="0" y="0" width="280" height="130" fill="#E4ECDC" />
        <Path d="M0 38 C 70 30, 150 40, 280 70" stroke="#D3DFC9" strokeWidth="9" fill="none" />
        <Path d="M55 0 C 52 45, 60 95, 92 130" stroke="#D3DFC9" strokeWidth="9" fill="none" />
        {area ? (
          <>
            <Circle cx="140" cy="65" r="46" fill={C.green} opacity={0.12} />
            <Circle cx="140" cy="65" r="46" fill="none" stroke={C.green} strokeWidth="1.5" strokeDasharray="4 4" />
            <Circle cx="140" cy="65" r="7" fill={C.green} />
            <Circle cx="140" cy="65" r="3" fill="#fff" />
          </>
        ) : (
          <>
            <Path d="M65 96 C 120 84, 200 76, 244 36" stroke={C.green} strokeWidth="2.5" strokeDasharray="2 5" strokeLinecap="round" fill="none" />
            <Circle cx="65" cy="96" r="7" fill="#fff" stroke={C.green} strokeWidth="3" />
            <Circle cx="244" cy="36" r="8" fill={C.green} />
            <Circle cx="244" cy="36" r="3" fill="#fff" />
          </>
        )}
      </Svg>
    </View>
  );
}
