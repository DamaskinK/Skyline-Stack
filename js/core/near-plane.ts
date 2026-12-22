// The camera's near plane by its height above the city (S0026). Pure, no browser.
// The depth buffer has 24 bits, and its step grows with the square of the distance over the near plane: at 0.5 m it is 43 mm at 600 m, more than the 5 to 20 mm between
// the flat layers of the ground (js/core/layers.ts), so roads, paths and lawns fought for the same pixels under every high flight. Nothing stands within a few metres of a
// camera that flies high, so the plane moves out there; down between the houses, and in the free camera (it goes up to walls), it stays at 0.5 m.
export const NEAR_BASE = 0.5;
export function nearPlane(height: number, free: boolean): number {
  if (free || !(height >= 30)) return NEAR_BASE;
  return height < 60 ? 1 : height < 200 ? 2 : 4;
}
