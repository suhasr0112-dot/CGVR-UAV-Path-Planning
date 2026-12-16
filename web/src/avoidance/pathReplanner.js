import { MinHeap } from '../planning/minHeap.js';
import { isSegmentCollisionFree, smoothPath, computePathLength } from '../planning/pathSmoothing.js';
import {
  DEFAULT_AVOIDANCE_CONFIG,
  segmentObstacleMinSeparation,
  checkRouteDynamicSafety,
} from './dynamicAvoidance.js';

function heuristic25D(nodeA, nodeB, spacing, verticalCostMultiplier) {
  const dx = Math.abs(nodeA.ix - nodeB.ix);
  const dz = Math.abs(nodeA.iz - nodeB.iz);
  const minD = dx < dz ? dx : dz;
  const maxD = dx > dz ? dx : dz;
  return spacing * (maxD + (Math.SQRT2 - 1) * minD) + Math.abs(nodeA.y - nodeB.y) * verticalCostMultiplier;
}

function findNearestValidStartNode(pos, navGrid) {
  const { nodes, constraints } = navGrid;
  // Find closest altitude layer
  let bestLayer = 0;
  let bestLayerDiff = Infinity;
  for (let l = 0; l < constraints.altitudeLayers.length; l++) {
    const d = Math.abs(pos.y - constraints.altitudeLayers[l]);
    if (d < bestLayerDiff) {
      bestLayerDiff = d;
      bestLayer = l;
    }
  }

  const direct = navGrid.getNodeAtWorld(pos.x, pos.z, bestLayer);
  if (direct && direct.valid && isSegmentCollisionFree(pos.x, pos.y, pos.z, direct.x, direct.y, direct.z, navGrid.inflatedBuildingAABBs)) {
    return direct;
  }

  // Fallback: search nearby nodes across all layers reachable collision-free
  let bestNode = null;
  let bestDist = Infinity;
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (!n.valid) continue;
    const d = Math.hypot(n.x - pos.x, n.y - pos.y, n.z - pos.z);
    if (d > 20 || d >= bestDist) continue;
    if (isSegmentCollisionFree(pos.x, pos.y, pos.z, n.x, n.y, n.z, navGrid.inflatedBuildingAABBs)) {
      bestDist = d;
      bestNode = n;
    }
  }
  return bestNode;
}

/**
 * Time-aware A* path replanner that preserves the original destination and
 * static building clearances while avoiding predicted dynamic obstacle corridors.
 * Never mutates navGrid or navGraph.
 */
