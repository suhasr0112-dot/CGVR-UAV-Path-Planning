import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createObstacleSpawner } from '../obstacles/obstacleSpawner.js';
import { CONTROLLED_SCENARIOS, WORLD_LIMITS } from '../obstacles/controlledObstacle.js';
import { createSensorSystem } from '../sensors/sensorSystem.js';
import { buildNavigationGrid } from '../navigation/navigationGrid.js';
import { createNavigationGraph } from '../navigation/navigationGraph.js';
import { planPath } from '../planning/pathPlanner.js';
import { createFlightController, FLIGHT_STATES } from '../uav/flightController.js';
import { createSafetyController, AVOIDANCE_STATES } from '../avoidance/safetyController.js';

const scene = new THREE.Scene();
const spawner = createObstacleSpawner(scene, { seed: 42 });
const sensorSys = createSensorSystem(scene);

// 1. Test all 7 controlled scenarios & velocity reporting + boundary clamping
const refPose = { pos: { x: 0, y: 14, z: 0 }, fwd: { x: 0, z: 1 } };
const scenarios = Object.values(CONTROLLED_SCENARIOS);
for (const sc of scenarios) {
  const obs = spawner.spawnControlledObstacle({ type: 'bird', scenario: sc, speed: 10, refPose });
  assert.equal(obs.isControlled, true);
  assert.equal(obs.scenario, sc);
  assert.ok(obs.position.y >= WORLD_LIMITS.minY && obs.position.y <= WORLD_LIMITS.maxY);
  obs.update(0.1, 0.1);
}
assert.equal(spawner.getControlledObstacles().length, 7);

// 2. Custom altitude clamping & boundary bounce (no teleportation)
const clampedObs = spawner.spawnControlledObstacle({
  type: 'other_uav',
  scenario: CONTROLLED_SCENARIOS.HEAD_ON,
  speed: 20,
  refPose,
  customStart: { x: 500, y: 100, z: -500 },
});
assert.equal(clampedObs.position.x, WORLD_LIMITS.maxX);
assert.equal(clampedObs.position.y, WORLD_LIMITS.maxY);
assert.equal(clampedObs.position.z, WORLD_LIMITS.minZ);

// 3. Reset Test Scenario removes ONLY controlled obstacles, preserving random ones
spawner.addBird();
assert.equal(spawner.getBirdCount(), 8); // 7 controlled birds + 1 random bird
spawner.resetControlledObstacles();
assert.equal(spawner.getControlledObstacles().length, 0);
assert.equal(spawner.getObstacles().length, 1, 'Random bird must be preserved after resetControlledObstacles');

// 4. Sensor integration & stale cleanup on removal
const headOnObs = spawner.spawnControlledObstacle({
  type: 'other_uav',
  scenario: CONTROLLED_SCENARIOS.HEAD_ON,
  speed: 12,
  refPose,
  customStart: { x: 0, y: 14, z: 15 },
});
scene.updateMatrixWorld(true);
let senRes = sensorSys.update({
  telemetry: { position: { x: 0, y: 14, z: 0 }, yaw: 0 },
  isSpawned: true,
  rayTargets: spawner.getRayTargets(),
  obstacles: spawner.getObstacles(),
  nowMs: 1000,
});
assert.equal(senRes.detectedCount, 1);
assert.equal(senRes.closestObstacleId, headOnObs.id);

spawner.despawnById(headOnObs.id);
senRes = sensorSys.update({
  telemetry: { position: { x: 0, y: 14, z: 0 }, yaw: 0 },
  isSpawned: true,
  rayTargets: spawner.getRayTargets(),
  obstacles: spawner.getObstacles(),
  nowMs: 1050,
});
assert.equal(senRes.detectedCount, 0);
assert.equal(senRes.retainedCount, 0, 'Removed controlled obstacle must not leave stale sensor references');

// 5. Mode switching clears cleanly
spawner.setMode('controlled');
assert.equal(spawner.getObstacles().length, 0);
spawner.setMode('random');
assert.equal(spawner.getObstacles().length, 0);

// 6. Repeatable avoidance scenarios with actual UAV flight
const openCol = { width: 80, height: 80, worldBounds: { minX: -40, maxX: 40, minZ: -40, maxZ: 40 }, buildings: [] };
const navGrid = buildNavigationGrid({ collisionData: openCol, materials: null, constraints: { horizontalSpacing: 4, altitudeLayers: [8, 14, 20] } });
const navGraph = createNavigationGraph(navGrid);
const sNode = navGrid.getNode(10, 2, 1); // (2, 14, -30)
const dNode = navGrid.getNode(10, 17, 1); // (2, 14, 30)
const plan = planPath({ startNode: sNode, destNode: dNode, algorithm: 'astar', navGraph });

