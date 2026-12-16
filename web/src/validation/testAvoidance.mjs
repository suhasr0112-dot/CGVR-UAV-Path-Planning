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
import { computeObstacleCPA, predictDynamicCollisions, RISK_LEVELS } from '../avoidance/dynamicAvoidance.js';
import { replanAvoidancePath } from '../avoidance/pathReplanner.js';
import { createSafetyController, AVOIDANCE_STATES } from '../avoidance/safetyController.js';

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

// --- 1-7: CPA & 3D Risk Prediction Tests ---
const uavPos = { x: 0, y: 14, z: 0 };
const uavVel = { vx: 0, vy: 0, vz: 16 };

// 1. Obstacle moving away -> no unnecessary avoidance
const movingAway = { id: 'obs-away', type: 'bird', active: true, boundingRadius: 1.15, position: { x: 0, y: 14, z: 12 }, velocity: { vx: 0, vy: 0, vz: 25 } };
const cpaAway = computeObstacleCPA(uavPos, uavVel, movingAway);
assert.ok(cpaAway.risk === RISK_LEVELS.CLEAR || cpaAway.risk === RISK_LEVELS.LOW, 'Moving away must not trigger avoidance');

// 2. Obstacle crossing UAV's path -> collision risk detected
const crossingObs = { id: 'obs-cross', type: 'bird', active: true, boundingRadius: 1.15, position: { x: -16, y: 14, z: 32 }, velocity: { vx: 8, vy: 0, vz: 0 } };
const cpaCross = computeObstacleCPA(uavPos, uavVel, crossingObs);
assert.equal(cpaCross.risk, RISK_LEVELS.HIGH, 'Crossing obstacle at t=2s must be HIGH risk');

// 3. Obstacle approaching head-on -> HIGH risk
const headOn = { id: 'obs-headon', type: 'other_uav', active: true, boundingRadius: 1.5, position: { x: 0, y: 14, z: 40 }, velocity: { vx: 0, vy: 0, vz: -12 } };
const cpaHeadOn = computeObstacleCPA(uavPos, uavVel, headOn);
assert.equal(cpaHeadOn.risk, RISK_LEVELS.HIGH);

// 4. Obstacle moving parallel at safe separation (12u lateral) -> no avoidance
const parallelSafe = { id: 'obs-par', type: 'other_uav', active: true, boundingRadius: 1.5, position: { x: 12, y: 14, z: 5 }, velocity: { vx: 0, vy: 0, vz: 16 } };
const cpaPar = computeObstacleCPA(uavPos, uavVel, parallelSafe);
assert.ok(cpaPar.risk === RISK_LEVELS.CLEAR || cpaPar.risk === RISK_LEVELS.LOW, 'Parallel safe separation must not trigger avoidance');

// 5. Obstacle outside predicted flight corridor -> continue flight
const outsideCorridor = { id: 'obs-out', type: 'bird', active: true, boundingRadius: 1.15, position: { x: 25, y: 14, z: 10 }, velocity: { vx: 5, vy: 0, vz: 0 } };
const predOut = predictDynamicCollisions({
  uavPos, uavVel,
  waypoints: [{ x: 0, y: 14, z: 0 }, { x: 0, y: 14, z: 50 }],
  currentWaypointIndex: 1, cruiseSpeed: 16, obstacles: [outsideCorridor],
});
assert.equal(predOut.highestRisk, RISK_LEVELS.CLEAR);

// 6. Bird crossing at different altitude (+7u higher) -> safe 3D separation
const birdHigher = { id: 'obs-high', type: 'bird', active: true, boundingRadius: 1.15, position: { x: -16, y: 21, z: 32 }, velocity: { vx: 8, vy: 0, vz: 0 } };
const cpaHigher = computeObstacleCPA(uavPos, uavVel, birdHigher);
assert.ok(cpaHigher.minSeparation >= 6.9, '3D separation must account for +7u altitude difference');
assert.ok(cpaHigher.risk === RISK_LEVELS.CLEAR || cpaHigher.risk === RISK_LEVELS.LOW);

// 7. Other UAV approaching from above -> HIGH risk
const uavDescending = { id: 'obs-above', type: 'other_uav', active: true, boundingRadius: 1.5, position: { x: 0, y: 22, z: 32 }, velocity: { vx: 0, vy: -4, vz: 0 } };
const cpaAbove = computeObstacleCPA(uavPos, uavVel, uavDescending);
assert.equal(cpaAbove.risk, RISK_LEVELS.HIGH, 'Descending UAV intersecting at t=2s must be HIGH risk');

