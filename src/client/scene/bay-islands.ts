export const islandScale = 0.8;
export const shoreX = (x: number) => x * islandScale + Math.sign(x) * 2.22;
export const shoreZ = (z: number) => z * islandScale + (z < 0 ? -2.79 : 1.74);
export const islands = [
  [-6.1, -4.3, 2.05, 1.32],
  [-8.5, -2.4, 1.65, 1.06],
  [-3.7, -6.2, 1.45, 0.92],
  [5.65, -4.34, 2.45, 1.38],
  [8.51, -2.4, 1.43, 1.18],
  [3.3, -6.45, 1.3, 0.73],
  [6.44, 3.88, 2.48, 1.26],
  [-7.56, 3.98, 0.87, 1.09],
  [-5.04, 4.06, 0.83, 0.94],
  [-8.7, 2.54, 1.15, 0.92],
  [8.86, 1.96, 1.1, 0.83],
] as const;
