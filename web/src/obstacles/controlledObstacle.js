import * as THREE from 'three';
import { createDynamicObstacle } from './dynamicObstacle.js';
import { createUAVModel } from '../uav/uavModel.js';

export const CONTROLLED_SCENARIOS = {
  CROSS_ROUTE: 'CROSS_ROUTE',
  DESCEND_ABOVE: 'DESCEND_ABOVE',
  ASCEND_BELOW: 'ASCEND_BELOW',
  HEAD_ON: 'HEAD_ON',
  PARALLEL: 'PARALLEL',
  MOVE_AWAY: 'MOVE_AWAY',
  STATIONARY: 'STATIONARY',
};

export const WORLD_LIMITS = {
  minX: -126,
  maxX: 126,
  minY: 2,
  maxY: 42,
  minZ: -126,
  maxZ: 126,
};

const birdBodyGeo = new THREE.ConeGeometry(0.24, 0.95, 6);
birdBodyGeo.rotateX(Math.PI / 2);
const birdWingGeo = new THREE.BoxGeometry(0.9, 0.04, 0.32);
birdWingGeo.translate(0.45, 0, 0);
const birdBodyMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.55 });
const birdWingMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.65 });

export function clampToWorldBounds(pos) {
  return {
    x: Math.max(WORLD_LIMITS.minX, Math.min(WORLD_LIMITS.maxX, pos.x)),
    y: Math.max(WORLD_LIMITS.minY, Math.min(WORLD_LIMITS.maxY, pos.y)),
    z: Math.max(WORLD_LIMITS.minZ, Math.min(WORLD_LIMITS.maxZ, pos.z)),
  };
}

/**
 * Derive reference UAV position and horizontal forward direction from either
 * the active flying UAV or the current planned route.
 */
export function getReferencePose({ telemetry, waypoints }) {
  if (telemetry && telemetry.state !== 'IDLE' && telemetry.state !== 'COMPLETED') {
    const yaw = telemetry.yaw || 0;
    return {
      pos: { ...telemetry.position },
      fwd: { x: Math.sin(yaw), z: Math.cos(yaw) },
    };
  }
  if (waypoints && waypoints.length >= 2) {
    const p0 = waypoints[0];
    const p1 = waypoints[1];
    const dx = p1.x - p0.x;
    const dz = p1.z - p0.z;
    const len = Math.max(0.001, Math.hypot(dx, dz));
    return {
      pos: { x: p0.x, y: p0.y, z: p0.z },
      fwd: { x: dx / len, z: dz / len },
    };
  }
  return {
    pos: { x: 0, y: 14, z: 0 },
    fwd: { x: 0, z: 1 },
  };
}

/**
 * Compute deterministic start position and velocity vector for a scenario.
 */