// --- 8-18: Synthetic & Real-City Replanning, Holding, Resume, Pause, Lifecycle ---
const openCol = { width: 64, height: 64, worldBounds: { minX: -32, maxX: 32, minZ: -32, maxZ: 32 }, buildings: [] };
const openGrid = buildNavigationGrid({ collisionData: openCol, materials: null, constraints: { horizontalSpacing: 4, altitudeLayers: [8, 14, 20] } });
const openGraph = createNavigationGraph(openGrid);
const sNode = openGrid.getNode(2, 2, 1); // y=14
const dNode = openGrid.getNode(13, 13, 1); // y=14

// 8 & 9. Alternative altitude or horizontal detour available -> replan succeeds
const blockingObs = {
  id: 'dyn-block', type: 'other_uav', active: true, boundingRadius: 1.5,
  position: { x: 0, y: 14, z: 0 }, velocity: { vx: 0, vy: 0, vz: 0 },
};
const replanRes = replanAvoidancePath({
  currentPos: { x: sNode.x, y: sNode.y, z: sNode.z },
  destNode: dNode,
  navGraph: openGraph,
  obstacles: [blockingObs],
  cruiseSpeed: 16,
});
assert.equal(replanRes.success, true, 'Replanner must find detour around dynamic obstacle');
assert.equal(replanRes.path[replanRes.path.length - 1].index, dNode.index, 'Destination must remain unchanged');

// 10. Multiple moving obstacles -> avoid all predicted conflicts
const multiObs = [
  { id: 'm1', type: 'bird', active: true, boundingRadius: 1.15, position: { x: -4, y: 14, z: -4 }, velocity: { vx: 0, vy: 0, vz: 0 } },
  { id: 'm2', type: 'other_uav', active: true, boundingRadius: 1.5, position: { x: 4, y: 14, z: 4 }, velocity: { vx: 0, vy: 0, vz: 0 } },
];
const replanMulti = replanAvoidancePath({
  currentPos: { x: sNode.x, y: sNode.y, z: sNode.z },
  destNode: dNode,
  navGraph: openGraph,
  obstacles: multiObs,
  cruiseSpeed: 16,
});
assert.equal(replanMulti.success, true, 'Replanner must route around multiple obstacles');

// 11 & 12. No safe alternative route -> UAV holds; obstacle moves away -> safely resumes
const tinyCol = { width: 16, height: 16, worldBounds: { minX: -8, maxX: 8, minZ: -8, maxZ: 8 }, buildings: [] };
const tinyGrid = buildNavigationGrid({ collisionData: tinyCol, materials: null, constraints: { horizontalSpacing: 4, altitudeLayers: [14] } });
const tinyGraph = createNavigationGraph(tinyGrid);
const ts = tinyGrid.getNode(0, 1, 0);
const td = tinyGrid.getNode(3, 1, 0);
const tinyPlan = planPath({ startNode: ts, destNode: td, algorithm: 'astar', navGraph: tinyGraph });
const fcHold = createFlightController({ speed: 12 });
fcHold.loadMission(tinyPlan.rawPath, tinyGrid);
fcHold.start();
// Climb to cruising altitude
for (let i = 0; i < 120; i++) fcHold.update(1 / 60);
assert.equal(fcHold.getTelemetry().state, FLIGHT_STATES.FLYING);

const wallObstacle = {
  id: 'giant-uav', type: 'other_uav', active: true, boundingRadius: 13.5,
  position: { x: 20, y: 14, z: -2 }, velocity: { vx: -2.5, vy: 0, vz: 0 },
};
const safetyHold = createSafetyController({ replanCooldownSec: 1.5, clearHysteresisSec: 0.2 });
let holdStatus = null;
for (let i = 0; i < 10; i++) {
  holdStatus = safetyHold.update({
    dtSec: 0.1, flightController: fcHold, navGraph: tinyGraph, destNode: td, obstacles: [wallObstacle],
  });
  fcHold.update(0.1);
}
assert.equal(holdStatus.avoidanceState, AVOIDANCE_STATES.EMERGENCY_NO_SAFE_PATH, 'UAV must enter EMERGENCY_NO_SAFE_PATH when no safe alternative exists');
assert.equal(fcHold.getTelemetry().currentSpeed, 0, 'Speed must be 0 while holding');

// 16. Pause and resume during avoidance/holding
assert.equal(fcHold.pause(), true);
assert.equal(fcHold.getTelemetry().state, FLIGHT_STATES.PAUSED);
assert.equal(fcHold.resume(), true);

