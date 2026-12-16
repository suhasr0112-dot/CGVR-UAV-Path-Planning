import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createSensorSystem } from '../sensors/sensorSystem.js';
import { createObstacleSpawner } from '../obstacles/obstacleSpawner.js';
import { createBirdObstacle } from '../obstacles/birdController.js';
import { createOtherUAVObstacle } from '../obstacles/otherUavController.js';

const PITCH_25 = (25 * Math.PI) / 180;
const scene = new THREE.Scene();
const sensorSys = createSensorSystem(scene);
const spawner = createObstacleSpawner(scene, { seed: 99 });

function senseAt(x, y, z, yaw = 0, pitch = 0, roll = 0, extraTargets = []) {
  scene.updateMatrixWorld(true);
  return sensorSys.update({
    telemetry: { position: { x, y, z }, yaw, pitch, roll },
    isSpawned: true,
    rayTargets: [...spawner.getRayTargets(), ...extraTargets],
    obstacles: spawner.getObstacles(),
  });
}

// 1. Bird directly above UAV (Upward sensor, maxRange=18)
spawner.addObstacle(createBirdObstacle({
  id: 'bird-above',
  centerX: 0, centerZ: 0, radiusX: 0.001, radiusZ: 0.001,
  altitude: 24, angularSpeed: 0, initialPhase: 0,
}));
let res = senseAt(0, 14, 0);
assert.equal(res.detectedCount, 1);
assert.equal(res.closestType, 'bird');
assert.equal(res.closestSensor, 'Upward');
assert.ok(res.closestRelAltitude > 9 && res.closestRelAltitude < 11);

// 2. Bird above and ahead (Forward-Up sensor at +25 deg)
spawner.clear();
const distAhead = 15;
const dyUp = Math.tan(PITCH_25) * (distAhead - 0.5) + 0.15;
spawner.addObstacle(createBirdObstacle({
  id: 'bird-fwd-up',
  centerX: 0, centerZ: distAhead, radiusX: 0.001, radiusZ: 0.001,
  altitude: 14 + dyUp, angularSpeed: 0, initialPhase: 0,
}));
res = senseAt(0, 14, 0);
assert.equal(res.detectedCount, 1);
assert.equal(res.closestSensor, 'Forward-Up');
assert.ok(res.closestRelAltitude > 5.5);

// 3. Bird below and ahead (Forward-Down sensor at -25 deg)
spawner.clear();
const dyDown = -Math.tan(PITCH_25) * (distAhead - 0.5) - 0.1;
spawner.addObstacle(createBirdObstacle({
  id: 'bird-fwd-down',
  centerX: 0, centerZ: distAhead, radiusX: 0.001, radiusZ: 0.001,
  altitude: 20 + dyDown, angularSpeed: 0, initialPhase: 0,
}));
res = senseAt(0, 20, 0);
assert.equal(res.detectedCount, 1);
assert.equal(res.closestSensor, 'Forward-Down');
assert.ok(res.closestRelAltitude < -5.5);

// 4. Other UAV approaching from above + 8. Correct relAlt, horizDist, 3D dist, velocity
spawner.clear();
spawner.addObstacle(createOtherUAVObstacle({
  id: 'uav-above',
  waypoints: [{ x: 0, y: 24, z: 0 }, { x: 0, y: 20, z: 0 }],
  speed: 4,
}));
res = senseAt(0, 14, 0);
assert.equal(res.detectedCount, 1);
assert.equal(res.closestType, 'other_uav');
assert.equal(res.closestSensor, 'Upward');
const d0 = res.detections[0];
assert.ok(Math.abs(d0.relativeAltitude - 10) < 0.2, 'Relative altitude should be +10u');
assert.ok(d0.horizontalDistance < 0.2, 'Horizontal distance should be ~0u');
assert.ok(d0.distance > 8 && d0.distance < 10.5, '3D distance accounts for collider radius');
assert.ok(d0.velocity && d0.velocity.vy < 0, 'Obstacle velocity must be recorded');

