// Money, dates and small words, the way the website shows them.
export const kwacha = (n: number | string | null | undefined) => {
  const v = Number(n) || 0;
  return `K ${v.toLocaleString("en-US", { maximumFractionDigits: v % 1 ? 2 : 0 })}`;
};

export const compactKwacha = (n: number | string | null | undefined) => {
  const v = Number(n) || 0;
  if (v >= 1e6) return `K ${(v / 1e6).toFixed(v >= 1e7 ? 0 : 1)}M`;
  if (v >= 1e4) return `K ${Math.round(v / 1e3)}k`;
  return kwacha(v);
};

export const shortDate = (d?: string | null) =>
  d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "";

export const fullDate = (d?: string | null) =>
  d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";

// "Mon 09:12" within the week, "15 Dec, 09:12" before that (timelines).
export function stamp(d?: string | null) {
  if (!d) return "";
  const t = new Date(d);
  const hm = t.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  if (Date.now() - t.getTime() < 6 * 86400000) return `${t.toLocaleDateString("en-GB", { weekday: "short" })} ${hm}`;
  return `${shortDate(d)}, ${hm}`;
}

export function timeAgo(d?: string | null) {
  if (!d) return "";
  const s = Math.max(0, (Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} d ago`;
  return shortDate(d);
}

const UNIT: Record<string, string> = { head: "head", lot: "lot", bale: "bale", tonne: "tonne", load: "load", item: "item", bag: "bag", kg: "kg" };
export const unitLabel = (u?: string | null) => (u ? UNIT[u] || u : "");

export const firstName = (s?: string | null) => String(s || "").trim().split(/\s+/)[0] || "";
export const initials = (s?: string | null) =>
  String(s || "?").trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
