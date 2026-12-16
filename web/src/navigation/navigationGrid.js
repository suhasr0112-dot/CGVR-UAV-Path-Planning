import { createNavigationNode } from './navigationNode.js';
import { createNavigationConstraints } from './navigationConstraints.js';

/**
 * Build a 2D spatial hash over inflated building AABBs so node collision queries
 * run in O(1) expected time instead of scanning all 139 buildings per node.
 */
function buildBuildingSpatialIndex(buildings, hMargin, vMargin, worldBounds, binSize = 16) {
  const minX = worldBounds.minX;
  const minZ = worldBounds.minZ;
  const cols = Math.ceil((worldBounds.maxX - minX) / binSize);
  const rows = Math.ceil((worldBounds.maxZ - minZ) / binSize);
  const bins = Array.from({ length: cols * rows }, () => []);

  const inflated = buildings.map((b) => ({
    id: b.id,
    minX: b.minX - hMargin,
    maxX: b.maxX + hMargin,
    minZ: b.minZ - hMargin,
    maxZ: b.maxZ + hMargin,
    maxY: b.maxY + vMargin,
  }));

  for (const box of inflated) {
    const c0 = Math.max(0, Math.floor((box.minX - minX) / binSize));
    const c1 = Math.min(cols - 1, Math.floor((box.maxX - minX) / binSize));
    const r0 = Math.max(0, Math.floor((box.minZ - minZ) / binSize));
    const r1 = Math.min(rows - 1, Math.floor((box.maxZ - minZ) / binSize));

    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        bins[r * cols + c].push(box);
      }
    }
  }

  return {
    inflated,
    queryAt(wx, wy, wz) {
      const c = Math.floor((wx - minX) / binSize);
      const r = Math.floor((wz - minZ) / binSize);
      if (c < 0 || c >= cols || r < 0 || r >= rows) return -1;
      const list = bins[r * cols + c];
      for (let i = 0; i < list.length; i++) {
        const b = list[i];
        if (wx >= b.minX && wx <= b.maxX && wz >= b.minZ && wz <= b.maxZ && wy <= b.maxY) {
          return b.id;
        }
      }
      return -1;
    },
    queryColumnBlocked(wx, wz, targetY) {
      const c = Math.floor((wx - minX) / binSize);
      const r = Math.floor((wz - minZ) / binSize);
      if (c < 0 || c >= cols || r < 0 || r >= rows) return -1;
      const list = bins[r * cols + c];
      for (let i = 0; i < list.length; i++) {
        const b = list[i];
        // A vertical takeoff/landing column is blocked if any building footprint
        // overlaps (wx, wz) regardless of targetY, since the UAV starts at ground Y=0.
        if (wx >= b.minX && wx <= b.maxX && wz >= b.minZ && wz <= b.maxZ) {
          return b.id;
        }
      }
      return -1;
    },
  };
}

/**
 * Construct the layered 2.5D Navigation Grid aligned to [-128, +128] city coordinates.
 * Pure JavaScript — zero Three.js dependencies.
 */
