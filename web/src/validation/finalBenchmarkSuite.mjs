import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { parseMaterialGrid } from '../city/cityMaterials.js';
import { extractCityCollisionData } from '../city/cityCollisionData.js';
import { buildNavigationGrid } from '../navigation/navigationGrid.js';
import { createNavigationGraph } from '../navigation/navigationGraph.js';
import { planPath, compareAlgorithms } from '../planning/pathPlanner.js';
import { createFlightController, FLIGHT_STATES } from '../uav/flightController.js';
import { createSafetyController, AVOIDANCE_STATES } from '../avoidance/safetyController.js';
import { createObstacleSpawner } from '../obstacles/obstacleSpawner.js';
import { CONTROLLED_SCENARIOS } from '../obstacles/controlledObstacle.js';
import { createSensorSystem } from '../sensors/sensorSystem.js';
import { createSimulationMetrics } from './simulationMetrics.js';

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

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const csvPath = path.resolve(__dirname, '../../../simulation_data/materials.csv');
const materials = parseMaterialGrid(fs.readFileSync(csvPath, 'utf8'), 256, 256);
const buildings = extractBuildingsHeadless(materials, 256, 256, 42);
const collisionData = extractCityCollisionData(buildings, 256, 256);

const grid2 = buildNavigationGrid({ collisionData, materials, constraints: { horizontalSpacing: 2 } });
const graph2 = createNavigationGraph(grid2);
const grid4 = buildNavigationGrid({ collisionData, materials, constraints: { horizontalSpacing: 4 } });
const graph4 = createNavigationGraph(grid4);

const scenarioResults = [];

function recordRow(id, algo, spacing, plan, safetyStatus, finalState, reqRadius) {
  scenarioResults.push({
    Scenario: id,
    Algo: algo,
    Grid: `${spacing}u`,
    PlanMs: plan ? Number(plan.planningTimeMs.toFixed(2)) : 0,
    Explored: plan ? plan.nodesExplored : 0,
    Cost: plan ? Number(plan.totalCost.toFixed(2)) : 0,
    SmoothLen: plan ? Number((plan.smoothedLength || plan.pathLength).toFixed(1)) : 0,
    Replans: safetyStatus ? safetyStatus.replanningCount : 0,
    MinSep: safetyStatus && safetyStatus.minObservedSeparation !== null ? Number(safetyStatus.minObservedSeparation.toFixed(2)) : '--',
    ReqRad: reqRadius !== null ? reqRadius : '--',
    Violations: safetyStatus ? safetyStatus.safetyViolations : 0,
    FinalState: finalState,
  });
}

// A. Static obstacle-free route
{
  const openCol = { width: 80, height: 80, worldBounds: { minX: -40, maxX: 40, minZ: -40, maxZ: 40 }, buildings: [] };
  const og = buildNavigationGrid({ collisionData: openCol, materials: null, constraints: { horizontalSpacing: 4, altitudeLayers: [14] } });
  const ograph = createNavigationGraph(og);
  const p = planPath({ startNode: og.getNode(2, 2, 0), destNode: og.getNode(17, 17, 0), algorithm: 'astar', navGraph: ograph, smooth: true });
  const fc = createFlightController({ speed: 18 });
  fc.loadMission(p.smoothedPath, og);
  fc.start();
  const sf = createSafetyController();
  for (let i = 0; i < 400 && fc.getTelemetry().state !== FLIGHT_STATES.COMPLETED; i++) {
    sf.update({ dtSec: 0.05, flightController: fc, navGraph: ograph, destNode: og.getNode(17, 17, 0), obstacles: [] });
    fc.update(0.05);
  }
  assert.equal(fc.getTelemetry().state, FLIGHT_STATES.COMPLETED);
  recordRow('A. Open Static', 'A*', 4, p, sf.getStatus(), fc.getTelemetry().state, '--');
}

