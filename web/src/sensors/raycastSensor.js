import * as THREE from 'three';

/**
 * Single directional Three.js Raycaster sensor with full 3D UAV orientation
 * (yaw, pitch, roll) and zero per-frame allocations.
 */
export function createRaycastSensor({
  id,
  label,
  localDir,
  localOffset = { x: 0, y: 0, z: 0 },
  maxRange = 28,
  enabled = true,
}) {
  const raycaster = new THREE.Raycaster();
  const normalizedLocalDir = new THREE.Vector3(localDir.x, localDir.y, localDir.z).normalize();
  const localOriginVec = new THREE.Vector3(localOffset.x, localOffset.y, localOffset.z);
  const worldOrigin = new THREE.Vector3();
  const worldDir = new THREE.Vector3();
  const uavEuler = new THREE.Euler(0, 0, 0, 'YXZ');

  let isEnabled = enabled;

  function sense({ position, yaw = 0, pitch = 0, roll = 0, rayTargets = [], obstacleMap = null, selfId = null }) {
    uavEuler.set(pitch, yaw, roll, 'YXZ');
    worldOrigin.copy(localOriginVec).applyEuler(uavEuler);
    worldOrigin.x += position.x;
    worldOrigin.y += position.y;
    worldOrigin.z += position.z;

    worldDir.copy(normalizedLocalDir).applyEuler(uavEuler).normalize();

    if (!isEnabled || rayTargets.length === 0) {
      return {
        id,
        label,
        enabled: isEnabled,
        maxRange,
        hit: false,
        distance: maxRange,
        horizontalDistance: null,
        relX: null,
        relY: null,
        relZ: null,
        relativeAltitude: null,
        obstacleId: null,
        obstacleType: null,
        velocity: null,
        hitPoint: null,
        worldOrigin: worldOrigin.clone(),
        worldDir: worldDir.clone(),
      };
    }

    raycaster.set(worldOrigin, worldDir);
    raycaster.near = 0.25;
    raycaster.far = maxRange;

    const hits = raycaster.intersectObjects(rayTargets, false);
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i];
      const ud = h.object.userData;
      if (!ud || ud.isDynamicObstacle !== true) continue;
      if (selfId !== null && ud.obstacleId === selfId) continue;

      const obs = obstacleMap ? obstacleMap.get(ud.obstacleId) : null;
      const targetPos = obs ? obs.position : h.point;
      const relX = targetPos.x - position.x;
      const relY = targetPos.y - position.y;
      const relZ = targetPos.z - position.z;
      const horizontalDistance = Math.hypot(relX, relZ);

      return {
        id,
        label,
        enabled: isEnabled,
        maxRange,
        hit: true,
        distance: h.distance,
        horizontalDistance,
        relX,
        relY,
        relZ,
        relativeAltitude: relY,
        obstacleId: ud.obstacleId,
        obstacleType: ud.obstacleType,
        velocity: obs ? { ...obs.velocity } : null,
        hitPoint: h.point.clone(),
        worldOrigin: worldOrigin.clone(),
        worldDir: worldDir.clone(),
      };
    }

    return {
      id,
      label,
      enabled: isEnabled,
      maxRange,
      hit: false,
      distance: maxRange,
      horizontalDistance: null,
      relX: null,
      relY: null,
      relZ: null,
      relativeAltitude: null,
      obstacleId: null,
      obstacleType: null,
      velocity: null,
      hitPoint: null,
      worldOrigin: worldOrigin.clone(),
      worldDir: worldDir.clone(),
    };
  }

  return {
    id,
    label,
    maxRange,
    get enabled() { return isEnabled; },
    setEnabled(v) { isEnabled = Boolean(v); },
    sense,
  };
}
