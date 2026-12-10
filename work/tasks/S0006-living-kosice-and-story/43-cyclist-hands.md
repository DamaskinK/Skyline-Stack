# 43: Cyclists hold the handlebars

**What to build:** Developer: cyclists must hold the handlebars. Pose the rider so both hands rest on the grips, feet on the pedals (pedalling), on all rider types and both LODs.

**Blocked by:** None

**Type:** bugfix
**Status:** done

- [x] Close shot of a riding cyclist from the side and from the front (`shots/43`, local).

## Comments
Both hands now hold the grips. Arms are separate meshes (two bones per arm, like the pedalling legs) solved by a two-bone solver in `js/core/rider-pose.ts`; elbow bends out and down; torso lean 0.7 rad; handlebar raised to y 0.76 with dark rubber grips at x +-0.2. Riders are always full size (no kid scale) so the reach fits. Feet already pedal with the wheel speed (S0004 15). All riders share one figure builder and one LOD; no pushing-bike state exists and parked bikes carry no rider, so nothing else to pose. Test: `tests/core/rider-pose.test.ts` (hand within 3 cm of the grip). Shots `shots/43/{high,low}-{side,front,three,threeback}.png` (local); script `tests/browser/s6-43-cyclist.mjs`. check.mjs all PASS, 60 fps, 721 draw calls (+4 meshes per cyclist, up to 7 cyclists).
