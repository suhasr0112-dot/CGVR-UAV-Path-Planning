import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseMaterialGrid } from '../city/cityMaterials.js';
import { extractCityCollisionData } from '../city/cityCollisionData.js';
import { buildNavigationGrid } from '../navigation/navigationGrid.js';
import { createNavigationGraph } from '../navigation/navigationGraph.js';
import { planPath, compareAlgorithms } from '../planning/pathPlanner.js';
import { isSegmentCollisionFree } from '../planning/pathSmoothing.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function extractBuildingsHeadless(materials, width, height, seed = 42) {
  const rng = mulberry32(seed + 101);
  for (let i = 0; i < width * height; i++) rng();
  const visited = new Uint8Array(width * height);
  const buildings = [];
  const queue = new Int32Array(width * height);

  for (let r = 0; r < height; r++) {
    for (let c = 0; c < width; c++) {
      const startIdx = r * width + c;
      if (materials[startIdx] !== 1 || visited[startIdx]) continue;
      let head = 0, tail = 0;
      queue[tail++] = startIdx;
      visited[startIdx] = 1;
      const cells = [];
      let minR = r, maxR = r, minC = c, maxC = c;
      while (head < tail) {
        const idx = queue[head++];
        const cr = Math.floor(idx / width);
        const cc = idx % width;
        cells.push(idx);
        if (cr < minR) minR = cr;
        if (cr > maxR) maxR = cr;
        if (cc < minC) minC = cc;
        if (cc > maxC) maxC = cc;
        if (cr > 0 && materials[idx - width] === 1 && !visited[idx - width]) { visited[idx - width] = 1; queue[tail++] = idx - width; }
        if (cr < height - 1 && materials[idx + width] === 1 && !visited[idx + width]) { visited[idx + width] = 1; queue[tail++] = idx + width; }
        if (cc > 0 && materials[idx - 1] === 1 && !visited[idx - 1]) { visited[idx - 1] = 1; queue[tail++] = idx - 1; }
        if (cc < width - 1 && materials[idx + 1] === 1 && !visited[idx + 1]) { visited[idx + 1] = 1; queue[tail++] = idx + 1; }
      }
      buildings.push({
        id: buildings.length + 1,
        cells,
        spanW: maxC - minC + 1,
        spanD: maxR - minR + 1,
        centerX: (minC + maxC + 1) * 0.5 - width * 0.5,
        centerZ: (minR + maxR + 1) * 0.5 - height * 0.5,
        area: cells.length,
      });
    }
  }

  for (const b of buildings) {
    const distFromCenter = Math.hypot(b.centerX, b.centerZ) / (width * 0.5);
    const coreBoost = Math.max(0, 1.0 - distFromCenter) * 10.0;
    const sizeFactor = Math.min(1.0, b.area / 220.0);
    const h = 4.0 + sizeFactor * 11.0 + coreBoost * (0.4 + rng() * 0.6) + rng() * 4.5;
    const bw = Math.max(1.0, b.spanW * 0.92);
    const bd = Math.max(1.0, b.spanD * 0.92);
    rng(); rng();
    const roofH = 0.55;
    let maxStructureY = h + roofH;
    let hasPenthouse = false;
    let hasSolar = false;
    if (b.area >= 40 && rng() > 0.35) {
      const dh = 1.0 + rng() * 1.6;
      hasPenthouse = true;
      maxStructureY = Math.max(maxStructureY, h + roofH + dh);
      rng(); rng();
    }
    if (b.area >= 60 && rng() > 0.55) {
      hasSolar = true;
      maxStructureY = Math.max(maxStructureY, h + roofH + 0.55);
    }
    b.bw = bw; b.bd = bd; b.roofTopY = h + roofH;
    b.maxStructureY = maxStructureY; b.hasPenthouse = hasPenthouse; b.hasSolar = hasSolar;
  }
  return buildings;
}

