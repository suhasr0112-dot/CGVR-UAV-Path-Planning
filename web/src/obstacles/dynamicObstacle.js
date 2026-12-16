import * as THREE from 'three';

/**
 * Deterministic seeded PRNG (Mulberry32) for repeatable obstacle scenarios.
 */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const sharedColliderMat = new THREE.MeshBasicMaterial({
  colorWrite: false,
  depthWrite: false,
});

/**
 * Base dynamic obstacle wrapper providing standard lifecycle, telemetry,
 * and an invisible low-poly bounding-sphere collider for fast raycasting.
 */
export function createDynamicObstacle({
  id,
  type,
  boundingRadius = 1.2,
  visualGroup,
  onUpdate,
  onReset,
}) {
  const root = new THREE.Group();
  root.name = `DynamicObstacle_${id}`;
  root.userData = {
    isDynamicObstacle: true,
    obstacleId: id,
    obstacleType: type,
  };

  if (visualGroup) {
    root.add(visualGroup);
  }

  // Geodesic icosahedron avoids polar seams/degenerate vertices for upward/downward raycasts
  const colliderGeo = new THREE.IcosahedronGeometry(boundingRadius, 1);
  const colliderMesh = new THREE.Mesh(colliderGeo, sharedColliderMat);
  colliderMesh.name = `ObstacleCollider_${id}`;
  colliderMesh.userData = {
    isDynamicObstacle: true,
    obstacleId: id,
    obstacleType: type,
  };
  root.add(colliderMesh);

  const state = {
    id,
    type,
    boundingRadius,
    active: true,
    position: { x: 0, y: 12, z: 0 },
    velocity: { vx: 0, vy: 0, vz: 0 },
    yaw: 0,
  };

  function syncTransform() {
    root.position.set(state.position.x, state.position.y, state.position.z);
    root.rotation.y = state.yaw;
  }

  return {
    id,
    type,
    boundingRadius,
    mesh: root,
    colliderMesh,
    get active() { return state.active; },
    set active(v) {
      state.active = v;
      root.visible = v;
    },
    get position() { return state.position; },
    get velocity() { return state.velocity; },
    get yaw() { return state.yaw; },
    update(dtSec, timeSec) {
      if (!state.active) return;
      if (onUpdate) {
        onUpdate(state, dtSec, timeSec);
      }
      syncTransform();
    },
    reset() {
      if (onReset) {
        onReset(state);
      }
      syncTransform();
    },
  };
}
