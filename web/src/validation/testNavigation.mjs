import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseMaterialGrid } from '../city/cityMaterials.js';
import { extractCityCollisionData } from '../city/cityCollisionData.js';
import { buildNavigationGrid } from '../navigation/navigationGrid.js';
import { createNavigationGraph } from '../navigation/navigationGraph.js';

// Pure-JS replica of building footprint & height extraction (no Three.js needed)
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
  // Advance rng for ground texture (1 per cell)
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

      const spanW = maxC - minC + 1;
      const spanD = maxR - minR + 1;
      buildings.push({
        id: buildings.length + 1,
        cells,
        spanW,
        spanD,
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

    rng(); // body color
    rng(); // roof color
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

    b.bw = bw;
    b.bd = bd;
    b.roofTopY = h + roofH;
    b.maxStructureY = maxStructureY;
    b.hasPenthouse = hasPenthouse;
    b.hasSolar = hasSolar;
  }

  return buildings;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const csvPath = path.resolve(__dirname, '../../../simulation_data/materials.csv');
const materials = parseMaterialGrid(fs.readFileSync(csvPath, 'utf8'), 256, 256);
const buildings = extractBuildingsHeadless(materials, 256, 256, 42);
const collisionData = extractCityCollisionData(buildings, 256, 256);

assert.equal(collisionData.buildingCount, 139, 'Expected 139 buildings');

for (const spacing of [2, 4]) {
  const navGrid = buildNavigationGrid({
    collisionData,
    materials,
    constraints: { horizontalSpacing: spacing },
  });
  const navGraph = createNavigationGraph(navGrid);

  console.log(`\n=== Spacing ${spacing}u ===`);
  console.log(`Dimensions: ${navGrid.gridCols} x ${navGrid.gridRows} x ${navGrid.layerCount}`);
  console.log(`Total nodes: ${navGrid.totalNodes}, Valid: ${navGrid.validCount}, Blocked: ${navGrid.blockedCount}, Build time: ${navGrid.buildTimeMs.toFixed(2)} ms`);
  console.table(navGrid.layerStats);

  // 1. Check nodes inside buildings are blocked
  const b0 = collisionData.buildings[0];
  const insideCheck = navGrid.validateLocation(b0.centerX, b0.centerZ, 0);
  assert.equal(insideCheck.valid, false, 'Building interior must be rejected');

  // 2. Check water cell is rejected for takeoff/landing
  let waterNodeChecked = false;
  for (let i = 0; i < navGrid.nodesPerLayer; i++) {
    const n = navGrid.nodes[i];
    if (n.groundMaterial === 4) {
      const wCheck = navGrid.validateLocation(n.x, n.z, 0);
      assert.equal(wCheck.valid, false, 'Water takeoff/landing must be rejected');
      waterNodeChecked = true;
      break;
    }
  }
  assert.equal(waterNodeChecked, true, 'Verified at least one water cell rejection');

  // 3. Check diagonal corner-cutting prevention across entire graph
  const neighbors = [];
  for (let i = 0; i < navGrid.totalNodes; i++) {
    if (!navGrid.nodes[i].valid) continue;
    const from = navGrid.nodes[i];
    navGraph.getNeighbors(i, neighbors);
    for (const nb of neighbors) {
      const to = navGrid.nodes[nb.index];
      assert.equal(to.valid, true, 'Neighbor must be valid');
      const dx = to.ix - from.ix;
      const dz = to.iz - from.iz;
      if (dx !== 0 && dz !== 0) {
        assert.equal(navGraph.isValidAt(from.ix + dx, from.iz, from.layer), true, 'Corner-cutting adj1 must be valid');
        assert.equal(navGraph.isValidAt(from.ix, from.iz + dz, from.layer), true, 'Corner-cutting adj2 must be valid');
      }
    }
  }
}

console.log('\nALL MILESTONE 2 NAVIGATION TESTS PASSED.');
