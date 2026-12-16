/**
 * Lightweight 2.5D navigation node representation and index utilities.
 * Pure JavaScript — zero Three.js dependencies.
 */
export function createNavigationNode({
  index,
  ix,
  iz,
  layer,
  x,
  y,
  z,
  valid,
  blockedByBuildingId = -1,
  groundMaterial = 0,
  canTakeoffLand = false,
}) {
  return {
    index,
    ix,
    iz,
    layer,
    x,
    y,
    z,
    valid,
    blockedByBuildingId,
    groundMaterial,
    canTakeoffLand,
  };
}
