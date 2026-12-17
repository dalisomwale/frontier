// The web build has no native map: screens fall back to PointPicker.
import { Point } from "./place";

export const HAS_MAP = false;

export default function FullMap(_: { value: Point | null; onChange: (p: Point) => void; bottom?: number; radiusKm?: number }) {
  return null;
}
