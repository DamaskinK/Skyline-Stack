// Which buildings of the far city carry a tower with a spire (S0008 01).
/** Class 7 of far.bin: only buildings tagged building=church or cathedral (scripts/build-far-city.mjs); chapels, monasteries, synagogues and shrines are not. */
export const CHURCH_CLASS = 7;
/** A church needs more than this many m2 of footprint for a tower. */
export const SPIRE_MIN_AREA = 220;
export const hasSpire = (cls: number, area: number): boolean => cls === CHURCH_CLASS && area > SPIRE_MIN_AREA;
