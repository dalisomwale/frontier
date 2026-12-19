// Clean, flat cartoon illustrations for Get Started and sign-up, drawn in
// the app's greens and gold: Herd (buying livestock), Delivery (transport to
// your door), Earn (selling), and Spot (a soft blob with an icon, for the
// sign-up steps).
import React from "react";
import { View } from "react-native";
import Svg, { Circle, Ellipse, G, Path, Rect } from "react-native-svg";
import { C } from "./theme";

const INK = "#1B2B1F";
const SW = 3; // outline width
const HILL = "#C9E6AE";
const HILL_DARK = "#A6D27F";
const GOLD = "#FDE047";
const CREAM = "#FFF9EC";

type Art = { width?: number };

function Sky() {
  return (
    <G>
      <Circle cx={240} cy={56} r={36} fill={GOLD} opacity={0.28} />
      <Circle cx={240} cy={56} r={22} fill={GOLD} />
      <G fill="#fff">
        <Circle cx={62} cy={58} r={14} />
        <Circle cx={80} cy={52} r={18} />
        <Circle cx={98} cy={60} r={12} />
        <Rect x={50} y={58} width={60} height={14} rx={7} />
      </G>
    </G>
  );
}

function Tuft({ x, y, c = C.green }: { x: number; y: number; c?: string }) {
  return <Path d={`M${x} ${y} q3 -12 6 0 q3 -16 6 0 q3 -10 6 0`} stroke={c} strokeWidth={2.5} fill="none" strokeLinecap="round" />;
}

// A friendly cow on the hills, with a fence.
export function Herd({ width = 300 }: Art) {
  return (
    <Svg width={width} height={width * 0.8} viewBox="0 0 300 240" accessibilityLabel="A cow on a farm">
      <Sky />
      <Path d="M0 176 Q80 138 160 162 T300 150 V240 H0 Z" fill={HILL} />
      <Path d="M0 206 Q90 180 180 198 T300 192 V240 H0 Z" fill={HILL_DARK} />
      {/* fence */}
      <G stroke="#B7844F" strokeWidth={5} strokeLinecap="round">
        <Path d="M214 150 V196" /><Path d="M246 146 V194" /><Path d="M278 144 V192" />
        <Path d="M206 162 L290 156" /><Path d="M206 178 L290 172" />
      </G>
      {/* tail */}
      <Path d="M200 132 q22 4 18 30" stroke={INK} strokeWidth={SW} fill="none" strokeLinecap="round" />
      <Path d="M213 160 q6 2 8 10 q-8 0 -12 -6 z" fill={INK} />
      {/* legs */}
      {[104, 126, 168, 188].map((x) => (
        <G key={x}>
          <Rect x={x} y={160} width={13} height={36} rx={6} fill="#fff" stroke={INK} strokeWidth={SW} />
          <Rect x={x} y={188} width={13} height={9} rx={3} fill={INK} />
        </G>
      ))}
      {/* body */}
      <Rect x={92} y={114} width={116} height={60} rx={30} fill="#fff" stroke={INK} strokeWidth={SW} />
      <Path d="M150 116 q14 16 2 30 q-18 6 -20 -12 q0 -12 18 -18 z" fill={INK} />
      <Ellipse cx={188} cy={150} rx={12} ry={9} fill={INK} />
      <Ellipse cx={112} cy={156} rx={8} ry={6} fill={INK} />
      {/* udder */}
      <Path d="M150 172 q8 12 16 0" fill="#F7B9A8" stroke={INK} strokeWidth={2.5} />
      {/* head */}
      <Path d="M58 96 q-14 -8 -18 4 q10 8 22 6 z" fill="#fff" stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
      <Path d="M116 96 q14 -8 18 4 q-10 8 -22 6 z" fill="#fff" stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
      <Path d="M68 88 q-6 -14 4 -18" stroke={INK} strokeWidth={SW} fill="none" strokeLinecap="round" />
      <Path d="M106 88 q6 -14 -4 -18" stroke={INK} strokeWidth={SW} fill="none" strokeLinecap="round" />
      <Rect x={60} y={84} width={54} height={56} rx={24} fill="#fff" stroke={INK} strokeWidth={SW} />
      <Path d="M86 84 q10 10 0 22 q-10 -10 0 -22 z" fill={INK} />
      <Circle cx={76} cy={108} r={4} fill={INK} />
      <Circle cx={98} cy={108} r={4} fill={INK} />
      <Circle cx={77.5} cy={106.5} r={1.3} fill="#fff" />
      <Circle cx={99.5} cy={106.5} r={1.3} fill="#fff" />
      <Rect x={58} y={118} width={58} height={30} rx={15} fill="#F9C6B6" stroke={INK} strokeWidth={SW} />
      <Ellipse cx={76} cy={132} rx={3.5} ry={4.5} fill={INK} />
      <Ellipse cx={98} cy={132} rx={3.5} ry={4.5} fill={INK} />
      <Path d="M80 141 q7 5 14 0" stroke={INK} strokeWidth={2.5} fill="none" strokeLinecap="round" />
      <Circle cx={66} cy={118} r={5} fill="#F7A8A8" opacity={0.6} />
      <Circle cx={108} cy={118} r={5} fill="#F7A8A8" opacity={0.6} />
      <Tuft x={30} y={206} /><Tuft x={238} y={214} /><Tuft x={140} y={222} c={C.greenDark} />
    </Svg>
  );
}