// 5. Obstacle at the same altitude (Forward sensor)
spawner.clear();
spawner.addObstacle(createBirdObstacle({
  id: 'bird-same-alt',
  centerX: 0, centerZ: 12, radiusX: 0.001, radiusZ: 0.001,
  altitude: 14, angularSpeed: 0, initialPhase: 0,
}));
res = senseAt(0, 14, 0);
assert.equal(res.detectedCount, 1);
assert.equal(res.closestSensor, 'Forward');
assert.ok(Math.abs(res.closestRelAltitude) < 0.2);

// 6. Obstacle outside vertical detection range (Upward maxRange=18u, bird at +26u)
spawner.clear();
spawner.addObstacle(createBirdObstacle({
  id: 'bird-too-high',
  centerX: 0, centerZ: 0, radiusX: 0.001, radiusZ: 0.001,
  altitude: 40, angularSpeed: 0, initialPhase: 0,
}));
res = senseAt(0, 14, 0);
assert.equal(res.detectedCount, 0, 'Obstacle beyond vertical maxRange must not be detected');

// 7. Moving obstacle entering and leaving detection field
spawner.clear();
const movingBird = createBirdObstacle({
  id: 'bird-enter-leave',
  centerX: 0, centerZ: 12, radiusX: 25, radiusZ: 0.01,
  altitude: 14, angularSpeed: 1.0, initialPhase: 0, // starts at x=25, z=12 (outside forward ray)
});
spawner.addObstacle(movingBird);
assert.equal(senseAt(0, 14, 0).detectedCount, 0, 'Initially outside detection field');
movingBird.update(Math.PI / 2, Math.PI / 2); // moves to x ≈ 0, z ≈ 12 (in forward ray)
assert.equal(senseAt(0, 14, 0).detectedCount, 1, 'Detected upon entering forward ray');
movingBird.update(Math.PI / 2, Math.PI); // moves to x ≈ -25, z ≈ 12 (leaves forward ray)
assert.equal(senseAt(0, 14, 0).detectedCount, 0, 'Cleared upon leaving forward ray');

// 9. No self-detection & 10. No false detection from city decorations
spawner.clear();
const decoyTree = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 4), new THREE.MeshBasicMaterial());
decoyTree.position.set(0, 14, 5);
scene.add(decoyTree);
const selfCollider = new THREE.Mesh(new THREE.SphereGeometry(1.2), new THREE.MeshBasicMaterial());
selfCollider.position.set(0, 14, 0);
selfCollider.userData = { isDynamicObstacle: true, obstacleId: 'primary-uav', obstacleType: 'other_uav' };
scene.add(selfCollider);
res = senseAt(0, 14, 0, 0, 0, 0, [decoyTree, selfCollider]);
assert.equal(res.detectedCount, 0, 'Self and city decorations must never trigger detection');

console.log('ALL 10 3D SENSOR COVERAGE TESTS PASSED.');

// --- Stepper Population Tests (0 to 20) & Removal Cleanup ---
const popSpawner = createObstacleSpawner(new THREE.Scene(), { seed: 42 });
assert.equal(popSpawner.getBirdCount(), 0);
assert.equal(popSpawner.getOtherUAVCount(), 0);

// 1-2. Add birds 0 -> 20, 21st blocked
for (let i = 0; i < 20; i++) {
  assert.ok(popSpawner.addBird() !== null, `Bird ${i + 1} should spawn`);
}
assert.equal(popSpawner.getBirdCount(), 20);
assert.equal(popSpawner.addBird(), null, '21st bird must not be added');
assert.equal(popSpawner.getBirdCount(), 20);

// 3-4. Remove birds 20 -> 0, never negative
for (let i = 0; i < 20; i++) {
  assert.equal(popSpawner.removeBird(), true);
}
assert.equal(popSpawner.getBirdCount(), 0);
assert.equal(popSpawner.removeBird(), false, 'Cannot remove below 0');
assert.equal(popSpawner.getBirdCount(), 0);

// 5. Repeat for other UAVs (0 -> 20 -> 0)
for (let i = 0; i < 20; i++) {
  assert.ok(popSpawner.addOtherUAV() !== null, `Other UAV ${i + 1} should spawn`);
}
assert.equal(popSpawner.getOtherUAVCount(), 20);
assert.equal(popSpawner.addOtherUAV(), null, '21st other UAV must not be added');
for (let i = 0; i < 20; i++) {
  assert.equal(popSpawner.removeOtherUAV(), true);
}
assert.equal(popSpawner.getOtherUAVCount(), 0);
assert.equal(popSpawner.removeOtherUAV(), false, 'Cannot remove below 0');