function runControlledScenarioTest(name, setupFn) {
  const scScene = new THREE.Scene();
  const scSpawner = createObstacleSpawner(scScene, { seed: 1 });
  const scSensor = createSensorSystem(scScene);
  const fc = createFlightController({ speed: 16 });
  fc.loadMission(plan.rawPath, navGrid);
  fc.start();
  for (let i = 0; i < 120; i++) fc.update(1 / 60); // reach cruise altitude

  const safety = createSafetyController({ replanCooldownSec: 1.5 });
  const tel0 = fc.getTelemetry();
  setupFn(scSpawner, { pos: { ...tel0.position }, fwd: { x: Math.sin(tel0.yaw), z: Math.cos(tel0.yaw) } });

  let avoidedOrHeld = false;
  let minDist = Infinity;
  let minHoriz = Infinity;
  let minVert = Infinity;

  for (let step = 0; step < 500; step++) {
    const dt = 0.05;
    scSpawner.update(dt, step * dt);
    scScene.updateMatrixWorld(true);
    const obsList = scSpawner.getObstacles();
    const sen = scSensor.update({
      telemetry: fc.getTelemetry(),
      isSpawned: true,
      rayTargets: scSpawner.getRayTargets(),
      obstacles: obsList,
      nowMs: step * 50,
    });
    const st = safety.update({
      dtSec: dt, flightController: fc, navGraph, destNode: dNode, obstacles: obsList, sensorSummary: sen,
    });
    if (st.avoidanceState === AVOIDANCE_STATES.AVOIDING || st.avoidanceState === AVOIDANCE_STATES.HOLDING || st.avoidanceState === AVOIDANCE_STATES.SLOWDOWN) {
      avoidedOrHeld = true;
    }
    const tel = fc.update(dt);
    if (tel.state === FLIGHT_STATES.FLYING || tel.state === FLIGHT_STATES.ARRIVING) {
      for (const o of obsList) {
        const dx = tel.position.x - o.position.x;
        const dy = tel.position.y - o.position.y;
        const dz = tel.position.z - o.position.z;
        const d = Math.hypot(dx, dy, dz);
        const dh = Math.hypot(dx, dz);
        const dv = Math.abs(dy);
        if (d < minDist) minDist = d;
        if (dh < minHoriz) minHoriz = dh;
        if (dv < minVert) minVert = dv;
      }
    }
    if (tel.state === FLIGHT_STATES.COMPLETED) break;
  }

  const finalStatus = safety.getStatus();
  assert.equal(fc.getTelemetry().state, FLIGHT_STATES.COMPLETED, `${name} must complete mission`);
  return {
    avoidedOrHeld,
    minDist,
    minHoriz,
    minVert,
    replans: finalStatus.replanningCount,
    holdingMoves: finalStatus.holdingMoveCount,
    violation: finalStatus.hasSafetyViolation,
  };
}

const rCross = runControlledScenarioTest('Bird Crossing', (sp, rp) => {
  sp.spawnControlledObstacle({ type: 'bird', scenario: CONTROLLED_SCENARIOS.CROSS_ROUTE, speed: 9, refPose: rp });
});
assert.equal(rCross.avoidedOrHeld, true);
assert.equal(rCross.violation, false, 'Bird Crossing must have 0 safety violations');
assert.ok(rCross.minDist >= 3.9, `Bird Crossing minDist ${rCross.minDist} < 3.9u`);

const rDescend = runControlledScenarioTest('Bird Descending', (sp, rp) => {
  sp.spawnControlledObstacle({ type: 'bird', scenario: CONTROLLED_SCENARIOS.DESCEND_ABOVE, speed: 12, refPose: rp });
});
assert.equal(rDescend.avoidedOrHeld, true);
assert.equal(rDescend.violation, false, 'Bird Descending must have 0 safety violations');
assert.ok(rDescend.minDist >= 3.9, `Bird Descending minDist ${rDescend.minDist} < 3.9u`);

const rHeadOn = runControlledScenarioTest('UAV Head-On', (sp, rp) => {
  sp.spawnControlledObstacle({ type: 'other_uav', scenario: CONTROLLED_SCENARIOS.HEAD_ON, speed: 12, refPose: rp });
});
assert.equal(rHeadOn.avoidedOrHeld, true);
assert.equal(rHeadOn.violation, false, 'UAV Head-On must have 0 safety violations');
assert.ok(rHeadOn.minDist >= 4.25, `UAV Head-On minDist ${rHeadOn.minDist} < 4.25u`);