// A truck on its way to a house, with the delivery pin.
export function Delivery({ width = 300 }: Art) {
  return (
    <Svg width={width} height={width * 0.8} viewBox="0 0 300 240" accessibilityLabel="A delivery truck">
      <Sky />
      <Path d="M0 170 Q90 146 170 160 T300 150 V240 H0 Z" fill={HILL} />
      {/* road */}
      <Path d="M0 196 H300 V230 H0 Z" fill="#5B6B5E" />
      <G stroke="#fff" strokeWidth={4} strokeLinecap="round" strokeDasharray="16 14"><Path d="M6 213 H296" /></G>
      {/* house */}
      <Rect x={222} y={132} width={58} height={50} rx={4} fill={CREAM} stroke={INK} strokeWidth={SW} />
      <Path d="M214 136 L251 104 L288 136 Z" fill="#D9534F" stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
      <Rect x={244} y={152} width={16} height={30} rx={3} fill={C.green} stroke={INK} strokeWidth={2.5} />
      <Rect x={228} y={144} width={11} height={11} rx={2} fill="#BFE3F5" stroke={INK} strokeWidth={2} />
      {/* pin */}
      <G>
        <Path d="M251 46 c-14 0 -24 10 -24 23 c0 17 24 37 24 37 s24 -20 24 -37 c0 -13 -10 -23 -24 -23 z" fill={C.green} stroke={INK} strokeWidth={SW} />
        <Circle cx={251} cy={69} r={8} fill={GOLD} stroke={INK} strokeWidth={2.5} />
      </G>
      {/* motion */}
      <G stroke={INK} strokeWidth={3} strokeLinecap="round" opacity={0.5}>
        <Path d="M8 150 H34" /><Path d="M16 166 H40" /><Path d="M4 182 H28" />
      </G>
      {/* truck: cargo */}
      <Rect x={46} y={120} width={104} height={66} rx={8} fill={GOLD} stroke={INK} strokeWidth={SW} />
      <Path d="M62 140 H134 M62 156 H134" stroke="#E2C200" strokeWidth={4} strokeLinecap="round" />
      {/* cab */}
      <Path d="M150 140 H184 l20 22 V186 H150 Z" fill={C.green} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
      <Path d="M160 148 H180 l12 14 H160 Z" fill="#BFE3F5" stroke={INK} strokeWidth={2.5} strokeLinejoin="round" />
      <Rect x={196} y={174} width={10} height={6} rx={2} fill={GOLD} />
      {/* wheels */}
      {[78, 176].map((x) => (
        <G key={x}>
          <Circle cx={x} cy={190} r={15} fill={INK} />
          <Circle cx={x} cy={190} r={6} fill="#C9D1CA" />
        </G>
      ))}
      <Circle cx={118} cy={190} r={15} fill={INK} />
      <Circle cx={118} cy={190} r={6} fill="#C9D1CA" />
    </Svg>
  );
}

