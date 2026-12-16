import { MinHeap } from './minHeap.js';
import { isSegmentCollisionFree, computePathLength } from './pathSmoothing.js';

/**
 * Dijkstra's shortest-path algorithm on the 2.5D navigation graph.
 * Validates full edges against inflated building AABBs.
 * Pure JavaScript — zero Three.js dependencies.
 */
export function runDijkstra({ startNode, destNode, navGraph }) {
  const t0 = performance.now();
  const { navGrid } = navGraph;
  const { totalNodes, nodes, inflatedBuildingAABBs } = navGrid;

  if (!startNode || !destNode || !startNode.valid || !destNode.valid) {
    return {
      algorithm: 'dijkstra',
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

  const dist = new Float64Array(totalNodes);
  dist.fill(Infinity);
  const prev = new Int32Array(totalNodes);
  prev.fill(-1);
  const visited = new Uint8Array(totalNodes);

  const pq = new MinHeap();
  dist[startIdx] = 0;
  pq.push(startIdx, 0);

  const exploredIndices = [];
  const neighbors = [];
  let found = false;

  while (pq.size > 0) {
    const current = pq.pop();
    const u = current.index;

    if (visited[u]) continue;
    visited[u] = 1;
    exploredIndices.push(u);

    if (u === destIdx) {
      found = true;
      break;
    }

    const uNode = nodes[u];
    navGraph.getNeighbors(u, neighbors);

    for (let i = 0; i < neighbors.length; i++) {
      const { index: v, cost } = neighbors[i];
      if (visited[v]) continue;

      const vNode = nodes[v];
      if (!isSegmentCollisionFree(uNode.x, uNode.y, uNode.z, vNode.x, vNode.y, vNode.z, inflatedBuildingAABBs)) {
        continue;
      }

      const alt = dist[u] + cost;
      if (alt < dist[v]) {
        dist[v] = alt;
        prev[v] = u;
        pq.push(v, alt);
      }
    }
  }

  if (!found) {
    return {
      algorithm: 'dijkstra',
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
    algorithm: 'dijkstra',
    success: true,
    reason: 'Path found',
    path,
    exploredIndices,
    nodesExplored: exploredIndices.length,
    totalCost: dist[destIdx],
    pathLength: computePathLength(path),
    planningTimeMs: performance.now() - t0,
  };
}
