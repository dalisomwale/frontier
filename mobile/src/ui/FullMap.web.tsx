// The web build has no native map: screens fall back to PointPicker.
import { forwardRef } from "react";
import { Point } from "./place";

export const HAS_MAP = false;

export type MapHandle = { zoom: (by: 1 | -1) => void };
export type MapVehicle = { lat: number; lng: number; sizes: string[] };
type Props = {
  value: Point | null; onChange: (p: Point) => void; bottom?: number; radiusKm?: number; satellite?: boolean; routes?: [number, number][][];
  flag?: boolean; searching?: boolean; vehicles?: MapVehicle[];
};

const FullMap = forwardRef<MapHandle, Props>(function FullMap() {
  return null;
});

export default FullMap;