// A phone with a listing, money coming in and a growing plant.
export function Earn({ width = 300 }: Art) {
  return (
    <Svg width={width} height={width * 0.8} viewBox="0 0 300 240" accessibilityLabel="Selling on your phone">
      <Circle cx={150} cy={124} r={98} fill="#E3F2D3" />
      <Circle cx={56} cy={52} r={6} fill={GOLD} /><Circle cx={252} cy={70} r={4} fill={C.green} /><Circle cx={262} cy={170} r={6} fill={GOLD} />
      {/* phone */}
      <Rect x={98} y={34} width={104} height={182} rx={18} fill={INK} />
      <Rect x={106} y={46} width={88} height={158} rx={10} fill="#fff" />
      <Rect x={114} y={56} width={72} height={52} rx={8} fill={HILL} />
      <Path d="M122 100 q14 -22 28 -6 q10 -12 28 6 z" fill={C.green} opacity={0.75} />
      <Circle cx={170} cy={68} r={6} fill={GOLD} />
      <Rect x={114} y={116} width={50} height={7} rx={3.5} fill={INK} opacity={0.85} />
      <Rect x={114} y={129} width={34} height={7} rx={3.5} fill={C.green} />
      <Rect x={114} y={150} width={72} height={20} rx={10} fill={C.green} />
      <Rect x={130} y={157} width={40} height={6} rx={3} fill="#fff" />
      <Rect x={136} y={184} width={28} height={5} rx={2.5} fill="#D5DCD0" />
      {/* tick */}
      <Circle cx={196} cy={60} r={16} fill={C.green} stroke="#fff" strokeWidth={4} />
      <Path d="M189 60 l5 5 l9 -10" stroke="#fff" strokeWidth={3.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      {/* coins */}
      {[0, 1, 2, 3].map((i) => (
        <G key={i}>
          <Ellipse cx={226} cy={204 - i * 11} rx={24} ry={9} fill="#E8C400" stroke={INK} strokeWidth={2.5} />
          <Ellipse cx={226} cy={200 - i * 11} rx={24} ry={9} fill={GOLD} stroke={INK} strokeWidth={2.5} />
        </G>
      ))}
      <Path d="M220 166 h12 M226 160 v12" stroke="#B89A00" strokeWidth={3} strokeLinecap="round" />
      {/* plant */}
      <Path d="M62 214 h40 l-6 -30 h-28 z" fill="#C9773D" stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
      <Path d="M82 184 V140" stroke={C.green} strokeWidth={4} strokeLinecap="round" />
      <Path d="M82 162 q-26 -2 -28 -24 q24 0 28 24 z" fill={C.lime} stroke={INK} strokeWidth={2.5} />
      <Path d="M82 150 q24 -4 26 -28 q-24 2 -26 28 z" fill={C.green} stroke={INK} strokeWidth={2.5} />
      {/* arrow up */}
      <Path d="M36 150 l18 -26 l14 12 l20 -30" stroke={C.green} strokeWidth={4} fill="none" strokeLinecap="round" strokeLinejoin="round" opacity={0.6} />
    </Svg>
  );
}

// A soft blob with an icon on it and a few sparkles: the sign-up steps.
export function Spot({ icon, size = 120, tone = "green" }: { icon: React.ReactNode; size?: number; tone?: "green" | "gold" }) {
  const fill = tone === "gold" ? "#FEF3C7" : "#E3F2D3";
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Svg width={size} height={size} viewBox="0 0 120 120" style={{ position: "absolute" }}>
        <Path d="M60 8 C88 6 112 26 112 56 C113 88 90 112 58 112 C28 112 8 92 8 62 C8 32 30 10 60 8 Z" fill={fill} />
        <Circle cx={100} cy={22} r={5} fill={GOLD} />
        <Circle cx={16} cy={94} r={4} fill={C.green} opacity={0.5} />
        <Path d="M96 96 l3 -7 l3 7 l7 3 l-7 3 l-3 7 l-3 -7 l-7 -3 z" fill={GOLD} />
      </Svg>
      <View style={{ width: size * 0.52, height: size * 0.52, borderRadius: size, backgroundColor: "#fff", alignItems: "center", justifyContent: "center", shadowColor: "#14532D", shadowOpacity: 0.12, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 3 }}>
        {icon}
      </View>
    </View>
  );
}

// A cow's head, drawn like the line icons (for the Livestock tab on Home).
export function CowIcon({ size = 24, color = C.green, strokeWidth = 2 }: { size?: number; color?: string; strokeWidth?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M7 6.5C6 5 4.5 4 3 4" />
      <Path d="M17 6.5C18 5 19.5 4 21 4" />
      <Path d="M7.2 8.5L3 9.5c.8 1.6 2.2 2.3 4 2" />
      <Path d="M16.8 8.5l4.2 1c-.8 1.6-2.2 2.3-4 2" />
      <Path d="M7 13V9.5a5 5 0 0 1 10 0V13" />
      <Rect x={6.5} y={13} width={11} height={7} rx={3.5} />
      <Path d="M10 16.5h.01M14 16.5h.01" />
      <Path d="M9.5 10h.01M14.5 10h.01" />
    </Svg>
  );
}