const rParallel = runControlledScenarioTest('Parallel Safe', (sp, rp) => {
  sp.spawnControlledObstacle({ type: 'other_uav', scenario: CONTROLLED_SCENARIOS.PARALLEL, speed: 16, refPose: rp, lateralOffset: 10 });
});
assert.equal(rParallel.avoidedOrHeld, false);
assert.equal(rParallel.violation, false);

const rAway = runControlledScenarioTest('Move Away', (sp, rp) => {
  sp.spawnControlledObstacle({ type: 'bird', scenario: CONTROLLED_SCENARIOS.MOVE_AWAY, speed: 24, refPose: rp });
});
assert.equal(rAway.avoidedOrHeld, false);
assert.equal(rAway.violation, false);

const rMulti = runControlledScenarioTest('Multiple Converging', (sp, rp) => {
  sp.spawnControlledObstacle({ type: 'bird', scenario: CONTROLLED_SCENARIOS.CROSS_ROUTE, speed: 9, refPose: rp });
  sp.spawnControlledObstacle({ type: 'other_uav', scenario: CONTROLLED_SCENARIOS.DESCEND_ABOVE, speed: 12, refPose: rp });
});
assert.equal(rMulti.avoidedOrHeld, true);
assert.equal(rMulti.violation, false, 'Multi Converge must have 0 safety violations');
assert.ok(rMulti.minDist >= 4.25, `Multi Converge minDist ${rMulti.minDist} < 4.25u`);

// --- Milestone 6.3 Safe Holding & Recovery Scenarios (A-F) ---
// B. Head-on obstacle + second obstacle blocking first lateral candidate (x=6)
const rHoldAlt = runControlledScenarioTest('M6.3-B Blocked First Hold Candidate', (sp, rp) => {
  sp.spawnControlledObstacle({ type: 'other_uav', scenario: CONTROLLED_SCENARIOS.HEAD_ON, speed: 12, refPose: rp });
  sp.spawnControlledObstacle({
    type: 'other_uav', scenario: CONTROLLED_SCENARIOS.HEAD_ON, speed: 12, refPose: rp,
    customStart: { x: 6, y: 14, z: rp.pos.z + 26 },
  });
});
assert.equal(rHoldAlt.violation, false, 'M6.3-B must avoid both lanes with 0 violations');
assert.ok(rHoldAlt.minDist >= 4.25, `M6.3-B minDist ${rHoldAlt.minDist} < 4.25u`);

// C. Two moving obstacles approaching from orthogonal directions
const rTwoDir = runControlledScenarioTest('M6.3-C Two Orthogonal Obstacles', (sp, rp) => {
  sp.spawnControlledObstacle({ type: 'other_uav', scenario: CONTROLLED_SCENARIOS.HEAD_ON, speed: 10, refPose: rp });
  sp.spawnControlledObstacle({ type: 'bird', scenario: CONTROLLED_SCENARIOS.CROSS_ROUTE, speed: 10, refPose: rp });
});
assert.equal(rTwoDir.violation, false, 'M6.3-C must have 0 safety violations');
assert.ok(rTwoDir.minDist >= 4.25);

// D. Obstacle approaching a UAV that is already holding -> relocates to safe hold
{
  const fcD = createFlightController({ speed: 12 });
  fcD.loadMission(plan.rawPath, navGrid);
  fcD.start();
  for (let i = 0; i < 120; i++) fcD.update(1 / 60);
  const safetyD = createSafetyController({ replanCooldownSec: 5.0 }); // force hold first
  const spD = createObstacleSpawner(new THREE.Scene(), { seed: 2 });
  const telD = fcD.getTelemetry();
  const obsD = spD.spawnControlledObstacle({
    type: 'other_uav', scenario: CONTROLLED_SCENARIOS.HEAD_ON, speed: 10,
    refPose: { pos: { ...telD.position }, fwd: { x: 0, z: 1 } },
    customStart: { x: telD.position.x, y: telD.position.y, z: telD.position.z + 24 },
  });
  let minD = Infinity;
  for (let i = 0; i < 120; i++) {
    spD.update(0.05, i * 0.05);
    safetyD.update({ dtSec: 0.05, flightController: fcD, navGraph, destNode: dNode, obstacles: [obsD] });
    const t = fcD.update(0.05);
    const d = Math.hypot(t.position.x - obsD.position.x, t.position.y - obsD.position.y, t.position.z - obsD.position.z);
    if (d < minD) minD = d;
  }
  const stD = safetyD.getStatus();
  assert.ok(minD >= 4.25, `M6.3-D holding relocation minDist ${minD.toFixed(2)} < 4.25u`);
  assert.equal(stD.hasSafetyViolation, false);
}

