// Catmull-Rom through 5 control points at x = 0, .25, .5, .75, 1.
// Must stay in sync with curveAt() in shader.ts.
function cr(a: number, b: number, c: number, d: number, f: number) {
  return 0.5 * (2 * b + (-a + c) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (-a + 3 * b - 3 * c + d) * f * f * f);
}

export function curveAt(p: number[], x: number): number {
  const [c0, c1, c2, c3, c4] = p;
  const t = Math.min(Math.max(x, 0), 1) * 4;
  let y: number;
  if (t < 1) y = cr(2 * c0 - c1, c0, c1, c2, t);
  else if (t < 2) y = cr(c0, c1, c2, c3, t - 1);
  else if (t < 3) y = cr(c1, c2, c3, c4, t - 2);
  else y = cr(c2, c3, c4, 2 * c4 - c3, t - 3);
  return Math.min(Math.max(y, 0), 1);
}
