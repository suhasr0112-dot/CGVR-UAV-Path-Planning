/**
 * Dynamic 3D collision prediction using Closest Point of Approach (CPA)
 * and route-segment arrival timing.
 * Pure JavaScript — zero Three.js dependencies.
 */

export const RISK_LEVELS = {
  CLEAR: 'CLEAR',
  LOW: 'LOW',
  MEDIUM: 'MEDIUM',
  HIGH: 'HIGH',
};

export const DEFAULT_AVOIDANCE_CONFIG = {
  horizonSec: 6.0,
  uavRadius: 1.25,
  safetyMargin: 1.5,
  mediumBuffer: 2.8,
  lowBuffer: 6.0,
  predictionIntervalSec: 0.1,
};

/**
 * Compute exact 3D Closest Point of Approach (CPA) between a moving UAV and a moving obstacle.
 */
export function computeObstacleCPA(uavPos, uavVel, obstacle, config = DEFAULT_AVOIDANCE_CONFIG) {
  const rx = obstacle.position.x - uavPos.x;
  const ry = obstacle.position.y - uavPos.y;
  const rz = obstacle.position.z - uavPos.z;
  const currentDistance = Math.hypot(rx, ry, rz);
  const horizontalSeparation = Math.hypot(rx, rz);
  const verticalSeparation = Math.abs(ry);

  const rvx = (obstacle.velocity?.vx || 0) - (uavVel?.vx || 0);
  const rvy = (obstacle.velocity?.vy || 0) - (uavVel?.vy || 0);
  const rvz = (obstacle.velocity?.vz || 0) - (uavVel?.vz || 0);
  const relSpeedSq = rvx * rvx + rvy * rvy + rvz * rvz;

  const combinedRadius = config.uavRadius + (obstacle.boundingRadius || 1.2) + config.safetyMargin;
  const dot = rx * rvx + ry * rvy + rz * rvz;

  const converging = dot < -1e-4;
  const diverging = dot > 1e-4;
  const parallel = !converging && !diverging;

  let tCPA = 0;
  let minSeparation = currentDistance;
  let minHorizSep = horizontalSeparation;
  let minVertSep = verticalSeparation;

  if (relSpeedSq >= 1e-6 && converging) {
    tCPA = Math.min(config.horizonSec, -dot / relSpeedSq);
    const px = rx + rvx * tCPA;
    const py = ry + rvy * tCPA;
    const pz = rz + rvz * tCPA;
    minSeparation = Math.hypot(px, py, pz);
    minHorizSep = Math.hypot(px, pz);
    minVertSep = Math.abs(py);
  }

  let risk = RISK_LEVELS.CLEAR;
  if (currentDistance <= combinedRadius) {
    risk = RISK_LEVELS.HIGH;
  } else if (converging && minSeparation <= combinedRadius) {
    risk = RISK_LEVELS.HIGH;
  } else if (converging && minSeparation <= combinedRadius + config.mediumBuffer) {
    risk = RISK_LEVELS.MEDIUM;
  } else if (
    minSeparation <= combinedRadius + config.lowBuffer ||
    currentDistance <= combinedRadius + config.lowBuffer
  ) {
    risk = RISK_LEVELS.LOW;
  }

  return {
    obstacleId: obstacle.id,
    obstacleType: obstacle.type,
    relPos: { x: rx, y: ry, z: rz },
    relVel: { vx: rvx, vy: rvy, vz: rvz },
    currentDistance,
    horizontalSeparation,
    verticalSeparation,
    tCPA,
    minSeparation,
    minHorizSep,
    minVertSep,
    combinedRadius,
    converging,
    diverging,
    parallel,
    risk,
  };
}

const RISK_RANK = {
  [RISK_LEVELS.CLEAR]: 0,
  [RISK_LEVELS.LOW]: 1,
  [RISK_LEVELS.MEDIUM]: 2,
  [RISK_LEVELS.HIGH]: 3,
};

export function maxRisk(a, b) {
  return RISK_RANK[a] >= RISK_RANK[b] ? a : b;
}

/**
 * Evaluate exact 3D CPA over a linear segment [pA -> pB] traversed during [tStart, tEnd]
 * against an obstacle's linear predicted motion.
 */