function assertPathValid(pathNodes, navGrid, navGraph) {
  assert.ok(pathNodes.length >= 2, 'Path must have at least 2 nodes');
  for (let i = 0; i < pathNodes.length; i++) {
    assert.equal(pathNodes[i].valid, true, `Node ${i} must be valid`);
  }
  for (let i = 1; i < pathNodes.length; i++) {
    const a = pathNodes[i - 1];
    const b = pathNodes[i];
    assert.equal(navGraph.isStepValid(a, b.ix, b.iz, b.layer), true, `Step ${i - 1}->${i} must be valid`);
    assert.equal(
      isSegmentCollisionFree(a.x, a.y, a.z, b.x, b.y, b.z, navGrid.inflatedBuildingAABBs),
      true,
      `Edge ${i - 1}->${i} must be collision-free`
    );
  }
}

// --- 1. Synthetic Open & Blocked Tests ---
const openCollision = {
  width: 20, height: 20,
  worldBounds: { minX: -10, maxX: 10, minZ: -10, maxZ: 10 },
  buildings: [],
};
const openGrid = buildNavigationGrid({
  collisionData: openCollision,
  materials: null,
  constraints: { horizontalSpacing: 2, altitudeLayers: [8, 14] },
});
const openGraph = createNavigationGraph(openGrid);
const sOpen = openGrid.getNode(1, 1, 0);
const dOpen = openGrid.getNode(8, 7, 1);
const openCmp = compareAlgorithms({ startNode: sOpen, destNode: dOpen, navGraph: openGraph, smooth: true });
assert.equal(openCmp.dijkstra.success, true);
assert.equal(openCmp.astar.success, true);
assert.ok(Math.abs(openCmp.dijkstra.totalCost - openCmp.astar.totalCost) < 1e-6, 'Optimal cost match on open grid');
assertPathValid(openCmp.dijkstra.rawPath, openGrid, openGraph);
assertPathValid(openCmp.astar.rawPath, openGrid, openGraph);

// Synthetic unreachable test (wall enclosing goal)
const walledCollision = {
  width: 20, height: 20,
  worldBounds: { minX: -10, maxX: 10, minZ: -10, maxZ: 10 },
  buildings: [
    { id: 1, minX: -10, maxX: 10, minZ: -1, maxZ: 1, maxY: 30 },
  ],
};
const walledGrid = buildNavigationGrid({
  collisionData: walledCollision,
  materials: null,
  constraints: { horizontalSpacing: 2, altitudeLayers: [8, 14] },
});
const walledGraph = createNavigationGraph(walledGrid);
const sWall = walledGrid.getNode(2, 1, 0);
const dWall = walledGrid.getNode(2, 8, 0);
const unreachD = planPath({ startNode: sWall, destNode: dWall, algorithm: 'dijkstra', navGraph: walledGraph });
const unreachA = planPath({ startNode: sWall, destNode: dWall, algorithm: 'astar', navGraph: walledGraph });
assert.equal(unreachD.success, false, 'Dijkstra must fail cleanly on unreachable goal');
assert.equal(unreachA.success, false, 'A* must fail cleanly on unreachable goal');

// Invalid node rejection
const invalidRes = planPath({ startNode: null, destNode: dWall, algorithm: 'astar', navGraph: walledGraph });
assert.equal(invalidRes.success, false);

// --- 2. Real City Grid Tests & Benchmarks (2u & 4u) ---
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const csvPath = path.resolve(__dirname, '../../../simulation_data/materials.csv');
const materials = parseMaterialGrid(fs.readFileSync(csvPath, 'utf8'), 256, 256);
const buildings = extractBuildingsHeadless(materials, 256, 256, 42);
const collisionData = extractCityCollisionData(buildings, 256, 256);

const PRESETS = [
  { name: 'Park -> Downtown', start: { x: -48, z: 36, layer: 1 }, dest: { x: 48, z: -42, layer: 2 } },
  { name: 'South -> North',   start: { x: -16, z: 92, layer: 0 }, dest: { x: 24, z: -88, layer: 1 } },
  { name: 'West -> East',     start: { x: -96, z: -12, layer: 2 }, dest: { x: 92, z: 18, layer: 3 } },
];