// B & C. Route around buildings + different start/destination positions
for (const [label, sx, sz, sl, dx, dz, dl] of [
  ['B. City Buildings (Park->DT)', -48, 36, 1, 48, -42, 2],
  ['C. City Alt Pair (S->N)', -16, 92, 0, 24, -88, 1],
]) {
  const s = findNearestValid(grid2, sx, sz, sl);
  const d = findNearestValid(grid2, dx, dz, dl);
  const p = planPath({ startNode: s, destNode: d, algorithm: 'astar', navGraph: graph2, smooth: true });
  const fc = createFlightController({ speed: 20 });
  fc.loadMission(p.smoothedPath, grid2);
  fc.start();
  const sf = createSafetyController();
  for (let i = 0; i < 600 && fc.getTelemetry().state !== FLIGHT_STATES.COMPLETED; i++) {
    sf.update({ dtSec: 0.05, flightController: fc, navGraph: graph2, destNode: d, obstacles: [] });
    fc.update(0.05);
  }
  assert.equal(fc.getTelemetry().state, FLIGHT_STATES.COMPLETED);
  recordRow(label, 'A*', 2, p, sf.getStatus(), fc.getTelemetry().state, '--');
}

// D. Dijkstra vs A* on identical graph (2u & 4u)
const algoComparisons = [];
for (const [sp, g, gr] of [[2, grid2, graph2], [4, grid4, graph4]]) {
  const s = findNearestValid(g, -48, 36, 1);
  const d = findNearestValid(g, 48, -42, 2);
  const cmp = compareAlgorithms({ startNode: s, destNode: d, navGraph: gr, smooth: true });
  assert.ok(Math.abs(cmp.dijkstra.totalCost - cmp.astar.totalCost) < 1e-6);
  algoComparisons.push({
    Grid: `${sp}u`,
    DijkstraMs: Number(cmp.dijkstra.planningTimeMs.toFixed(2)),
    DijkstraExplored: cmp.dijkstra.nodesExplored,
    AStarMs: Number(cmp.astar.planningTimeMs.toFixed(2)),
    AStarExplored: cmp.astar.nodesExplored,
    OptimalCost: Number(cmp.astar.totalCost.toFixed(2)),
    RawLen: Number(cmp.astar.pathLength.toFixed(1)),
    SmoothLen: Number(cmp.astar.smoothedLength.toFixed(1)),
  });
  if (sp === 4) {
    recordRow('D. Dijkstra vs A* (D)', 'Dijkstra', 4, cmp.dijkstra, null, 'PLANNED', '--');
    recordRow('D. Dijkstra vs A* (A*)', 'A*', 4, cmp.astar, null, 'PLANNED', '--');
  }
}

// E, F, G, H. Dynamic controlled scenarios on 4u open/city corridor
const dynCol = { width: 80, height: 80, worldBounds: { minX: -40, maxX: 40, minZ: -40, maxZ: 40 }, buildings: [] };
const dynGrid = buildNavigationGrid({ collisionData: dynCol, materials: null, constraints: { horizontalSpacing: 4, altitudeLayers: [8, 14, 20] } });
const dynGraph = createNavigationGraph(dynGrid);
const ds = dynGrid.getNode(10, 2, 1), dd = dynGrid.getNode(10, 17, 1);
const dynPlan = planPath({ startNode: ds, destNode: dd, algorithm: 'astar', navGraph: dynGraph, smooth: true });