export function computeScenarioKinematics({
  scenario,
  speed = 10,
  refPose,
  customStart = null,
  lateralOffset = 10,
}) {
  const { pos, fwd } = refPose;
  // Right-hand perpendicular in XZ plane
  const right = { x: -fwd.z, z: fwd.x };

  let start = customStart ? clampToWorldBounds(customStart) : null;
  let vel = { vx: 0, vy: 0, vz: 0 };

  switch (scenario) {
    case CONTROLLED_SCENARIOS.CROSS_ROUTE: {
      if (!start) {
        start = clampToWorldBounds({
          x: pos.x + fwd.x * 22 - right.x * 16,
          y: pos.y,
          z: pos.z + fwd.z * 22 - right.z * 16,
        });
      }
      vel = { vx: right.x * speed, vy: 0, vz: right.z * speed };
      break;
    }
    case CONTROLLED_SCENARIOS.DESCEND_ABOVE: {
      if (!start) {
        start = clampToWorldBounds({
          x: pos.x + fwd.x * 22,
          y: pos.y + 10,
          z: pos.z + fwd.z * 22,
        });
      }
      vel = { vx: 0, vy: -Math.abs(speed * 0.5), vz: 0 };
      break;
    }
    case CONTROLLED_SCENARIOS.ASCEND_BELOW: {
      if (!start) {
        start = clampToWorldBounds({
          x: pos.x + fwd.x * 22,
          y: Math.max(WORLD_LIMITS.minY, pos.y - 8),
          z: pos.z + fwd.z * 22,
        });
      }
      vel = { vx: 0, vy: Math.abs(speed * 0.5), vz: 0 };
      break;
    }
    case CONTROLLED_SCENARIOS.HEAD_ON: {
      if (!start) {
        start = clampToWorldBounds({
          x: pos.x + fwd.x * 30,
          y: pos.y,
          z: pos.z + fwd.z * 30,
        });
      }
      vel = { vx: -fwd.x * speed, vy: 0, vz: -fwd.z * speed };
      break;
    }
    case CONTROLLED_SCENARIOS.PARALLEL: {
      if (!start) {
        start = clampToWorldBounds({
          x: pos.x + fwd.x * 4 + right.x * lateralOffset,
          y: pos.y,
          z: pos.z + fwd.z * 4 + right.z * lateralOffset,
        });
      }
      vel = { vx: fwd.x * speed, vy: 0, vz: fwd.z * speed };
      break;
    }
    case CONTROLLED_SCENARIOS.MOVE_AWAY: {
      if (!start) {
        start = clampToWorldBounds({
          x: pos.x + fwd.x * 8,
          y: pos.y,
          z: pos.z + fwd.z * 8,
        });
      }
      vel = { vx: fwd.x * speed, vy: 0, vz: fwd.z * speed };
      break;
    }
    case CONTROLLED_SCENARIOS.STATIONARY:
    default: {
      if (!start) {
        start = clampToWorldBounds({
          x: pos.x + fwd.x * 20,
          y: pos.y,
          z: pos.z + fwd.z * 20,
        });
      }
      vel = { vx: 0, vy: 0, vz: 0 };
      break;
    }
  }

  return { start, vel };
}

function createDebugLabelSprite(text) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
  ctx.fillRect(4, 8, 248, 48);
  ctx.strokeStyle = '#f43f5e';
  ctx.lineWidth = 2;
  ctx.strokeRect(4, 8, 248, 48);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 32);

  const tex = new THREE.CanvasTexture(canvas);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(9, 2.25, 1);
  sprite.position.set(0, 2.4, 0);
  return sprite;
}

/**
 * Create a controlled, deterministic dynamic obstacle with optional debug aids
 * (start marker, direction arrow, predicted 6s trajectory line, and ID/altitude label).
 */