function findNearestValid(navGrid, tx, tz, layer) {
  const direct = navGrid.validateLocation(tx, tz, layer);
  if (direct.valid) return direct.node;
  let best = null, bestD = Infinity;
  const off = layer * navGrid.nodesPerLayer;
  for (let i = 0; i < navGrid.nodesPerLayer; i++) {
    const n = navGrid.nodes[off + i];
    if (!n.valid || !n.canTakeoffLand) continue;
    const d = (n.x - tx) ** 2 + (n.z - tz) ** 2;
    if (d < bestD) { bestD = d; best = n; }
  }
  return best;
}

for (const spacing of [2, 4]) {
  const navGrid = buildNavigationGrid({ collisionData, materials, constraints: { horizontalSpacing: spacing } });
  const navGraph = createNavigationGraph(navGrid);
  console.log(`\n=== City Benchmark @ ${spacing}u (${navGrid.gridCols}x${navGrid.gridRows}x${navGrid.layerCount} = ${navGrid.totalNodes} nodes) ===`);

  for (const p of PRESETS) {
    const s = findNearestValid(navGrid, p.start.x, p.start.z, p.start.layer);
    const d = findNearestValid(navGrid, p.dest.x, p.dest.z, p.dest.layer);

    // Repeat 3 times for stable timing measurement
    const runsD = [], runsA = [];
    for (let r = 0; r < 3; r++) {
      const cmp = compareAlgorithms({ startNode: s, destNode: d, navGraph, smooth: true });
      assert.equal(cmp.dijkstra.success, true, `${p.name} Dijkstra must succeed`);
      assert.equal(cmp.astar.success, true, `${p.name} A* must succeed`);
      assert.ok(Math.abs(cmp.dijkstra.totalCost - cmp.astar.totalCost) < 1e-6, 'Dijkstra & A* optimal costs must match');
      if (r === 0) {
        assertPathValid(cmp.dijkstra.rawPath, navGrid, navGraph);
        assertPathValid(cmp.astar.rawPath, navGrid, navGraph);
        // Verify smoothed path segments are collision-free
        const sm = cmp.astar.smoothedPath;
        for (let k = 1; k < sm.length; k++) {
          assert.equal(
            isSegmentCollisionFree(sm[k - 1].x, sm[k - 1].y, sm[k - 1].z, sm[k].x, sm[k].y, sm[k].z, navGrid.inflatedBuildingAABBs),
            true,
            'Smoothed segment must remain collision-free'
          );
        }
      }
      runsD.push(cmp.dijkstra);
      runsA.push(cmp.astar);
    }

    const avgTimeD = runsD.reduce((acc, x) => acc + x.planningTimeMs, 0) / 3;
    const avgTimeA = runsA.reduce((acc, x) => acc + x.planningTimeMs, 0) / 3;
    // Verify repeatability of explored count and cost
    assert.equal(runsD[0].nodesExplored, runsD[2].nodesExplored);
    assert.equal(runsA[0].nodesExplored, runsA[2].nodesExplored);

    console.log(
      `${p.name}: Cost=${runsA[0].totalCost.toFixed(2)}, Len=${runsA[0].pathLength.toFixed(1)}u (smooth ${runsA[0].smoothedLength.toFixed(1)}u), Nodes=${runsA[0].nodeCount}->${runsA[0].smoothedNodeCount} | ` +
      `Dijkstra: ${avgTimeD.toFixed(2)}ms (${runsD[0].nodesExplored} explored) | ` +
      `A*: ${avgTimeA.toFixed(2)}ms (${runsA[0].nodesExplored} explored)`
    );
  }
}

console.log('\nALL MILESTONE 3 VALIDATION TESTS PASSED.');