for (const [label, reqRad, setupFn] of [
  ['E. Bird Crossing', 3.9, (sp, rp) => sp.spawnControlledObstacle({ type: 'bird', scenario: CONTROLLED_SCENARIOS.CROSS_ROUTE, speed: 9, refPose: rp })],
  ['F. Bird Descending', 3.9, (sp, rp) => sp.spawnControlledObstacle({ type: 'bird', scenario: CONTROLLED_SCENARIOS.DESCEND_ABOVE, speed: 12, refPose: rp })],
  ['G. UAV Head-On', 4.25, (sp, rp) => sp.spawnControlledObstacle({ type: 'other_uav', scenario: CONTROLLED_SCENARIOS.HEAD_ON, speed: 12, refPose: rp })],
  ['H. Multi Converge', 3.9, (sp, rp) => {
    sp.spawnControlledObstacle({ type: 'bird', scenario: CONTROLLED_SCENARIOS.CROSS_ROUTE, speed: 9, refPose: rp });
    sp.spawnControlledObstacle({ type: 'other_uav', scenario: CONTROLLED_SCENARIOS.DESCEND_ABOVE, speed: 12, refPose: rp });
  }],
]) {
  const sc = new THREE.Scene();
  const sp = createObstacleSpawner(sc, { seed: 1 });
  const fc = createFlightController({ speed: 16 });
  fc.loadMission(dynPlan.rawPath, dynGrid);
  fc.start();
  for (let i = 0; i < 120; i++) fc.update(1 / 60);
  const sf = createSafetyController({ replanCooldownSec: 1.5 });
  const t0 = fc.getTelemetry();
  setupFn(sp, { pos: { ...t0.position }, fwd: { x: Math.sin(t0.yaw), z: Math.cos(t0.yaw) } });
  for (let step = 0; step < 500 && fc.getTelemetry().state !== FLIGHT_STATES.COMPLETED; step++) {
    sp.update(0.05, step * 0.05);
    sf.update({ dtSec: 0.05, flightController: fc, navGraph: dynGraph, destNode: dd, obstacles: sp.getObstacles() });
    fc.update(0.05);
  }
  const st = sf.getStatus();
  assert.equal(fc.getTelemetry().state, FLIGHT_STATES.COMPLETED);
  assert.equal(st.hasSafetyViolation, false);
  assert.ok(st.minObservedSeparation >= reqRad, `${label}: minSep=${st.minObservedSeparation} < ${reqRad}`);
  recordRow(label, 'A*', 4, dynPlan, st, fc.getTelemetry().state, reqRad);
}

// I & J. Safe Holding + Recovery, and No-Safe-Path Emergency
{
  const tinyCol = { width: 16, height: 16, worldBounds: { minX: -8, maxX: 8, minZ: -8, maxZ: 8 }, buildings: [] };
  const tg = buildNavigationGrid({ collisionData: tinyCol, materials: null, constraints: { horizontalSpacing: 4, altitudeLayers: [14] } });
  const tgr = createNavigationGraph(tg);
  const ts = tg.getNode(0, 1, 0), td = tg.getNode(3, 1, 0);
  const tp = planPath({ startNode: ts, destNode: td, algorithm: 'astar', navGraph: tgr });

  const fcJ = createFlightController({ speed: 12 });
  fcJ.loadMission(tp.rawPath, tg); fcJ.start();
  for (let i = 0; i < 120; i++) fcJ.update(1 / 60);
  const sfJ = createSafetyController({ clearHysteresisSec: 0.2 });
  const wallObs = { id: 'wall', type: 'other_uav', active: true, boundingRadius: 13.5, position: { x: 20, y: 14, z: -2 }, velocity: { vx: -2.5, vy: 0, vz: 0 } };
  const stJ = sfJ.update({ dtSec: 0.1, flightController: fcJ, navGraph: tgr, destNode: td, obstacles: [wallObs] });
  assert.equal(stJ.avoidanceState, AVOIDANCE_STATES.EMERGENCY_NO_SAFE_PATH);
  recordRow('J. No-Safe-Path Emergency', 'A*', 4, tp, stJ, stJ.avoidanceState, 16.25);

  // I. Recovery after obstacle moves away
  wallObs.position.x = 100;
  for (let i = 0; i < 200 && fcJ.getTelemetry().state !== FLIGHT_STATES.COMPLETED; i++) {
    sfJ.update({ dtSec: 0.1, flightController: fcJ, navGraph: tgr, destNode: td, obstacles: [wallObs] });
    fcJ.update(0.1);
  }
  assert.equal(fcJ.getTelemetry().state, FLIGHT_STATES.COMPLETED);
  recordRow('I. Hold & Safe Recovery', 'A*', 4, tp, sfJ.getStatus(), fcJ.getTelemetry().state, 16.25);
}