export function segmentObstacleMinSeparation(pA, pB, tStart, tEnd, obstacle) {
  const segDur = tEnd - tStart;
  if (segDur <= 1e-6) {
    const ox = obstacle.position.x + (obstacle.velocity?.vx || 0) * tStart;
    const oy = obstacle.position.y + (obstacle.velocity?.vy || 0) * tStart;
    const oz = obstacle.position.z + (obstacle.velocity?.vz || 0) * tStart;
    return {
      minSeparation: Math.hypot(ox - pA.x, oy - pA.y, oz - pA.z),
      tClosest: tStart,
      segConverging: false,
    };
  }

  const uvx = (pB.x - pA.x) / segDur;
  const uvy = (pB.y - pA.y) / segDur;
  const uvz = (pB.z - pA.z) / segDur;

  const ovx = obstacle.velocity?.vx || 0;
  const ovy = obstacle.velocity?.vy || 0;
  const ovz = obstacle.velocity?.vz || 0;

  const ox0 = obstacle.position.x + ovx * tStart;
  const oy0 = obstacle.position.y + ovy * tStart;
  const oz0 = obstacle.position.z + ovz * tStart;

  const rx = ox0 - pA.x;
  const ry = oy0 - pA.y;
  const rz = oz0 - pA.z;

  const rvx = ovx - uvx;
  const rvy = ovy - uvy;
  const rvz = ovz - uvz;

  const dot = rx * rvx + ry * rvy + rz * rvz;
  const relSpeedSq = rvx * rvx + rvy * rvy + rvz * rvz;
  let localT = 0;
  if (relSpeedSq >= 1e-6 && dot < 0) {
    localT = Math.min(segDur, -dot / relSpeedSq);
  }

  const sep = Math.hypot(rx + rvx * localT, ry + rvy * localT, rz + rvz * localT);
  return {
    minSeparation: sep,
    tClosest: tStart + localT,
    segConverging: dot < -1e-4,
  };
}

function buildTimedRouteSegments(uavPos, waypoints, startIndex, currentSpeed, cruiseSpeed, horizonSec) {
  const segments = [];
  if (!waypoints || waypoints.length === 0 || startIndex >= waypoints.length) return segments;

  const nominalSpeed = Math.max(2, cruiseSpeed || 16);
  let tCursor = 0;
  let prev = uavPos;

  for (let i = startIndex; i < waypoints.length && tCursor < horizonSec; i++) {
    const next = waypoints[i];
    const dist = Math.hypot(next.x - prev.x, next.y - prev.y, next.z - prev.z);
    // Account for acceleration/deceleration on the first active segment
    const segSpeed = (i === startIndex && currentSpeed > 1)
      ? Math.max(2, (currentSpeed + nominalSpeed) * 0.5)
      : nominalSpeed;
    const dur = dist / segSpeed;
    const tEnd = Math.min(horizonSec, tCursor + dur);

    let clippedNext = next;
    if (tCursor + dur > horizonSec && dur > 1e-6) {
      const frac = (horizonSec - tCursor) / dur;
      clippedNext = {
        x: prev.x + (next.x - prev.x) * frac,
        y: prev.y + (next.y - prev.y) * frac,
        z: prev.z + (next.z - prev.z) * frac,
      };
    }

    segments.push({ pA: prev, pB: clippedNext, tStart: tCursor, tEnd });
    tCursor = tEnd;
    prev = next;
  }
  return segments;
}

/**
 * Predict collisions across active obstacles (instantaneous CPA + timed route corridor).
 * Uses fresh obstacle positions & velocities (never stale/retained HUD entries).
 */
export function predictDynamicCollisions({
  uavPos,
  uavVel,
  currentSpeed = 0,
  waypoints,
  currentWaypointIndex,
  cruiseSpeed,
  obstacles,
  sensorDetections = [],
  config = DEFAULT_AVOIDANCE_CONFIG,
}) {
  const predictions = [];
  let highestRisk = RISK_LEVELS.CLEAR;
  let primaryThreat = null;

  const detectedSet = new Set();
  for (let i = 0; i < sensorDetections.length; i++) {
    detectedSet.add(sensorDetections[i].obstacleId);
  }

  const segments = buildTimedRouteSegments(
    uavPos,
    waypoints,
    currentWaypointIndex,
    currentSpeed,
    cruiseSpeed,
    config.horizonSec
  );

  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i];
    if (!obs.active) continue;

    const cpa = computeObstacleCPA(uavPos, uavVel, obs, config);
    let routeRisk = cpa.risk;
    let bestRouteSep = cpa.minSeparation;
    let bestRouteT = cpa.tCPA;

    for (let s = 0; s < segments.length; s++) {
      const seg = segments[s];
      const { minSeparation, tClosest, segConverging } = segmentObstacleMinSeparation(
        seg.pA, seg.pB, seg.tStart, seg.tEnd, obs
      );
      if (minSeparation < bestRouteSep) {
        bestRouteSep = minSeparation;
        bestRouteT = tClosest;
      }
      if (minSeparation <= cpa.combinedRadius) {
        routeRisk = maxRisk(routeRisk, RISK_LEVELS.HIGH);
      } else if (minSeparation <= cpa.combinedRadius + config.mediumBuffer && (segConverging || cpa.converging)) {
        routeRisk = maxRisk(routeRisk, RISK_LEVELS.MEDIUM);
      }
    }

    const entry = {
      ...cpa,
      sensorConfirmed: detectedSet.has(obs.id),
      minSeparation: bestRouteSep,
      tCPA: bestRouteT,
      risk: routeRisk,
    };
    predictions.push(entry);

    if (
      RISK_RANK[entry.risk] > RISK_RANK[highestRisk] ||
      (entry.risk === highestRisk && primaryThreat && entry.minSeparation < primaryThreat.minSeparation)
    ) {
      highestRisk = entry.risk;
      primaryThreat = entry;
    } else if (!primaryThreat && entry.risk !== RISK_LEVELS.CLEAR) {
      primaryThreat = entry;
    }
  }

  return {
    highestRisk,
    primaryThreat,
    predictions,
  };
}