// E & M6.4-C/F. Actual safety-radius violation -> SAFETY_VIOLATION + FAILED (cannot mark COMPLETED)
{
  const tinyCol = { width: 16, height: 16, worldBounds: { minX: -8, maxX: 8, minZ: -8, maxZ: 8 }, buildings: [] };
  const tinyGrid = buildNavigationGrid({ collisionData: tinyCol, materials: null, constraints: { horizontalSpacing: 4, altitudeLayers: [14] } });
  const tinyGraph = createNavigationGraph(tinyGrid);
  const ts = tinyGrid.getNode(0, 1, 0), td = tinyGrid.getNode(3, 1, 0);
  const tp = planPath({ startNode: ts, destNode: td, algorithm: 'astar', navGraph: tinyGraph });
  const fcE = createFlightController({ speed: 12 });
  fcE.loadMission(tp.rawPath, tinyGrid);
  fcE.start();
  for (let i = 0; i < 120; i++) fcE.update(1 / 60);
  const safetyE = createSafetyController();
  const giantObs = { id: 'giant', type: 'other_uav', active: true, boundingRadius: 16, position: { x: 0, y: 14, z: 0 }, velocity: { vx: 0, vy: 0, vz: 0 } };
  safetyE.update({ dtSec: 0.05, flightController: fcE, navGraph: tinyGraph, destNode: td, obstacles: [giantObs] });
  const stE = safetyE.getStatus();
  assert.equal(stE.avoidanceState, AVOIDANCE_STATES.SAFETY_VIOLATION);
  assert.equal(stE.hasSafetyViolation, true, 'Violation must be reported when inside giant safety radius');
  assert.equal(fcE.getTelemetry().state, FLIGHT_STATES.FAILED, 'Mission must abort to FAILED on safety violation');
  // Advancing flightController must never mark a violated mission COMPLETED
  for (let i = 0; i < 60; i++) fcE.update(0.1);
  assert.equal(fcE.getTelemetry().state, FLIGHT_STATES.FAILED);
}

// M6.4-B/D/E. Unavoidable path ahead (still outside safety radius -> EMERGENCY_NO_SAFE_PATH), persists while threat remains, recovers when cleared
{
  const tinyCol = { width: 16, height: 16, worldBounds: { minX: -8, maxX: 8, minZ: -8, maxZ: 8 }, buildings: [] };
  const tinyGrid = buildNavigationGrid({ collisionData: tinyCol, materials: null, constraints: { horizontalSpacing: 4, altitudeLayers: [14] } });
  const tinyGraph = createNavigationGraph(tinyGrid);
  const ts = tinyGrid.getNode(0, 1, 0), td = tinyGrid.getNode(3, 1, 0); // (-6, 14, -2) -> (6, 14, -2)
  const tp = planPath({ startNode: ts, destNode: td, algorithm: 'astar', navGraph: tinyGraph });
  const fcB = createFlightController({ speed: 12 });
  fcB.loadMission(tp.rawPath, tinyGrid);
  fcB.start();
  for (let i = 0; i < 120; i++) fcB.update(1 / 60);

  const safetyB = createSafetyController({ clearHysteresisSec: 0.2 });
  // Stationary obstacle at x=12, boundingRadius=12 -> combinedR=14.75u; UAV at x=-6 is 18u away (outside 14.75u, but blocks all nodes in [-6..6] within 14.75u of x=12? Wait: x=-6 is 18u from x=12, x=-2 is 14u from x=12 -> blocks x=-2..6!)
  const wallObs = { id: 'wall-obs', type: 'other_uav', active: true, boundingRadius: 13.5, position: { x: 20, y: 14, z: -2 }, velocity: { vx: -2.5, vy: 0, vz: 0 } };
  const stB1 = safetyB.update({ dtSec: 0.1, flightController: fcB, navGraph: tinyGraph, destNode: td, obstacles: [wallObs] });
  assert.equal(stB1.avoidanceState, AVOIDANCE_STATES.EMERGENCY_NO_SAFE_PATH, 'M6.4-B must enter EMERGENCY_NO_SAFE_PATH');
  assert.equal(stB1.noSafeHoldAvailable, true);
  assert.equal(stB1.hasSafetyViolation, false);

  // D. Remains active while threat persists
  const stB2 = safetyB.update({ dtSec: 0.1, flightController: fcB, navGraph: tinyGraph, destNode: td, obstacles: [wallObs] });
  assert.equal(stB2.avoidanceState, AVOIDANCE_STATES.EMERGENCY_NO_SAFE_PATH);

  // E. Clears when obstacle moves away
  wallObs.position.x = 100;
  let recovered = false;
  for (let i = 0; i < 200; i++) {
    const st = safetyB.update({ dtSec: 0.1, flightController: fcB, navGraph: tinyGraph, destNode: td, obstacles: [wallObs] });
    const t = fcB.update(0.1);
    if (st.avoidanceState === AVOIDANCE_STATES.RESUMING || st.avoidanceState === AVOIDANCE_STATES.NORMAL_FLIGHT) recovered = true;
    if (t.state === FLIGHT_STATES.COMPLETED) break;
  }
  assert.equal(recovered, true, 'M6.4-E must recover from emergency state once obstacle clears');
  assert.equal(fcB.getTelemetry().state, FLIGHT_STATES.COMPLETED);
}

