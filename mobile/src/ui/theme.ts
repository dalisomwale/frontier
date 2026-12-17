// Colours, type and spacing from the app design (Frontier Marketplace · App
// Design, "All modules"): Bricolage Grotesque headings in a green gradient,
// Inter for everything else, green-gradient buttons, gold-gradient chips and
// a soft green wash at the top of each screen.
export const C = {
  page: "#FBFCFA",       // screen background
  wash: "#E8F4D6",       // top of the screen's background wash
  canvas: "#F4F6F1",     // behind cards, tablet chrome
  card: "#FFFFFF",
  ink: "#0F1A12",        // headings and main text
  text: "#1F2A22",
  muted: "#5F6A61",
  faint: "#8A948A",      // placeholders, inactive tab icons
  line: "#EEF2EA",
  border: "#E2E7DE",     // outlined buttons and option boxes
  fill: "#EEF2EA",       // inputs, chips, stat cards, icon circles
  tint: "#EEF2EA",
  green: "#166534",      // links, prices, icons
  greenDark: "#14532D",
  greenSoft: "#DCEBD3",
  lime: "#4D7C0F",
  side: "#0D1F13",       // admin sidebar
  sideEnd: "#0A1A0F",
  sideActive: "#1F3A28",
  sideText: "#C9D3CB",
  orange: "#C2410C",     // sign out, problems
  dot: "#D97706",        // "something new" dots
  star: "#F59E0B",
  amberSoft: "#FDE68A",
  amberText: "#854D0E",
  redSoft: "#FDE2E2",
  redText: "#B91C1C",
  greySoft: "#EEF2EA",
  greyText: "#4B554D",
  online: "#22C55E",
  trackOff: "#D5DCD0",
};

// Gradients (left to right unless a screen says otherwise).
export const G = {
  title: ["#14532D", "#65A30D"] as const,   // headings
  button: ["#166534", "#4D7C0F"] as const,  // main buttons, "You earn" cards, toggles
  gold: ["#FDE047", "#BEF264"] as const,    // chosen chip, tab, option; icon circles
  wash: [C.wash, C.page] as const,          // top of every screen
  bar: ["#D9E8D2", "#D9E8D2"] as const,
  barLatest: ["#65A30D", "#14532D"] as const, // the latest bar in charts (top to bottom)
};

export const F = {
  regular: "Inter_400Regular",
  medium: "Inter_500Medium",
  semibold: "Inter_600SemiBold",
  bold: "Inter_700Bold",
  heavy: "Bricolage",                       // Bricolage Grotesque 96pt ExtraBold
};

export const S = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28, gutter: 24 };
export const R = { sm: 10, md: 14, lg: 18, pill: 999 };

export type Tone = "good" | "warn" | "bad" | "off" | "info";
export const TONE: Record<Tone, { bg: string; fg: string }> = {
  good: { bg: C.greenSoft, fg: C.greenDark },
  warn: { bg: C.amberSoft, fg: C.amberText },
  bad: { bg: C.redSoft, fg: C.redText },
  off: { bg: C.greySoft, fg: C.greyText },
  info: { bg: C.tint, fg: C.text },
};