// 6-8. Detection persistence (500ms), clear hysteresis (300ms), and removal cleanup
const hScene = new THREE.Scene();
const hSensor = createSensorSystem(hScene, { retentionMs: 500, clearConfirmMs: 300 });
const hSpawner = createObstacleSpawner(hScene, { seed: 11 });
const obsA = createBirdObstacle({
  id: 'h-bird-a',
  centerX: 0, centerZ: 10, radiusX: 25, radiusZ: 0.01,
  altitude: 14, angularSpeed: 1.0, initialPhase: Math.PI / 2, // starts at x=0, z=10 (in forward ray)
});
const obsB = createOtherUAVObstacle({
  id: 'h-uav-b',
  waypoints: [{ x: 8, y: 14, z: 0 }, { x: 8, y: 14, z: 40 }],
  speed: 20,
});
hSpawner.addObstacle(obsA);
hSpawner.addObstacle(obsB);

function runH(nowMs) {
  hScene.updateMatrixWorld(true);
  return hSensor.update({
    telemetry: { position: { x: 0, y: 14, z: 0 }, yaw: 0 },
    isSpawned: true,
    rayTargets: hSpawner.getRayTargets(),
    obstacles: hSpawner.getObstacles(),
    nowMs,
  });
}

// Immediate detection of both A (ahead) and B (left)
let hRes = runH(1000);
assert.equal(hRes.hudStatus, 'OBSTACLE DETECTED');
assert.equal(hRes.detectedCount, 2);
assert.equal(hRes.retainedCount, 2);
assert.equal(hRes.displayDetection.isLive, true);

// Move B out of Left ray while keeping A in Forward ray -> B stays retained, A stays live
obsB.update(1.0, 1.0); // moves B to z=20 (outside Left ray)
hRes = runH(1200);
assert.equal(hRes.detectedCount, 1);
assert.equal(hRes.retainedCount, 2, 'B should remain retained within 500ms');
const trackedB = hRes.trackedObstacles.find((t) => t.obstacleId === 'h-uav-b');
assert.equal(trackedB.isLive, false, 'Retained obstacle must be marked isLive=false');

// Move A out of Forward ray at t=1350 -> both retained (RECENTLY DETECTED), 0 live
obsA.update(Math.PI / 2, Math.PI / 2); // moves A to x=-25, z=10
hRes = runH(1350);
assert.equal(hRes.detectedCount, 0);
assert.equal(hRes.hudStatus, 'RECENTLY DETECTED');
assert.equal(hRes.displayDetection.isLive, false);

// At t=1600: B expired (lastSeen 1000, >500ms), A still retained (lastSeen 1200, 400ms <= 500ms)
hRes = runH(1600);
assert.equal(hRes.retainedCount, 1, 'Only A should remain retained at t=1600');
assert.equal(hRes.hudStatus, 'RECENTLY DETECTED');

// At t=1900 (>500ms retention AND >300ms clear confirmation since t=1350): CLEAR
hRes = runH(1900);
assert.equal(hRes.retainedCount, 0);
assert.equal(hRes.hudStatus, 'CLEAR');
assert.equal(hRes.displayDetection, null);

// Verify removing an active obstacle immediately cleans up rayTargets and trackedObstacles
const obsRem = createBirdObstacle({
  id: 'h-bird-rem',
  centerX: 0, centerZ: 10, radiusX: 0.001, radiusZ: 0.001,
  altitude: 14, angularSpeed: 0, initialPhase: 0,
});
hSpawner.addObstacle(obsRem);
hRes = runH(2000);
assert.equal(hRes.detectedCount, 1);
assert.equal(hSpawner.removeBird(), true);
hRes = runH(2050);
assert.equal(hRes.detectedCount, 0);
assert.equal(hRes.retainedCount, 0, 'Removed obstacle must be cleaned up immediately from HUD tracking');

console.log('ALL STEPPER & PERSISTENCE TESTS PASSED.');