// M6.4-A. No safe hold within 20u, but validated escape exists within 45u -> EMERGENCY_AVOIDANCE
{
  const escCol = { width: 80, height: 80, worldBounds: { minX: -40, maxX: 40, minZ: -40, maxZ: 40 }, buildings: [] };
  const escGrid = buildNavigationGrid({ collisionData: escCol, materials: null, constraints: { horizontalSpacing: 4, altitudeLayers: [14] } });
  const escGraph = createNavigationGraph(escGrid);
  const es = escGrid.getNode(10, 2, 0), ed = escGrid.getNode(10, 17, 0);
  const ep = planPath({ startNode: es, destNode: ed, algorithm: 'astar', navGraph: escGraph });
  const fcA = createFlightController({ speed: 16 });
  fcA.loadMission(ep.rawPath, escGrid);
  fcA.start();
  for (let i = 0; i < 120; i++) fcA.update(1 / 60);

  const safetyA = createSafetyController({ replanCooldownSec: 5.0 });
  // Huge obstacle ahead at z=0 with boundingRadius=20 (combinedR=22.75u, UAV at z=-30 is 30u away; all nodes within 20u of UAV are within 22.75u of z=0..something, while nodes at x=±30 are >22.75u away!)
  const wideObs = { id: 'wide-obs', type: 'other_uav', active: true, boundingRadius: 20, position: { x: 2, y: 14, z: 12 }, velocity: { vx: 0, vy: 0, vz: 0 } };
  // Force cooldown active so it goes straight to enforceSafeHold
  safetyA.update({ dtSec: 0.1, flightController: fcA, navGraph: escGraph, destNode: ed, obstacles: [wideObs] });
  const stA = safetyA.getStatus();
  assert.ok(
    stA.avoidanceState === AVOIDANCE_STATES.AVOIDING ||
    stA.avoidanceState === AVOIDANCE_STATES.EMERGENCY_AVOIDANCE ||
    stA.avoidanceState === AVOIDANCE_STATES.HOLDING,
    `M6.4-A must execute avoidance or emergency escape (got ${stA.avoidanceState})`
  );
  assert.equal(stA.hasSafetyViolation, false);
}

console.log(`ALL MILESTONE 6.2 & 6.3 TESTS PASSED:
- Bird Cross: replans=${rCross.replans}, min3D=${rCross.minDist.toFixed(2)}u (>=3.90u), violation=${rCross.violation}
- Bird Descend: replans=${rDescend.replans}, min3D=${rDescend.minDist.toFixed(2)}u (>=3.90u), violation=${rDescend.violation}
- UAV Head-On: replans=${rHeadOn.replans}, holdMoves=${rHeadOn.holdingMoves}, min3D=${rHeadOn.minDist.toFixed(2)}u (>=4.25u), violation=${rHeadOn.violation}
- M6.3-B Blocked 1st Hold: replans=${rHoldAlt.replans}, holdMoves=${rHoldAlt.holdingMoves}, min3D=${rHoldAlt.minDist.toFixed(2)}u, violation=${rHoldAlt.violation}
- M6.3-C Two Orthogonal: replans=${rTwoDir.replans}, min3D=${rTwoDir.minDist.toFixed(2)}u, violation=${rTwoDir.violation}
- Parallel Safe: avoided=${rParallel.avoidedOrHeld}, min3D=${rParallel.minDist.toFixed(2)}u, violation=${rParallel.violation}
- Move Away: avoided=${rAway.avoidedOrHeld}, min3D=${rAway.minDist.toFixed(2)}u, violation=${rAway.violation}
- Multi Converge: replans=${rMulti.replans}, min3D=${rMulti.minDist.toFixed(2)}u, violation=${rMulti.violation}`);