export function createControlledObstacle({
  id,
  type = 'bird',
  scenario = CONTROLLED_SCENARIOS.CROSS_ROUTE,
  speed = 10,
  startPos,
  velocity,
  debugVisible = true,
}) {
  const visual = new THREE.Group();
  let leftWing = null;
  let rightWing = null;
  let uavModel = null;
  let flapPhase = 0;

  if (type === 'other_uav') {
    uavModel = createUAVModel({ accentColor: 0xf43f5e });
    visual.add(uavModel.mesh);
  } else {
    const body = new THREE.Mesh(birdBodyGeo, birdBodyMat);
    body.castShadow = true;
    visual.add(body);
    leftWing = new THREE.Mesh(birdWingGeo, birdWingMat);
    leftWing.position.set(0.08, 0.04, 0);
    rightWing = new THREE.Mesh(birdWingGeo, birdWingMat);
    rightWing.scale.x = -1;
    rightWing.position.set(-0.08, 0.04, 0);
    visual.add(leftWing, rightWing);
  }

  // Debug aids (placed in world space or attached; here trajectory & start ring stay in a separate debug group)
  const debugGroup = new THREE.Group();
  debugGroup.name = `ControlledDebug_${id}`;
  debugGroup.visible = debugVisible;

  const startRingGeo = new THREE.RingGeometry(0.9, 1.35, 18);
  startRingGeo.rotateX(-Math.PI / 2);
  const startRingMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e, side: THREE.DoubleSide, transparent: true, opacity: 0.75 });
  const startRing = new THREE.Mesh(startRingGeo, startRingMat);
  startRing.position.set(startPos.x, startPos.y, startPos.z);
  debugGroup.add(startRing);

  const velMag = Math.hypot(velocity.vx, velocity.vy, velocity.vz);
  if (velMag > 0.05) {
    const dir = new THREE.Vector3(velocity.vx / velMag, velocity.vy / velMag, velocity.vz / velMag);
    const arrow = new THREE.ArrowHelper(dir, new THREE.Vector3(startPos.x, startPos.y, startPos.z), Math.min(12, Math.max(4, velMag * 0.6)), 0xf43f5e, 1.4, 0.8);
    debugGroup.add(arrow);

    const endPos = clampToWorldBounds({
      x: startPos.x + velocity.vx * 6.0,
      y: startPos.y + velocity.vy * 6.0,
      z: startPos.z + velocity.vz * 6.0,
    });
    const lineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(startPos.x, startPos.y, startPos.z),
      new THREE.Vector3(endPos.x, endPos.y, endPos.z),
    ]);
    const lineMat = new THREE.LineBasicMaterial({ color: 0xfb7185, transparent: true, opacity: 0.7 });
    debugGroup.add(new THREE.Line(lineGeo, lineMat));
  }

  const labelSprite = createDebugLabelSprite(`${id} • y=${startPos.y.toFixed(0)}u`);
  if (labelSprite) {
    labelSprite.visible = debugVisible;
    visual.add(labelSprite);
  }

  const initPos = clampToWorldBounds(startPos);
  const curVel = { ...velocity };

  const obstacle = createDynamicObstacle({
    id,
    type,
    boundingRadius: type === 'other_uav' ? 1.5 : 1.15,
    visualGroup: visual,
    onUpdate(state, dtSec) {
      state.position.x += curVel.vx * dtSec;
      state.position.y += curVel.vy * dtSec;
      state.position.z += curVel.vz * dtSec;

      // Smooth boundary bounce without teleportation
      if (state.position.x <= WORLD_LIMITS.minX || state.position.x >= WORLD_LIMITS.maxX) {
        state.position.x = Math.max(WORLD_LIMITS.minX, Math.min(WORLD_LIMITS.maxX, state.position.x));
        curVel.vx = -curVel.vx;
      }
      if (state.position.y <= WORLD_LIMITS.minY || state.position.y >= WORLD_LIMITS.maxY) {
        state.position.y = Math.max(WORLD_LIMITS.minY, Math.min(WORLD_LIMITS.maxY, state.position.y));
        curVel.vy = -curVel.vy;
      }
      if (state.position.z <= WORLD_LIMITS.minZ || state.position.z >= WORLD_LIMITS.maxZ) {
        state.position.z = Math.max(WORLD_LIMITS.minZ, Math.min(WORLD_LIMITS.maxZ, state.position.z));
        curVel.vz = -curVel.vz;
      }

      state.velocity.vx = curVel.vx;
      state.velocity.vy = curVel.vy;
      state.velocity.vz = curVel.vz;

      if (Math.hypot(curVel.vx, curVel.vz) > 0.05) {
        state.yaw = Math.atan2(curVel.vx, curVel.vz);
      }

      if (uavModel) {
        uavModel.updatePropellers(dtSec, 1.0);
      } else if (leftWing && rightWing) {
        flapPhase += 11.0 * dtSec;
        const flap = Math.sin(flapPhase) * 0.55;
        leftWing.rotation.z = flap;
        rightWing.rotation.z = -flap;
      }
    },
    onReset(state) {
      state.position.x = initPos.x;
      state.position.y = initPos.y;
      state.position.z = initPos.z;
      curVel.vx = velocity.vx;
      curVel.vy = velocity.vy;
      curVel.vz = velocity.vz;
      state.velocity.vx = velocity.vx;
      state.velocity.vy = velocity.vy;
      state.velocity.vz = velocity.vz;
      state.yaw = Math.hypot(velocity.vx, velocity.vz) > 0.05 ? Math.atan2(velocity.vx, velocity.vz) : 0;
    },
  });

  obstacle.isControlled = true;
  obstacle.scenario = scenario;
  obstacle.speed = speed;
  obstacle.debugGroup = debugGroup;
  obstacle.setDebugVisible = (v) => {
    const vis = Boolean(v);
    debugGroup.visible = vis;
    if (labelSprite) labelSprite.visible = vis;
  };
  obstacle.disposeDebug = () => {
    debugGroup.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (obj.material.map) obj.material.map.dispose();
        obj.material.dispose();
      }
    });
    if (labelSprite) {
      if (labelSprite.material.map) labelSprite.material.map.dispose();
      labelSprite.material.dispose();
    }
  };
  obstacle.reset();

  return obstacle;
}
