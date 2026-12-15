// Colours, type and spacing from the app design (Frontier Marketplace · App
// Design PDF), with the website's brand font.
export const C = {
  page: "#FAFAF8",       // screen background
  canvas: "#F4F5F1",     // behind cards, tablet chrome
  card: "#FFFFFF",
  ink: "#101810",        // headings and main text
  text: "#2B332C",
  muted: "#6B7280",
  faint: "#9AA29A",
  line: "#E7EAE3",
  fill: "#EAEEE6",       // inputs, chips, stat cards
  tint: "#E5ECE1",       // icon circles
  green: "#166534",      // buttons, prices, active
  greenDark: "#0F4D27",
  greenSoft: "#DCEBD8",
  side: "#0D1F13",       // admin sidebar
  sideActive: "#1F3A28",
  orange: "#C2410C",     // sign out, problems
  amberSoft: "#FDE68A",
  amberText: "#854D0E",
  redSoft: "#FEE2E2",
  redText: "#B91C1C",
  greySoft: "#ECEDEA",
  greyText: "#4B5563",
  online: "#22C55E",
};

export const F = {
  regular: "DMSans_400Regular",
  medium: "DMSans_500Medium",
  semibold: "DMSans_600SemiBold",
  bold: "DMSans_700Bold",
  heavy: "DMSans_800ExtraBold",
};

export const S = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28, gutter: 20 };
export const R = { sm: 10, md: 14, lg: 18, pill: 999 };

export type Tone = "good" | "warn" | "bad" | "off" | "info";
export const TONE: Record<Tone, { bg: string; fg: string }> = {
  good: { bg: C.greenSoft, fg: C.green },
  warn: { bg: C.amberSoft, fg: C.amberText },
  bad: { bg: C.redSoft, fg: C.redText },
  off: { bg: C.greySoft, fg: C.greyText },
  info: { bg: C.tint, fg: C.text },
};