export function replanAvoidancePath({
  currentPos,
  destNode,
  navGraph,
  obstacles,
  cruiseSpeed = 16,
  config = DEFAULT_AVOIDANCE_CONFIG,
}) {
  const t0 = performance.now();
  if (!navGraph || !destNode || !destNode.valid) {
    return { success: false, reason: 'Invalid destination or navigation graph', path: [], planningTimeMs: 0 };
  }

  const { navGrid } = navGraph;
  const { totalNodes, nodes, constraints, inflatedBuildingAABBs } = navGrid;
  const startNode = findNearestValidStartNode(currentPos, navGrid);

  if (!startNode) {
    return { success: false, reason: 'No collision-free entry node near UAV', path: [], planningTimeMs: performance.now() - t0 };
  }

  const startIdx = startNode.index;
  const destIdx = destNode.index;
  const spacing = constraints.horizontalSpacing;
  const vMult = constraints.verticalCostMultiplier;
  const effSpeed = Math.max(2, cruiseSpeed);

  // Entry time from currentPos -> startNode
  const entryDist = Math.hypot(startNode.x - currentPos.x, startNode.y - currentPos.y, startNode.z - currentPos.z);
  const entryTime = entryDist / effSpeed;

  const gScore = new Float64Array(totalNodes);
  gScore.fill(Infinity);
  const arrivalTime = new Float64Array(totalNodes);
  arrivalTime.fill(Infinity);
  const prev = new Int32Array(totalNodes);
  prev.fill(-1);
  const closed = new Uint8Array(totalNodes);

  const openHeap = new MinHeap();
  gScore[startIdx] = 0;
  arrivalTime[startIdx] = entryTime;
  openHeap.push(startIdx, heuristic25D(startNode, destNode, spacing, vMult));

  const neighbors = [];
  let found = false;

  while (openHeap.size > 0) {
    const current = openHeap.pop();
    const u = current.index;

    if (closed[u]) continue;
    closed[u] = 1;

    if (u === destIdx) {
      found = true;
      break;
    }

    const uNode = nodes[u];
    const tU = arrivalTime[u];
    navGraph.getNeighbors(u, neighbors);

    for (let i = 0; i < neighbors.length; i++) {
      const { index: v, cost } = neighbors[i];
      if (closed[v]) continue;

      const vNode = nodes[v];
      if (!isSegmentCollisionFree(uNode.x, uNode.y, uNode.z, vNode.x, vNode.y, vNode.z, inflatedBuildingAABBs)) {
        continue;
      }

      const segDist = Math.hypot(vNode.x - uNode.x, vNode.y - uNode.y, vNode.z - uNode.z);
      const tV = tU + segDist / effSpeed;

      // Check time-windowed dynamic obstacle clearance with +/-0.3s acceleration uncertainty pad
      let dynamicallyBlocked = false;
      if (tU <= config.horizonSec + 1.5) {
        const tCheck0 = Math.max(0, tU - 0.3);
        const tCheck1 = tV + 0.3;
        for (let o = 0; o < obstacles.length; o++) {
          const obs = obstacles[o];
          if (!obs.active) continue;
          const combinedR = config.uavRadius + (obs.boundingRadius || 1.2) + config.safetyMargin;
          const { minSeparation } = segmentObstacleMinSeparation(uNode, vNode, tCheck0, tCheck1, obs);
          if (minSeparation <= combinedR) {
            dynamicallyBlocked = true;
            break;
          }
        }
      }
      if (dynamicallyBlocked) continue;

      const tentativeG = gScore[u] + cost;
      if (tentativeG < gScore[v]) {
        gScore[v] = tentativeG;
        arrivalTime[v] = tV;
        prev[v] = u;
        openHeap.push(v, tentativeG + heuristic25D(vNode, destNode, spacing, vMult));
      }
    }
  }

  if (!found) {
    return {
      success: false,
      reason: 'No safe alternative route around dynamic obstacles',
      path: [],
      planningTimeMs: performance.now() - t0,
    };
  }

  const rawPath = [];
  let cur = destIdx;
  while (cur !== -1) {
    rawPath.push(nodes[cur]);
    cur = prev[cur];
  }
  rawPath.reverse();

  // Avoid backward jog to startNode if UAV can safely fly directly to rawPath[1]
  if (rawPath.length >= 2) {
    const p1 = rawPath[1];
    if (isSegmentCollisionFree(currentPos.x, currentPos.y, currentPos.z, p1.x, p1.y, p1.z, inflatedBuildingAABBs)) {
      const segDur = Math.hypot(p1.x - currentPos.x, p1.y - currentPos.y, p1.z - currentPos.z) / effSpeed;
      let segSafe = true;
      for (let o = 0; o < obstacles.length; o++) {
        const obs = obstacles[o];
        if (!obs.active) continue;
        const combinedR = config.uavRadius + (obs.boundingRadius || 1.2) + config.safetyMargin;
        if (segmentObstacleMinSeparation(currentPos, p1, 0, segDur, obs).minSeparation <= combinedR) {
          segSafe = false;
          break;
        }
      }
      if (segSafe) {
        rawPath.shift();
      }
    }
  }

  // Smooth and then explicitly validate BOTH static and dynamic safety
  const smoothed = smoothPath(rawPath, navGrid);
  let candidatePath = smoothed;

  const staticOk = candidatePath.every((wp, idx) =>
    idx === 0 || isSegmentCollisionFree(
      candidatePath[idx - 1].x, candidatePath[idx - 1].y, candidatePath[idx - 1].z,
      wp.x, wp.y, wp.z,
      inflatedBuildingAABBs
    )
  );
  const dynCheck = checkRouteDynamicSafety({
    uavPos: currentPos,
    waypoints: candidatePath,
    startIndex: 0,
    cruiseSpeed: effSpeed,
    obstacles,
    config,
  });

  if (!staticOk || !dynCheck.safe) {
    // Fallback to rawPath if smoothing introduced a dynamic conflict
    const rawDynCheck = checkRouteDynamicSafety({
      uavPos: currentPos,
      waypoints: rawPath,
      startIndex: 0,
      cruiseSpeed: effSpeed,
      obstacles,
      config,
    });
    if (!rawDynCheck.safe) {
      return {
        success: false,
        reason: 'Candidate route failed dynamic safety validation',
        path: [],
        planningTimeMs: performance.now() - t0,
      };
    }
    candidatePath = rawPath;
  }

  return {
    success: true,
    reason: 'Alternative collision-free route found',
    path: candidatePath,
    rawPath,
    pathLength: computePathLength(candidatePath),
    planningTimeMs: performance.now() - t0,
  };
}
