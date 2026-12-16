import { runDijkstra } from './dijkstra.js';
import { runAStar } from './astar.js';
import { smoothPath, computePathLength } from './pathSmoothing.js';

/**
 * Unified path planning interface for Dijkstra and A*.
 * Pure JavaScript — zero Three.js dependencies.
 */
export function planPath({ startNode, destNode, algorithm = 'astar', navGraph, smooth = false }) {
  const runner = algorithm === 'dijkstra' ? runDijkstra : runAStar;
  const result = runner({ startNode, destNode, navGraph });

  const rawPath = result.path;
  let smoothedPath = rawPath;
  let smoothedLength = result.pathLength;

  if (result.success && smooth) {
    smoothedPath = smoothPath(rawPath, navGraph.navGrid);
    smoothedLength = computePathLength(smoothedPath);
  }

  return {
    ...result,
    rawPath,
    smoothedPath: smooth ? smoothedPath : null,
    smoothedLength: smooth ? smoothedLength : result.pathLength,
    nodeCount: rawPath.length,
    smoothedNodeCount: smooth ? smoothedPath.length : rawPath.length,
  };
}

/**
 * Run both Dijkstra and A* on the exact same start, destination, and graph
 * for apples-to-apples performance and optimality comparison.
 */
export function compareAlgorithms({ startNode, destNode, navGraph, smooth = false }) {
  const dijkstra = planPath({ startNode, destNode, algorithm: 'dijkstra', navGraph, smooth });
  const astar = planPath({ startNode, destNode, algorithm: 'astar', navGraph, smooth });

  return { dijkstra, astar };
}
