// The light of the finale flyover (S0021), as data: a golden hour over Kosice, and the blue hour of a winter evening in the Christmas version. js/world.ts blends to it
// (`updateWorld`, `day.look`), js/haze.ts and the sky dome take the haze colours. Everything here is a look; nothing reads it for game rules.
export interface SkyLook {
  /** Where the sun stands: bearing (degrees, 0 = north, 90 = east) and height over the horizon (degrees). The light comes from there too. */
  sunAt: [number, number];
  top: number; mid: number;            // sky: high up, and the pale band over the horizon
  warm: number; cool: number;          // horizon and haze: towards the sun, away from it
  cloud: number; cover: number;
  sunCol: number; sun: number;         // sunlight
  skyFill: number; groundFill: number; hemi: number; env: number;      // the fill of the shadow sides: colour from above, bounced from below, strengths
  night: number; dusk: number;         // lit windows and lamps (0..1), the warm grade of js/post.ts (0..1)
  exposure: number;
  air: [number, number, number];       // haze: distance scale (m), exponent, thickest
}
export const FINALE_LOOKS: { normal: SkyLook; xmas: SkyLook } = {
  normal: {
    sunAt: [287, 13], top: 0x1d55b4, mid: 0xf2d6b0, warm: 0xffa558, cool: 0x8fa9d2, cloud: 0xffd2a8, cover: 0.16,
    sunCol: 0xffb068, sun: 4.4, skyFill: 0x86a8f0, groundFill: 0x6a5f58, hemi: 1.45, env: 0.2, night: 0.1, dusk: 0.2, exposure: 1.08,
    air: [6200, 1.3, 0.93],
  },
  xmas: {
    sunAt: [248, 12], top: 0x0a1636, mid: 0x3c56a4, warm: 0xb87680, cool: 0x35508e, cloud: 0x3d4670, cover: 0.2,
    sunCol: 0xc9c2ee, sun: 0.4, skyFill: 0x6f9af4, groundFill: 0x37497c, hemi: 1.05, env: 0.12, night: 0.85, dusk: 0.0, exposure: 1.0,
    air: [6000, 1.3, 0.92],
  },
};