// Small cartoon pictures for the four kinds of goods on Home.
export function KindArt({ kind, size = 56 }: { kind: "livestock" | "feed" | "supplies" | "pets"; size?: number }) {
  const s = 2.4;
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      {kind === "livestock" ? (
        <G>
          <Path d="M22 17 q-5 -8 1 -11" stroke={INK} strokeWidth={s} fill="none" strokeLinecap="round" />
          <Path d="M42 17 q5 -8 -1 -11" stroke={INK} strokeWidth={s} fill="none" strokeLinecap="round" />
          <Path d="M18 22 q-10 -4 -12 3 q6 5 13 3 z" fill="#fff" stroke={INK} strokeWidth={s} strokeLinejoin="round" />
          <Path d="M46 22 q10 -4 12 3 q-6 5 -13 3 z" fill="#fff" stroke={INK} strokeWidth={s} strokeLinejoin="round" />
          <Rect x={17} y={14} width={30} height={32} rx={14} fill="#fff" stroke={INK} strokeWidth={s} />
          <Path d="M32 14 q8 7 0 15 q-8 -7 0 -15 z" fill={INK} />
          <Circle cx={25} cy={30} r={2.6} fill={INK} />
          <Circle cx={39} cy={30} r={2.6} fill={INK} />
          <Rect x={15} y={36} width={34} height={20} rx={10} fill="#F9C6B6" stroke={INK} strokeWidth={s} />
          <Ellipse cx={25} cy={45} rx={2.3} ry={3} fill={INK} />
          <Ellipse cx={39} cy={45} rx={2.3} ry={3} fill={INK} />
        </G>
      ) : kind === "feed" ? (
        <G>
          <Path d="M17 24 q-5 18 -1 32 h32 q4 -14 -1 -32 z" fill="#EBCB8B" stroke={INK} strokeWidth={s} strokeLinejoin="round" />
          <Path d="M19 24 q13 -9 26 0" fill="#EBCB8B" stroke={INK} strokeWidth={s} />
          <Rect x={23} y={16} width={18} height={7} rx={3.5} fill="#B7844F" stroke={INK} strokeWidth={s} />
          <Circle cx={32} cy={41} r={9} fill="#fff" />
          <Path d="M32 48 V34 M32 38 l-4 -3 M32 38 l4 -3 M32 43 l-4 -3 M32 43 l4 -3" stroke={C.green} strokeWidth={2.2} strokeLinecap="round" />
          <Circle cx={10} cy={54} r={2} fill="#D4A017" /><Circle cx={54} cy={52} r={2} fill="#D4A017" /><Circle cx={57} cy={46} r={1.6} fill="#D4A017" />
        </G>
      ) : kind === "supplies" ? (
        <G>
          <Path d="M44 8 L30 40" stroke="#B7844F" strokeWidth={4} strokeLinecap="round" />
          <Path d="M27 38 l8 4 l-4 12 q-6 3 -10 -2 z" fill="#C9D1CA" stroke={INK} strokeWidth={s} strokeLinejoin="round" />
          <Path d="M40 6 h8" stroke={INK} strokeWidth={s} strokeLinecap="round" />
          <Path d="M32 32 h22 l-3 24 h-16 z" fill={C.green} stroke={INK} strokeWidth={s} strokeLinejoin="round" />
          <Path d="M34 32 q9 -12 18 0" stroke={INK} strokeWidth={s} fill="none" />
          <Path d="M35 39 h16" stroke="#fff" strokeWidth={2} opacity={0.6} strokeLinecap="round" />
        </G>
      ) : (
        <G>
          <Path d="M14 18 q-8 4 -4 22 q6 2 10 -6 z" fill="#9A5B2E" stroke={INK} strokeWidth={s} strokeLinejoin="round" />
          <Path d="M50 18 q8 4 4 22 q-6 2 -10 -6 z" fill="#9A5B2E" stroke={INK} strokeWidth={s} strokeLinejoin="round" />
          <Rect x={15} y={14} width={34} height={36} rx={16} fill="#E8B27A" stroke={INK} strokeWidth={s} />
          <Ellipse cx={32} cy={41} rx={11} ry={8} fill="#FFF3E2" />
          <Circle cx={25} cy={30} r={2.6} fill={INK} />
          <Circle cx={39} cy={30} r={2.6} fill={INK} />
          <Ellipse cx={32} cy={37} rx={4} ry={3} fill={INK} />
          <Path d="M32 40 v3 M28 43 q4 3 8 0" stroke={INK} strokeWidth={2} fill="none" strokeLinecap="round" />
          <Path d="M30 45 q2 6 4 0 z" fill="#F47A8A" />
        </G>
      )}
    </Svg>
  );
}
