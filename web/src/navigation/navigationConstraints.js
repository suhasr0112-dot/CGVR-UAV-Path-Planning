/**
 * Default navigation & safety constraints for the 2.5D UAV flight space.
 * Pure JavaScript — zero Three.js dependencies.
 */
export const DEFAULT_NAVIGATION_CONSTRAINTS = {
  horizontalSpacing: 2,          // World units between grid columns/rows (2 or 4)
  altitudeLayers: [8, 14, 20, 26, 32], // Discrete flight altitude layers (world units)
  minAltitude: 8,
  maxAltitude: 32,
  horizontalSafetyMargin: 1.5,   // UAV radius + lateral clearance around building AABBs
  verticalSafetyMargin: 1.5,     // Vertical clearance above rooftop/penthouse/solar structures
  verticalCostMultiplier: 1.25,  // Slight preference for level flight over unnecessary climbs
  allowDiagonal: true,
  preventCornerCutting: true,
  disallowWaterTakeoff: true,    // Disallow ground takeoff/landing over Water (material === 4)
};

export function createNavigationConstraints(overrides = {}) {
  const merged = {
    ...DEFAULT_NAVIGATION_CONSTRAINTS,
    ...overrides,
  };
  merged.altitudeLayers = [...merged.altitudeLayers].sort((a, b) => a - b);
  merged.minAltitude = merged.altitudeLayers[0];
  merged.maxAltitude = merged.altitudeLayers[merged.altitudeLayers.length - 1];
  return merged;
}
