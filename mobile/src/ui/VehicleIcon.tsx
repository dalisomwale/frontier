// Line drawings of each vehicle type (bike, pickup, box trucks), as in the
// design's "Choose vehicle type" and "Vehicle size" screens.
import Svg, { Circle, Path } from "react-native-svg";
import { C } from "./theme";

const WHEELS: Record<string, number[]> = {
  small: [13, 39],
  medium: [11, 40],
  large: [9, 16, 40],
  extra_large: [7, 13, 19, 41],
};

export default function VehicleIcon({ art, color = C.green, width = 52 }: { art?: string; color?: string; width?: number }) {
  const height = (width * 30) / 52;
  const common = { stroke: color, strokeWidth: 2, fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  if (art === "bike") {
    return (
      <Svg width={width} height={height} viewBox="0 0 52 30">
        <Circle cx={11} cy={20} r={6} {...common} />
        <Circle cx={41} cy={20} r={6} {...common} />
        <Path d="M11 20 L19 10 H32 L41 20 M19 10 L26 20 H32 L32 10 M29 6 H35" {...common} />
      </Svg>
    );
  }
  const key = art && WHEELS[art] ? art : "small";
  const body = key === "small"
    ? "M3 21 V14 H23 V8 H34 L41 14 H48 V21"
    : key === "extra_large"
      ? "M2 21 V5 H34 V21 M34 10 H42 L48 16 V21"
      : "M3 21 V5 H32 V21 M32 10 H41 L47 16 V21";
  return (
    <Svg width={width} height={height} viewBox="0 0 52 30">
      <Path d={body} {...common} />
      <Path d={key === "small" ? "M3 21 H48" : "M2 21 H48"} {...common} />
      {WHEELS[key].map((x) => <Circle key={x} cx={x} cy={24} r={3} {...common} fill={C.page} />)}
    </Svg>
  );
}
