import * as THREE from 'three';
import { mulberry32 } from './dynamicObstacle.js';
import { createBirdObstacle } from './birdController.js';
import { createOtherUAVObstacle } from './otherUavController.js';
import {
  createControlledObstacle,
  computeScenarioKinematics,
} from './controlledObstacle.js';

/**
 * Deterministic spawner and lifecycle manager for all dynamic obstacles
 * (birds and other UAVs).
 */
export function createObstacleSpawner(scene, { seed = 1337 } = {}) {
  const group = new THREE.Group();
  group.name = 'DynamicObstaclesGroup';
  scene.add(group);

  const obstacles = [];
  let paused = false;
  let birdCounter = 0;
  let uavCounter = 0;
  let controlledCounter = 0;
  let mode = 'random'; // 'random' | 'controlled'
  let controlledDebugVisible = true;

  function addObstacle(obs) {
    if (obs.isControlled === undefined) obs.isControlled = false;
    obstacles.push(obs);
    group.add(obs.mesh);
    if (obs.debugGroup) {
      group.add(obs.debugGroup);
    }
    return obs;
  }

  function spawnBirds(count = 6, customSeed = seed) {
    const rng = mulberry32(customSeed + birdCounter * 97);
    const spawned = [];
    for (let i = 0; i < count; i++) {
      birdCounter++;
      const bird = createBirdObstacle({
        id: `bird-${birdCounter}`,
        centerX: (rng() - 0.5) * 110,
        centerZ: (rng() - 0.5) * 110,
        radiusX: 18 + rng() * 35,
        radiusZ: 18 + rng() * 35,
        altitude: 10 + rng() * 18,
        angularSpeed: (rng() > 0.5 ? 1 : -1) * (0.22 + rng() * 0.25),
        initialPhase: rng() * Math.PI * 2,
        flapSpeed: 9 + rng() * 5,
      });
      spawned.push(addObstacle(bird));
    }
    return spawned;
  }

  const MAX_PER_TYPE = 20;

  function getCountByType(type) {
    let n = 0;
    for (let i = 0; i < obstacles.length; i++) {
      if (obstacles[i].type === type) n++;
    }
    return n;
  }

  function addBird(customSeed = seed) {
    if (getCountByType('bird') >= MAX_PER_TYPE) return null;
    const [bird] = spawnBirds(1, customSeed);
    return bird;
  }

  function removeBird() {
    for (let i = obstacles.length - 1; i >= 0; i--) {
      if (obstacles[i].type === 'bird') {
        return despawnById(obstacles[i].id);
      }
    }
    return false;
  }

  function addOtherUAV(customSeed = seed + 500) {
    if (getCountByType('other_uav') >= MAX_PER_TYPE) return null;
    const [uav] = spawnOtherUAVs(1, customSeed);
    return uav;
  }

  function removeOtherUAV() {
    for (let i = obstacles.length - 1; i >= 0; i--) {
      if (obstacles[i].type === 'other_uav') {
        return despawnById(obstacles[i].id);
      }
    }
    return false;
  }

  function spawnOtherUAVs(count = 3, customSeed = seed + 500) {
    const rng = mulberry32(customSeed + uavCounter * 131);
    const spawned = [];
    const altLayers = [14, 20, 26];

    for (let i = 0; i < count; i++) {
      uavCounter++;
      const alt = altLayers[i % altLayers.length];
      const cx = (rng() - 0.5) * 70;
      const cz = (rng() - 0.5) * 70;
      const rx = 32 + rng() * 42;
      const rz = 32 + rng() * 42;

      const waypoints = [
        { x: cx - rx, y: alt, z: cz - rz },
        { x: cx + rx, y: alt, z: cz - rz },
        { x: cx + rx, y: alt, z: cz + rz },
        { x: cx - rx, y: alt, z: cz + rz },
      ];

      const uav = createOtherUAVObstacle({
        id: `uav-${uavCounter}`,
        waypoints,
        speed: 10 + rng() * 6,
        initialSegment: Math.floor(rng() * 4),
      });
      spawned.push(addObstacle(uav));
    }
    return spawned;
  }

  function clear() {
    for (const obs of obstacles) {
      group.remove(obs.mesh);
      if (obs.debugGroup) group.remove(obs.debugGroup);
      if (obs.disposeDebug) obs.disposeDebug();
      obs.colliderMesh.geometry.dispose();
    }
    obstacles.length = 0;
    birdCounter = 0;
    uavCounter = 0;
    controlledCounter = 0;
  }

  function despawnById(id) {
    const idx = obstacles.findIndex((o) => o.id === id);
    if (idx === -1) return false;
    const [obs] = obstacles.splice(idx, 1);
    group.remove(obs.mesh);
    if (obs.debugGroup) group.remove(obs.debugGroup);
    if (obs.disposeDebug) obs.disposeDebug();
    obs.colliderMesh.geometry.dispose();
    return true;
  }

  function spawnControlledObstacle({
    type = 'bird',
    scenario = 'CROSS_ROUTE',
    speed = 10,
    refPose,
    customStart = null,
    lateralOffset = 10,
  }) {
    controlledCounter++;
    const { start, vel } = computeScenarioKinematics({
      scenario,
      speed,
      refPose,
      customStart,
      lateralOffset,
    });
    const obs = createControlledObstacle({
      id: `ctrl-${type === 'other_uav' ? 'uav' : 'bird'}-${controlledCounter}`,
      type,
      scenario,
      speed,
      startPos: start,
      velocity: vel,
      debugVisible: controlledDebugVisible,
    });
    return addObstacle(obs);
  }

  function resetControlledObstacles() {
    for (let i = obstacles.length - 1; i >= 0; i--) {
      if (obstacles[i].isControlled) {
        const [obs] = obstacles.splice(i, 1);
        group.remove(obs.mesh);
        if (obs.debugGroup) group.remove(obs.debugGroup);
        if (obs.disposeDebug) obs.disposeDebug();
        obs.colliderMesh.geometry.dispose();
      }
    }
    controlledCounter = 0;
  }

  function setControlledDebugVisible(v) {
    controlledDebugVisible = Boolean(v);
    for (let i = 0; i < obstacles.length; i++) {
      if (obstacles[i].isControlled && obstacles[i].setDebugVisible) {
        obstacles[i].setDebugVisible(controlledDebugVisible);
      }
    }
  }

  function setMode(nextMode) {
    if (mode === nextMode) return;
    mode = nextMode;
    clear();
  }

  function reset() {
    for (const obs of obstacles) {
      obs.reset();
    }
  }

  function update(dtSec, timeSec) {
    if (paused) return;
    const dt = Math.min(0.1, Math.max(0, dtSec));
    for (let i = 0; i < obstacles.length; i++) {
      obstacles[i].update(dt, timeSec);
    }
  }

  function getRayTargets() {
    const targets = [];
    for (let i = 0; i < obstacles.length; i++) {
      if (obstacles[i].active) {
        targets.push(obstacles[i].colliderMesh);
      }
    }
    return targets;
  }

  return {
    addObstacle,
    spawnBirds,
    spawnOtherUAVs,
    addBird,
    removeBird,
    addOtherUAV,
    removeOtherUAV,
    spawnControlledObstacle,
    resetControlledObstacles,
    setControlledDebugVisible,
    getControlledObstacles: () => obstacles.filter((o) => o.isControlled),
    setMode,
    getMode: () => mode,
    maxPerType: MAX_PER_TYPE,
    getBirdCount: () => getCountByType('bird'),
    getOtherUAVCount: () => getCountByType('other_uav'),
    despawnById,
    clear,
    reset,
    pause: () => { paused = true; },
    resume: () => { paused = false; },
    isPaused: () => paused,
    update,
    getRayTargets,
    getObstacles: () => obstacles,
  };
}