// K. Actual Safety-Radius Violation -> FAILED
{
  const tinyCol = { width: 16, height: 16, worldBounds: { minX: -8, maxX: 8, minZ: -8, maxZ: 8 }, buildings: [] };
  const tg = buildNavigationGrid({ collisionData: tinyCol, materials: null, constraints: { horizontalSpacing: 4, altitudeLayers: [14] } });
  const tgr = createNavigationGraph(tg);
  const ts = tg.getNode(0, 1, 0), td = tg.getNode(3, 1, 0);
  const tp = planPath({ startNode: ts, destNode: td, algorithm: 'astar', navGraph: tgr });
  const fcK = createFlightController({ speed: 12 });
  fcK.loadMission(tp.rawPath, tg); fcK.start();
  for (let i = 0; i < 120; i++) fcK.update(1 / 60);
  const sfK = createSafetyController();
  const giant = { id: 'giant', type: 'other_uav', active: true, boundingRadius: 16, position: { x: 0, y: 14, z: 0 }, velocity: { vx: 0, vy: 0, vz: 0 } };
  const stK = sfK.update({ dtSec: 0.05, flightController: fcK, navGraph: tgr, destNode: td, obstacles: [giant] });
  assert.equal(fcK.getTelemetry().state, FLIGHT_STATES.FAILED);
  assert.equal(stK.avoidanceState, AVOIDANCE_STATES.SAFETY_VIOLATION);
  recordRow('K. Safety Violation', 'A*', 4, tp, stK, fcK.getTelemetry().state, 18.75);
}

// L. Reset & Repeated Mission Execution
{
  const metrics = createSimulationMetrics();
  const fcL = createFlightController({ speed: 20 });
  fcL.loadMission(dynPlan.smoothedPath, dynGrid);
  for (let run = 1; run <= 2; run++) {
    fcL.reset();
    metrics.resetMissionMetrics();
    fcL.start();
    const sfL = createSafetyController();
    for (let i = 0; i < 400 && fcL.getTelemetry().state !== FLIGHT_STATES.COMPLETED; i++) {
      sfL.update({ dtSec: 0.05, flightController: fcL, navGraph: dynGraph, destNode: dd, obstacles: [] });
      const t = fcL.update(0.05);
      metrics.update({ dtSec: 0.05, telemetry: t, safetyStatus: sfL.getStatus() });
    }
    assert.equal(fcL.getTelemetry().state, FLIGHT_STATES.COMPLETED);
  }
  recordRow('L. Reset & Repeat (2x)', 'A*', 4, dynPlan, null, 'COMPLETED (2x)', '--');
}

// Sensor Raycasting Performance across Obstacle Populations (0, 5, 15, 30)
const raycastBench = [];
for (const pop of [0, 5, 15, 30]) {
  const sc = new THREE.Scene();
  const sp = createObstacleSpawner(sc, { seed: 42 });
  const sen = createSensorSystem(sc);
  const birds = Math.ceil(pop * 0.65);
  const uavs = pop - birds;
  if (birds > 0) sp.spawnBirds(birds);
  if (uavs > 0) sp.spawnOtherUAVs(uavs);
  sc.updateMatrixWorld(true);

  const iters = 200;
  const targets = sp.getRayTargets();
  const obsList = sp.getObstacles();
  const t0 = performance.now();
  for (let i = 0; i < iters; i++) {
    sen.update({
      telemetry: { position: { x: 0, y: 14, z: 0 }, yaw: 0 },
      isSpawned: true,
      rayTargets: targets,
      obstacles: obsList,
      nowMs: i * 16,
    });
  }
  const elapsed = performance.now() - t0;
  raycastBench.push({
    Obstacles: pop,
    Birds: birds,
    OtherUAVs: uavs,
    AvgFrameMs: Number((elapsed / iters).toFixed(4)),
  });
}

console.log('\n=== END-TO-END VALIDATION SCENARIOS (A-L) ===');
console.table(scenarioResults);
console.log('\n=== DIJKSTRA VS A* ON IDENTICAL GRAPH ===');
console.table(algoComparisons);
console.log('\n=== SENSOR RAYCASTING PERFORMANCE (200-FRAME AVG) ===');
console.table(raycastBench);
console.log('\nALL MILESTONE 8 FINAL VALIDATION SCENARIOS PASSED.');
