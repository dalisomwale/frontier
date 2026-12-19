// The web build has no native map: screens fall back to PointPicker.
import { forwardRef } from "react";
import { Point } from "./place";

export const HAS_MAP = false;

export type MapHandle = { zoom: (by: 1 | -1) => void };
type Props = { value: Point | null; onChange: (p: Point) => void; bottom?: number; radiusKm?: number; satellite?: boolean; routes?: [number, number][][] };

const FullMap = forwardRef<MapHandle, Props>(function FullMap() {
  return null;
});

export default FullMap;