export function buildNavigationGrid({ collisionData, materials, constraints: rawConstraints }) {
  const t0 = performance.now();
  const constraints = createNavigationConstraints(rawConstraints);
  const { width, height, worldBounds, buildings } = collisionData;
  const spacing = constraints.horizontalSpacing;
  const layers = constraints.altitudeLayers;

  const gridCols = Math.floor(width / spacing);
  const gridRows = Math.floor(height / spacing);
  const layerCount = layers.length;
  const nodesPerLayer = gridCols * gridRows;
  const totalNodes = nodesPerLayer * layerCount;

  const spatialIndex = buildBuildingSpatialIndex(
    buildings,
    constraints.horizontalSafetyMargin,
    constraints.verticalSafetyMargin,
    worldBounds
  );

  const nodes = new Array(totalNodes);
  const validMask = new Uint8Array(totalNodes);
  const takeoffMask = new Uint8Array(nodesPerLayer);
  const layerStats = layers.map((alt, l) => ({
    layer: l,
    altitude: alt,
    validCount: 0,
    blockedCount: 0,
  }));

  let validCount = 0;
  let blockedCount = 0;

  for (let iz = 0; iz < gridRows; iz++) {
    const wz = worldBounds.minZ + spacing * 0.5 + iz * spacing;
    const matRow = Math.min(height - 1, Math.max(0, Math.floor(wz + height * 0.5)));

    for (let ix = 0; ix < gridCols; ix++) {
      const wx = worldBounds.minX + spacing * 0.5 + ix * spacing;
      const matCol = Math.min(width - 1, Math.max(0, Math.floor(wx + width * 0.5)));
      const groundMaterial = materials ? materials[matRow * width + matCol] : 0;

      const colBlockedId = spatialIndex.queryColumnBlocked(wx, wz, layers[0]);
      const isWater = constraints.disallowWaterTakeoff && groundMaterial === 4;
      const canTakeoffLand = colBlockedId === -1 && !isWater;
      const colIdx = iz * gridCols + ix;
      takeoffMask[colIdx] = canTakeoffLand ? 1 : 0;

      for (let l = 0; l < layerCount; l++) {
        const wy = layers[l];
        const idx = l * nodesPerLayer + colIdx;
        const blockedByBuildingId = spatialIndex.queryAt(wx, wy, wz);
        const valid = blockedByBuildingId === -1;

        validMask[idx] = valid ? 1 : 0;
        if (valid) {
          validCount++;
          layerStats[l].validCount++;
        } else {
          blockedCount++;
          layerStats[l].blockedCount++;
        }

        nodes[idx] = createNavigationNode({
          index: idx,
          ix,
          iz,
          layer: l,
          x: wx,
          y: wy,
          z: wz,
          valid,
          blockedByBuildingId,
          groundMaterial,
          canTakeoffLand,
        });
      }
    }
  }

  const buildTimeMs = performance.now() - t0;

  function getNodeIndex(ix, iz, layer) {
    if (ix < 0 || ix >= gridCols || iz < 0 || iz >= gridRows || layer < 0 || layer >= layerCount) {
      return -1;
    }
    return layer * nodesPerLayer + iz * gridCols + ix;
  }

  function getNode(ix, iz, layer) {
    const idx = getNodeIndex(ix, iz, layer);
    return idx === -1 ? null : nodes[idx];
  }

  function worldToNavCoords(wx, wz, layer = 0) {
    const ix = Math.floor((wx - worldBounds.minX) / spacing);
    const iz = Math.floor((wz - worldBounds.minZ) / spacing);
    if (ix < 0 || ix >= gridCols || iz < 0 || iz >= gridRows) return null;
    if (layer < 0 || layer >= layerCount) return null;
    return { ix, iz, layer };
  }

  function getNodeAtWorld(wx, wz, layer = 0) {
    const coords = worldToNavCoords(wx, wz, layer);
    if (!coords) return null;
    return getNode(coords.ix, coords.iz, coords.layer);
  }

  /**
   * Validate whether a world position at a given altitude layer is a valid
   * start/destination (must be valid flight node AND valid takeoff/landing column).
   */
  function validateLocation(wx, wz, layer = 0) {
    const node = getNodeAtWorld(wx, wz, layer);
    if (!node) {
      return { valid: false, reason: 'Outside city flight boundaries (-128 to +128)', node: null };
    }
    if (!node.valid) {
      return {
        valid: false,
        reason: `Blocked by Building #${node.blockedByBuildingId} (safety margin)`,
        node,
      };
    }
    if (!node.canTakeoffLand) {
      const reason = node.groundMaterial === 4
        ? 'Cannot take off or land over water'
        : 'Takeoff/landing column obstructed by building footprint';
      return { valid: false, reason, node };
    }
    return { valid: true, reason: 'Valid flight & takeoff/landing position', node };
  }

  return {
    constraints,
    gridCols,
    gridRows,
    layerCount,
    nodesPerLayer,
    totalNodes,
    validCount,
    blockedCount,
    layerStats,
    buildTimeMs,
    inflatedBuildingAABBs: spatialIndex.inflated,
    nodes,
    validMask,
    takeoffMask,
    getNodeIndex,
    getNode,
    worldToNavCoords,
    getNodeAtWorld,
    validateLocation,
  };
}
