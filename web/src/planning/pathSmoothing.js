/**
 * 3D segment-vs-AABB collision validation and safe path smoothing.
 * Pure JavaScript — zero Three.js dependencies.
 */

function segmentIntersectsAABB(ax, ay, az, bx, by, bz, box) {
  let tMin = 0;
  let tMax = 1;

  const dx = bx - ax;
  if (Math.abs(dx) < 1e-9) {
    if (ax < box.minX || ax > box.maxX) return false;
  } else {
    const invD = 1 / dx;
    let t1 = (box.minX - ax) * invD;
    let t2 = (box.maxX - ax) * invD;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  const dy = by - ay;
  if (Math.abs(dy) < 1e-9) {
    if (ay < 0 || ay > box.maxY) return false;
  } else {
    const invD = 1 / dy;
    let t1 = (0 - ay) * invD;
    let t2 = (box.maxY - ay) * invD;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  const dz = bz - az;
  if (Math.abs(dz) < 1e-9) {
    if (az < box.minZ || az > box.maxZ) return false;
  } else {
    const invD = 1 / dz;
    let t1 = (box.minZ - az) * invD;
    let t2 = (box.maxZ - az) * invD;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  return tMin <= tMax;
}

/**
 * Validate that the entire 3D line segment between two positions is free of
 * any intersection with inflated static building AABBs.
 */
export function isSegmentCollisionFree(ax, ay, az, bx, by, bz, inflatedAABBs) {
  const minX = Math.min(ax, bx);
  const maxX = Math.max(ax, bx);
  const minY = Math.min(ay, by);
  const minZ = Math.min(az, bz);
  const maxZ = Math.max(az, bz);

  for (let i = 0; i < inflatedAABBs.length; i++) {
    const b = inflatedAABBs[i];
    if (minY > b.maxY) continue;
    if (maxX < b.minX || minX > b.maxX || maxZ < b.minZ || minZ > b.maxZ) continue;
    if (segmentIntersectsAABB(ax, ay, az, bx, by, bz, b)) {
      return false;
    }
  }
  return true;
}

/**
 * Greedy string-pulling path smoothing within each constant-altitude segment
 * (preserves valid vertical transitions and checks full 3D segment clearance).
 */
export function smoothPath(rawPath, navGrid) {
  if (!rawPath || rawPath.length <= 2) return rawPath ? [...rawPath] : [];

  const aabbs = navGrid.inflatedBuildingAABBs;
  const smoothed = [rawPath[0]];
  let anchorIdx = 0;

  while (anchorIdx < rawPath.length - 1) {
    let farthestIdx = anchorIdx + 1;

    // Only shortcut across nodes at the same altitude layer to preserve valid vertical climbs/descents
    for (let probe = rawPath.length - 1; probe > anchorIdx + 1; probe--) {
      if (rawPath[probe].layer !== rawPath[anchorIdx].layer) continue;

      // Ensure all intermediate nodes share the same layer so we don't skip altitude changes
      let sameLayerSpan = true;
      for (let k = anchorIdx + 1; k < probe; k++) {
        if (rawPath[k].layer !== rawPath[anchorIdx].layer) {
          sameLayerSpan = false;
          break;
        }
      }
      if (!sameLayerSpan) continue;

      const a = rawPath[anchorIdx];
      const b = rawPath[probe];
      if (isSegmentCollisionFree(a.x, a.y, a.z, b.x, b.y, b.z, aabbs)) {
        farthestIdx = probe;
        break;
      }
    }

    smoothed.push(rawPath[farthestIdx]);
    anchorIdx = farthestIdx;
  }

  return smoothed;
}

export function computePathLength(path) {
  if (!path || path.length < 2) return 0;
  let len = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    len += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  }
  return len;
}