/**
 * Validate whether an entire waypoint sequence is free of predicted dynamic
 * obstacle conflicts over horizonSec.
 */
export function checkRouteDynamicSafety({
  uavPos,
  waypoints,
  startIndex = 0,
  currentSpeed = 0,
  cruiseSpeed,
  obstacles,
  config = DEFAULT_AVOIDANCE_CONFIG,
}) {
  if (!waypoints || waypoints.length === 0) return { safe: false, conflictObstacle: null };

  const segments = buildTimedRouteSegments(
    uavPos,
    waypoints,
    startIndex,
    currentSpeed,
    cruiseSpeed,
    config.horizonSec
  );

  for (let s = 0; s < segments.length; s++) {
    const seg = segments[s];
    for (let o = 0; o < obstacles.length; o++) {
      const obs = obstacles[o];
      if (!obs.active) continue;
      const combinedRadius = config.uavRadius + (obs.boundingRadius || 1.2) + config.safetyMargin;
      const { minSeparation } = segmentObstacleMinSeparation(seg.pA, seg.pB, seg.tStart, seg.tEnd, obs);
      if (minSeparation <= combinedRadius) {
        return { safe: false, conflictObstacle: obs, minSeparation };
      }
    }
  }

  return { safe: true, conflictObstacle: null };
}

/**
 * Evaluate whether a stationary holding position remains outside every active
 * obstacle's combined safety radius over [0, horizonSec].
 */
export function isPointSafeOverHorizon(pos, obstacles, horizonSec, config = DEFAULT_AVOIDANCE_CONFIG) {
  let minMargin = Infinity;
  let worstObstacle = null;
  let safe = true;

  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i];
    if (!obs.active) continue;
    const combinedRadius = config.uavRadius + (obs.boundingRadius || 1.2) + config.safetyMargin;
    const { minSeparation } = segmentObstacleMinSeparation(pos, pos, 0, horizonSec, obs);
    const margin = minSeparation - combinedRadius;
    if (margin < minMargin) {
      minMargin = margin;
      worstObstacle = obs;
    }
    if (minSeparation <= combinedRadius) {
      safe = false;
    }
  }

  return { safe, minMargin, worstObstacle };
}

/**
 * Search nearby valid navigation nodes for a safe holding position that:
 * 1) respects static building collision AABBs along the transit path,
 * 2) avoids all predicted moving obstacles during transit [0, tMove], and
 * 3) remains safe while holding over [tMove, horizonSec].
 */
export function findSafeHoldingPosition({
  currentPos,
  cruiseSpeed = 16,
  navGrid,
  obstacles,
  isSegmentStaticFree,
  config = DEFAULT_AVOIDANCE_CONFIG,
  maxSearchRadius = 20,
}) {
  if (!navGrid) return { found: false, node: null };
  const { nodes, inflatedBuildingAABBs } = navGrid;
  const effSpeed = Math.max(4, cruiseSpeed);

  const candidates = [];
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (!n.valid) continue;
    const d = Math.hypot(n.x - currentPos.x, n.y - currentPos.y, n.z - currentPos.z);
    if (d < 1.5 || d > maxSearchRadius) continue;
    candidates.push({ node: n, dist: d });
  }

  // Prefer short lateral/vertical displacements
  candidates.sort((a, b) => a.dist - b.dist);

  for (let i = 0; i < candidates.length; i++) {
    const { node: cand, dist } = candidates[i];
    if (
      isSegmentStaticFree &&
      !isSegmentStaticFree(currentPos.x, currentPos.y, currentPos.z, cand.x, cand.y, cand.z, inflatedBuildingAABBs)
    ) {
      continue;
    }

    const tMove = dist / effSpeed + 0.25;
    let transitSafe = true;
    let holdSafe = true;
    let minHoldMargin = Infinity;

    for (let o = 0; o < obstacles.length; o++) {
      const obs = obstacles[o];
      if (!obs.active) continue;
      const combinedRadius = config.uavRadius + (obs.boundingRadius || 1.2) + config.safetyMargin;

      // Check transit [0, tMove] accounting for acceleration ramp
      const tr = segmentObstacleMinSeparation(currentPos, cand, 0, tMove, obs);
      if (tr.minSeparation <= combinedRadius) {
        transitSafe = false;
        break;
      }

      // Check holding [tMove, horizonSec]
      const holdEnd = Math.max(tMove + 1.0, config.horizonSec);
      const hd = segmentObstacleMinSeparation(cand, cand, tMove, holdEnd, obs);
      if (hd.minSeparation <= combinedRadius) {
        holdSafe = false;
        break;
      }
      const m = hd.minSeparation - combinedRadius;
      if (m < minHoldMargin) minHoldMargin = m;
    }

    if (transitSafe && holdSafe) {
      return { found: true, node: cand, dist, tMove, holdMargin: minHoldMargin };
    }
  }

  return { found: false, node: null };
}
