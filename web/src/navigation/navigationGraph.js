/**
 * 2.5D Navigation Graph defining valid neighbor transitions and consistent movement costs
 * for both Dijkstra and A* (Milestone 3). Pure JavaScript — zero Three.js dependencies.
 */
const CARDINAL_DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

const DIAGONAL_DIRS = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

export function createNavigationGraph(navGrid) {
  const {
    gridCols,
    gridRows,
    layerCount,
    nodesPerLayer,
    validMask,
    nodes,
    constraints,
  } = navGrid;

  const spacing = constraints.horizontalSpacing;
  const diagCost = spacing * Math.SQRT2;
  const vMult = constraints.verticalCostMultiplier;
  const layers = constraints.altitudeLayers;

  function isValidAt(ix, iz, layer) {
    if (ix < 0 || ix >= gridCols || iz < 0 || iz >= gridRows || layer < 0 || layer >= layerCount) {
      return false;
    }
    return validMask[layer * nodesPerLayer + iz * gridCols + ix] === 1;
  }

  /**
   * Check whether a direct edge between two adjacent grid coordinates is valid,
   * enforcing no diagonal corner-cutting through blocked nodes.
   */
  function isStepValid(fromNode, toIx, toIz, toLayer) {
    if (!fromNode.valid || !isValidAt(toIx, toIz, toLayer)) return false;

    const dx = toIx - fromNode.ix;
    const dz = toIz - fromNode.iz;
    const dl = toLayer - fromNode.layer;

    // Only allow horizontal/diagonal within same layer OR vertical between adjacent layers
    if (dl !== 0 && (dx !== 0 || dz !== 0)) return false;
    if (Math.abs(dx) > 1 || Math.abs(dz) > 1 || Math.abs(dl) > 1) return false;

    if (dx !== 0 && dz !== 0) {
      if (!constraints.allowDiagonal) return false;
      if (constraints.preventCornerCutting) {
        // Both orthogonal neighbors must be valid to prevent cutting building corners
        if (!isValidAt(fromNode.ix + dx, fromNode.iz, fromNode.layer)) return false;
        if (!isValidAt(fromNode.ix, fromNode.iz + dz, fromNode.layer)) return false;
      }
    }

    return true;
  }

  /**
   * Return array of { index, cost } neighbors for a given node index.
   * Writes into an optional output array to minimize GC pressure during pathfinding.
   */
  function getNeighbors(nodeIndex, out = []) {
    out.length = 0;
    const node = nodes[nodeIndex];
    if (!node || !node.valid) return out;

    const { ix, iz, layer } = node;
    const layerOffset = layer * nodesPerLayer;

    // 1. Cardinal horizontal neighbors
    for (let i = 0; i < 4; i++) {
      const nx = ix + CARDINAL_DIRS[i][0];
      const nz = iz + CARDINAL_DIRS[i][1];
      if (nx < 0 || nx >= gridCols || nz < 0 || nz >= gridRows) continue;
      const nIdx = layerOffset + nz * gridCols + nx;
      if (validMask[nIdx] === 1) {
        out.push({ index: nIdx, cost: spacing });
      }
    }

    // 2. Diagonal horizontal neighbors (with strict corner-cutting prevention)
    if (constraints.allowDiagonal) {
      for (let i = 0; i < 4; i++) {
        const dx = DIAGONAL_DIRS[i][0];
        const dz = DIAGONAL_DIRS[i][1];
        const nx = ix + dx;
        const nz = iz + dz;
        if (nx < 0 || nx >= gridCols || nz < 0 || nz >= gridRows) continue;
        const nIdx = layerOffset + nz * gridCols + nx;
        if (validMask[nIdx] !== 1) continue;

        if (constraints.preventCornerCutting) {
          const adj1 = layerOffset + iz * gridCols + nx;
          const adj2 = layerOffset + nz * gridCols + ix;
          if (validMask[adj1] !== 1 || validMask[adj2] !== 1) continue;
        }
        out.push({ index: nIdx, cost: diagCost });
      }
    }

    // 3. Vertical transitions between adjacent altitude layers
    if (layer > 0) {
      const downIdx = (layer - 1) * nodesPerLayer + iz * gridCols + ix;
      if (validMask[downIdx] === 1) {
        out.push({ index: downIdx, cost: Math.abs(layers[layer] - layers[layer - 1]) * vMult });
      }
    }
    if (layer < layerCount - 1) {
      const upIdx = (layer + 1) * nodesPerLayer + iz * gridCols + ix;
      if (validMask[upIdx] === 1) {
        out.push({ index: upIdx, cost: Math.abs(layers[layer + 1] - layers[layer]) * vMult });
      }
    }

    return out;
  }

  return {
    navGrid,
    isValidAt,
    isStepValid,
    getNeighbors,
  };
}
