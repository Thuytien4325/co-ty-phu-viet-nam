import { CatmullRomCurve3, Vector3 } from "three";

// Coordinates in MiniatureBay's local XZ plane. The bow passes through
// the eastern and western channels, then rounds the corners of the board.
const course = new CatmullRomCurve3(
  [
    [4.65, 6.98],
    [0, 9.84],
    [-4.55, 7.1],
    [-8.44, 6.66],
    [-10.97, 3.71],
    [-10.46, 1.46],
    [-10.35, 0.1],
    [-10.71, -1.86],
    [-11.76, -3.6],
    [-9.72, -7.34],
    [-7.7, -8.54],
    [-4.9, -9.97],
    [0, -10.45],
    [5.1, -10.1],
    [7.93, -8.54],
    [10.23, -7.35],
    [11.76, -3.7],
    [10.56, -1.65],
    [10.35, 0.05],
    [10.68, 1.86],
    [11.04, 3.72],
    [10.1, 5.8],
    [7.61, 6.91],
  ].map(([x, z]) => new Vector3(x, 0, z)),
  true,
);
course.arcLengthDivisions = 640;

export const bayLapSeconds = 88;
export const bayFleet = [0.145, 0.3, 0.5, 0.67, 0.84];
export function bayPoint(seconds: number, offset: number, out: Vector3) {
  const u = seconds / bayLapSeconds + offset;
  return course.getPointAt(u - Math.floor(u), out);
}
