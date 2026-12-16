import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseMaterialGrid } from '../city/cityMaterials.js';
import { extractCityCollisionData } from '../city/cityCollisionData.js';
import { buildNavigationGrid } from '../navigation/navigationGrid.js';
import { createNavigationGraph } from '../navigation/navigationGraph.js';
import { planPath } from '../planning/pathPlanner.js';
import { createFlightController, FLIGHT_STATES } from '../uav/flightController.js';
import { createUAVModel } from '../uav/uavModel.js';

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

function isPointInsideAnyBuilding(pos, buildings) {
  for (const b of buildings) {
    if (
      pos.x >= b.minX && pos.x <= b.maxX &&
      pos.z >= b.minZ && pos.z <= b.maxZ &&
      pos.y <= b.maxY
    ) {
      return b.id;
    }
  }
  return -1;
}

// 1. UAV model creation
const uavModel = createUAVModel();
assert.ok(uavModel.mesh && uavModel.mesh.children.length > 10, 'Quadcopter model must have arms, motors, props, skids, fuselage');
assert.equal(uavModel.boundingRadius, 1.25);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const csvPath = path.resolve(__dirname, '../../../simulation_data/materials.csv');
const materials = parseMaterialGrid(fs.readFileSync(csvPath, 'utf8'), 256, 256);
const buildings = extractBuildingsHeadless(materials, 256, 256, 42);
const collisionData = extractCityCollisionData(buildings, 256, 256);

for (const spacing of [2, 4]) {
  const navGrid = buildNavigationGrid({ collisionData, materials, constraints: { horizontalSpacing: spacing } });
  const navGraph = createNavigationGraph(navGrid);

  const startNode = findNearestValid(navGrid, -48, 36, 1);
  const destNode = findNearestValid(navGrid, 48, -42, 2);
  const plan = planPath({ startNode, destNode, algorithm: 'astar', navGraph, smooth: true });
  assert.equal(plan.success, true, `A* path must succeed at ${spacing}u`);

  // 2. Route safety checks reject invalid routes
  const fcInvalid = createFlightController();
  assert.equal(fcInvalid.validateRouteSafety([], navGrid).valid, false, 'Empty route must be rejected');

  const fcOversized = createFlightController({ uavRadius: 5.0 });
  assert.equal(fcOversized.validateRouteSafety(plan.smoothedPath, navGrid).valid, false, 'Oversized UAV must be rejected');

  const b0 = collisionData.buildings[0];
  const fakeBlockedRoute = [
    startNode,
    { x: b0.centerX, y: 4, z: b0.centerZ, layer: 0, canTakeoffLand: true },
    destNode,
  ];
  assert.equal(fcInvalid.validateRouteSafety(fakeBlockedRoute, navGrid).valid, false, 'Route through building must be rejected');

  // 3. Frame-rate-independent movement test (60Hz vs 30Hz)
  const fc60 = createFlightController({ speed: 16 });
  const fc30 = createFlightController({ speed: 16 });
  assert.equal(fc60.loadMission(plan.smoothedPath, navGrid).valid, true);
  assert.equal(fc30.loadMission(plan.smoothedPath, navGrid).valid, true);
  fc60.start();
  fc30.start();
  for (let i = 0; i < 120; i++) fc60.update(1 / 60);
  for (let i = 0; i < 60; i++) fc30.update(1 / 30);
  const t60 = fc60.getTelemetry();
  const t30 = fc30.getTelemetry();
  assert.ok(Math.hypot(t60.position.x - t30.position.x, t60.position.y - t30.position.y, t60.position.z - t30.position.z) < 0.25, '60Hz and 30Hz trajectories must match');

  // 4. Full flight lifecycle: IDLE -> TAKING_OFF -> FLYING -> PAUSED -> FLYING -> ARRIVING -> LANDING -> COMPLETED -> RESET
  const fc = createFlightController({ speed: 20 });
  assert.equal(fc.loadMission(plan.rawPath, navGrid).valid, true);

  let tel = fc.getTelemetry();
  assert.equal(tel.state, FLIGHT_STATES.IDLE);
  assert.ok(Math.abs(tel.position.x - startNode.x) < 1e-6 && Math.abs(tel.position.z - startNode.z) < 1e-6);

  assert.equal(fc.start().ok, true);
  assert.equal(fc.start().ok, false, 'Conflicting second start while active must be rejected');

  const seenStates = new Set();
  let pausedTested = false;
  let steps = 0;

  while (steps < 4000) {
    tel = fc.update(1 / 60);
    seenStates.add(tel.state);
    assert.equal(isPointInsideAnyBuilding(tel.position, collisionData.buildings), -1, 'UAV must never collide with any building');

    if (!pausedTested && tel.state === FLIGHT_STATES.FLYING && tel.progressPct > 30) {
      assert.equal(fc.pause(), true);
      const pausedPos = { ...fc.getTelemetry().position };
      const afterPause = fc.update(0.5);
      assert.equal(afterPause.state, FLIGHT_STATES.PAUSED);
      assert.deepEqual(afterPause.position, pausedPos, 'Position must freeze while paused');
      assert.equal(fc.resume(), true);
      pausedTested = true;
    }

    if (tel.state === FLIGHT_STATES.COMPLETED) break;
    steps++;
  }

  assert.equal(tel.state, FLIGHT_STATES.COMPLETED, `Flight must reach COMPLETED at ${spacing}u`);
  assert.ok(seenStates.has(FLIGHT_STATES.TAKING_OFF));
  assert.ok(seenStates.has(FLIGHT_STATES.FLYING));
  assert.ok(seenStates.has(FLIGHT_STATES.ARRIVING));
  assert.ok(seenStates.has(FLIGHT_STATES.LANDING));
  assert.ok(Math.hypot(tel.position.x - destNode.x, tel.position.z - destNode.z) < 0.5, 'Final position must match destination');

  fc.reset();
  const afterReset = fc.getTelemetry();
  assert.equal(afterReset.state, FLIGHT_STATES.IDLE);
  assert.equal(afterReset.distanceTravelled, 0);
  assert.ok(Math.abs(afterReset.position.x - startNode.x) < 1e-6 && Math.abs(afterReset.position.z - startNode.z) < 1e-6);

  console.log(`Flight test @ ${spacing}u PASSED: ${steps} frames, dist=${tel.distanceTravelled.toFixed(1)}u, 0 collisions.`);
}

console.log('\nALL MILESTONE 4 FLIGHT TESTS PASSED.');