// 12. Obstacle moves away -> UAV safely resumes and completes mission
wallObstacle.position = { x: 100, y: 14, z: 100 };
let resumed = false;
for (let i = 0; i < 300; i++) {
  const st = safetyHold.update({
    dtSec: 0.1, flightController: fcHold, navGraph: tinyGraph, destNode: td, obstacles: [wallObstacle],
  });
  const tel = fcHold.update(0.1);
  if (st.avoidanceState === AVOIDANCE_STATES.RESUMING || st.avoidanceState === AVOIDANCE_STATES.NORMAL_FLIGHT) {
    resumed = true;
  }
  if (tel.state === FLIGHT_STATES.COMPLETED) break;
}
assert.equal(resumed, true, 'UAV must resume once obstacle clears');
assert.equal(fcHold.getTelemetry().state, FLIGHT_STATES.COMPLETED, 'UAV must complete mission after resuming');

// --- 13-18: Full Real-City Dynamic Avoidance Simulation ---
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const csvPath = path.resolve(__dirname, '../../../simulation_data/materials.csv');
const materials = parseMaterialGrid(fs.readFileSync(csvPath, 'utf8'), 256, 256);
const buildings = extractBuildingsHeadless(materials, 256, 256, 42);
const collisionData = extractCityCollisionData(buildings, 256, 256);

const cityGrid = buildNavigationGrid({ collisionData, materials, constraints: { horizontalSpacing: 4 } });
const cityGraph = createNavigationGraph(cityGrid);
const sVal = cityGrid.validateLocation(-48, 36, 1);
const dVal = cityGrid.validateLocation(48, -42, 2);
const startCity = sVal.valid ? sVal.node : cityGrid.nodes.find((n) => n.layer === 1 && n.valid && n.canTakeoffLand);
const destCity = dVal.valid ? dVal.node : cityGrid.nodes.find((n) => n.layer === 2 && n.valid && n.canTakeoffLand && n.index !== startCity.index);
const cityPlan = planPath({ startNode: startCity, destNode: destCity, algorithm: 'astar', navGraph: cityGraph, smooth: true });
assert.equal(cityPlan.success, true);

const fcCity = createFlightController({ speed: 18 });
assert.equal(fcCity.loadMission(cityPlan.smoothedPath, cityGrid).valid, true);
assert.equal(fcCity.start().ok, true);
const safetyCity = createSafetyController({ replanCooldownSec: 1.5 });

// Place a crossing UAV right across the midpoint of the city route
const midWp = cityPlan.smoothedPath[Math.floor(cityPlan.smoothedPath.length / 2)];
const intruder = {
  id: 'city-intruder', type: 'other_uav', active: true, boundingRadius: 1.5,
  position: { x: midWp.x - 16, y: midWp.y, z: midWp.z },
  velocity: { vx: 3.5, vy: 0, vz: 0 },
};

let minDynamicDist = Infinity;
let triggeredAvoidance = false;
for (let step = 0; step < 1200; step++) {
  const dt = 1 / 30;
  intruder.position.x += intruder.velocity.vx * dt;
  const st = safetyCity.update({
    dtSec: dt, flightController: fcCity, navGraph: cityGraph, destNode: destCity, obstacles: [intruder],
  });
  if (st.avoidanceState === AVOIDANCE_STATES.AVOIDING || st.avoidanceState === AVOIDANCE_STATES.HOLDING || st.avoidanceState === AVOIDANCE_STATES.SLOWDOWN) {
    triggeredAvoidance = true;
  }
  const tel = fcCity.update(dt);

  // 13. Static building clearance must remain valid
  for (const b of collisionData.buildings) {
    const inside = tel.position.x >= b.minX && tel.position.x <= b.maxX &&
      tel.position.z >= b.minZ && tel.position.z <= b.maxZ && tel.position.y <= b.maxY;
    assert.equal(inside, false, `UAV collided with Building #${b.id} during avoidance`);
  }

  if (tel.state === FLIGHT_STATES.FLYING || tel.state === FLIGHT_STATES.ARRIVING) {
    const dObs = Math.hypot(tel.position.x - intruder.position.x, tel.position.y - intruder.position.y, tel.position.z - intruder.position.z);
    if (dObs < minDynamicDist) minDynamicDist = dObs;
  }
  if (tel.state === FLIGHT_STATES.COMPLETED) break;
}

