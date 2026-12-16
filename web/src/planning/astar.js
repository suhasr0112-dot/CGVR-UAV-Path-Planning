import { MinHeap } from './minHeap.js';
import { isSegmentCollisionFree, computePathLength } from './pathSmoothing.js';

/**
 * Admissible 2.5D heuristic combining exact horizontal octile distance
 * and vertical altitude transition cost. Never overestimates remaining cost.
 */
function heuristic25D(nodeA, nodeB, spacing, verticalCostMultiplier) {
  const dx = Math.abs(nodeA.ix - nodeB.ix);
  const dz = Math.abs(nodeA.iz - nodeB.iz);
  const minD = dx < dz ? dx : dz;
  const maxD = dx > dz ? dx : dz;
  const hHoriz = spacing * (maxD + (Math.SQRT2 - 1) * minD);
  const hVert = Math.abs(nodeA.y - nodeB.y) * verticalCostMultiplier;
  return hHoriz + hVert;
}

/**
 * A* shortest-path algorithm on the 2.5D navigation graph.
 * Uses identical movement costs and edge collision validation as Dijkstra.
 * Pure JavaScript — zero Three.js dependencies.
 */
export function runAStar({ startNode, destNode, navGraph }) {
  const t0 = performance.now();
  const { navGrid } = navGraph;
  const { totalNodes, nodes, constraints, inflatedBuildingAABBs } = navGrid;

  if (!startNode || !destNode || !startNode.valid || !destNode.valid) {
    return {
      algorithm: 'astar',
      success: false,
      reason: 'Invalid or blocked start/destination node',
      path: [],
      exploredIndices: [],
      nodesExplored: 0,
      totalCost: Infinity,
      pathLength: 0,
      planningTimeMs: performance.now() - t0,
    };
  }

  const startIdx = startNode.index;
  const destIdx = destNode.index;
  const spacing = constraints.horizontalSpacing;
  const vMult = constraints.verticalCostMultiplier;

  const gScore = new Float64Array(totalNodes);
  gScore.fill(Infinity);
  const prev = new Int32Array(totalNodes);
  prev.fill(-1);
  const closed = new Uint8Array(totalNodes);

  const openHeap = new MinHeap();
  gScore[startIdx] = 0;
  openHeap.push(startIdx, heuristic25D(startNode, destNode, spacing, vMult));

  const exploredIndices = [];
  const neighbors = [];
  let found = false;

  while (openHeap.size > 0) {
    const current = openHeap.pop();
    const u = current.index;

    if (closed[u]) continue;
    closed[u] = 1;
    exploredIndices.push(u);

    if (u === destIdx) {
      found = true;
      break;
    }

    const uNode = nodes[u];
    navGraph.getNeighbors(u, neighbors);

    for (let i = 0; i < neighbors.length; i++) {
      const { index: v, cost } = neighbors[i];
      if (closed[v]) continue;

      const vNode = nodes[v];
      if (!isSegmentCollisionFree(uNode.x, uNode.y, uNode.z, vNode.x, vNode.y, vNode.z, inflatedBuildingAABBs)) {
        continue;
      }

      const tentativeG = gScore[u] + cost;
      if (tentativeG < gScore[v]) {
        gScore[v] = tentativeG;
        prev[v] = u;
        const f = tentativeG + heuristic25D(vNode, destNode, spacing, vMult);
        openHeap.push(v, f);
      }
    }
  }

  if (!found) {
    return {
      algorithm: 'astar',
      success: false,
      reason: 'Destination is unreachable from start under current constraints',
      path: [],
      exploredIndices,
      nodesExplored: exploredIndices.length,
      totalCost: Infinity,
      pathLength: 0,
      planningTimeMs: performance.now() - t0,
    };
  }

  const path = [];
  let cur = destIdx;
  while (cur !== -1) {
    path.push(nodes[cur]);
    cur = prev[cur];
  }
  path.reverse();

  return {
    algorithm: 'astar',
    success: true,
    reason: 'Path found',
    path,
    exploredIndices,
    nodesExplored: exploredIndices.length,
    totalCost: gScore[destIdx],
    pathLength: computePathLength(path),
    planningTimeMs: performance.now() - t0,
  };
}