const finalCityTel = fcCity.getTelemetry();
assert.equal(finalCityTel.state, FLIGHT_STATES.COMPLETED, 'City mission must complete safely');
assert.ok(Math.hypot(finalCityTel.position.x - destCity.x, finalCityTel.position.z - destCity.z) < 0.5, 'Original destination preserved');
assert.ok(safetyCity.getStatus().replanningCount <= 5, 'Replanning cooldown must prevent excessive replans/oscillation');

console.log(`ALL 18 MILESTONE 6 AVOIDANCE TESTS PASSED. (City replans=${safetyCity.getStatus().replanningCount}, minObsDist=${minDynamicDist.toFixed(2)}u, triggered=${triggeredAvoidance})`);

// --- Additional Milestone 6.1 Movement & Timing Verification ---
// A. Bird descending across UAV's future route -> detects vertical conflict and avoids
const vertGrid = buildNavigationGrid({ collisionData: openCol, materials: null, constraints: { horizontalSpacing: 4, altitudeLayers: [8, 14, 20] } });
const vertGraph = createNavigationGraph(vertGrid);
const vs = vertGrid.getNode(2, 8, 1); // (-22, 14, 2)
const vd = vertGrid.getNode(13, 8, 1); // (22, 14, 2)
const vPlan = planPath({ startNode: vs, destNode: vd, algorithm: 'astar', navGraph: vertGraph });
const fcVert = createFlightController({ speed: 12 });
fcVert.loadMission(vPlan.rawPath, vertGrid);
fcVert.start();
for (let i = 0; i < 120; i++) fcVert.update(1 / 60);

const safetyVert = createSafetyController({ replanCooldownSec: 1.5 });
const descBird = {
  id: 'desc-bird', type: 'bird', active: true, boundingRadius: 1.15,
  position: { x: 0, y: 22, z: 2 },
  velocity: { vx: 0, vy: -4.0, vz: 0 }, // reaches y=14 at t=2s, matching UAV arrival!
};

let minVertSep = Infinity;
let vertAvoided = false;
for (let i = 0; i < 400; i++) {
  const dt = 0.05;
  descBird.position.y += descBird.velocity.vy * dt;
  const st = safetyVert.update({
    dtSec: dt, flightController: fcVert, navGraph: vertGraph, destNode: vd, obstacles: [descBird],
  });
  if (st.avoidanceState === AVOIDANCE_STATES.AVOIDING || st.avoidanceState === AVOIDANCE_STATES.HOLDING) {
    vertAvoided = true;
  }
  const tel = fcVert.update(dt);
  if (tel.state === FLIGHT_STATES.FLYING || tel.state === FLIGHT_STATES.ARRIVING) {
    const d = Math.hypot(tel.position.x - descBird.position.x, tel.position.y - descBird.position.y, tel.position.z - descBird.position.z);
    if (d < minVertSep) minVertSep = d;
  }
  if (tel.state === FLIGHT_STATES.COMPLETED) break;
}
assert.equal(vertAvoided, true, 'Descending bird intersecting future route must trigger avoidance');
assert.ok(minVertSep > 3.5, `UAV must maintain safe 3D separation from descending bird (got ${minVertSep.toFixed(2)}u)`);
assert.equal(fcVert.getTelemetry().state, FLIGHT_STATES.COMPLETED);

// B. Obstacle crossing route at a DIFFERENT time (passes long before UAV arrives) -> no unnecessary avoidance
const earlyBird = {
  id: 'early-bird', type: 'bird', active: true, boundingRadius: 1.15,
  position: { x: 20, y: 14, z: -20 },
  velocity: { vx: 0, vy: 0, vz: 30 }, // crosses z=2 in <0.8s while UAV is at x=-22 (arrives at x=20 in ~3.5s)
};
const earlyPred = predictDynamicCollisions({
  uavPos: { x: -22, y: 14, z: 2 },
  uavVel: { vx: 12, vy: 0, vz: 0 },
  currentSpeed: 12,
  waypoints: [{ x: -22, y: 14, z: 2 }, { x: 22, y: 14, z: 2 }],
  currentWaypointIndex: 1,
  cruiseSpeed: 12,
  obstacles: [earlyBird],
});
assert.ok(earlyPred.highestRisk === RISK_LEVELS.CLEAR || earlyPred.highestRisk === RISK_LEVELS.LOW, 'Timing mismatch must not trigger false HIGH risk');

// C. Verify state transition log records transitions cleanly
assert.ok(safetyVert.getStatus().transitionLog.length > 0, 'State transition log must record avoidance transitions');

console.log(`MILESTONE 6.1 MOVEMENT & TIMING TESTS PASSED. (minVertSep=${minVertSep.toFixed(2)}u)`);
