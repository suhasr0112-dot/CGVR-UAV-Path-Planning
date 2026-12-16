import * as THREE from 'three';
import { createRaycastSensor } from './raycastSensor.js';

const ANGLE_28 = (28 * Math.PI) / 180;
const PITCH_25 = (25 * Math.PI) / 180;

export const DEFAULT_SENSOR_CONFIGS = [
  // Horizontal & angled forward sensors
  { id: 'forward',       label: 'Forward',       localDir: { x: 0, y: 0, z: 1 },                                   localOffset: { x: 0, y: 0, z: 0.6 }, maxRange: 30, enabled: true },
  { id: 'forward_left',  label: 'Forward-Left',  localDir: { x: Math.sin(ANGLE_28), y: 0, z: Math.cos(ANGLE_28) },  localOffset: { x: 0.2, y: 0, z: 0.5 }, maxRange: 26, enabled: true },
  { id: 'forward_right', label: 'Forward-Right', localDir: { x: -Math.sin(ANGLE_28), y: 0, z: Math.cos(ANGLE_28) }, localOffset: { x: -0.2, y: 0, z: 0.5 }, maxRange: 26, enabled: true },
  { id: 'left',          label: 'Left',          localDir: { x: 1, y: 0, z: 0 },                                   localOffset: { x: 0.4, y: 0, z: 0 }, maxRange: 20, enabled: true },
  { id: 'right',         label: 'Right',         localDir: { x: -1, y: 0, z: 0 },                                  localOffset: { x: -0.4, y: 0, z: 0 }, maxRange: 20, enabled: true },
  // 3D vertical & pitched sensors
  { id: 'forward_up',    label: 'Forward-Up',    localDir: { x: 0, y: Math.sin(PITCH_25), z: Math.cos(PITCH_25) },  localOffset: { x: 0, y: 0.15, z: 0.5 }, maxRange: 28, enabled: true },
  { id: 'forward_down',  label: 'Forward-Down',  localDir: { x: 0, y: -Math.sin(PITCH_25), z: Math.cos(PITCH_25) }, localOffset: { x: 0, y: -0.1, z: 0.5 }, maxRange: 28, enabled: true },
  { id: 'upward',        label: 'Upward',        localDir: { x: 0, y: 1, z: 0 },                                   localOffset: { x: 0, y: 0.25, z: 0 }, maxRange: 18, enabled: true },
  { id: 'downward',      label: 'Downward',      localDir: { x: 0, y: -1, z: 0 },                                  localOffset: { x: 0, y: -0.2, z: 0 }, maxRange: 16, enabled: false },
];

/**
 * 3D multi-directional UAV sensor suite with 1-draw-call LineSegments ray visualization.
 */
export function createSensorSystem(
  scene,
  { configs = DEFAULT_SENSOR_CONFIGS, selfId = 'primary-uav', retentionMs = 500, clearConfirmMs = 300 } = {}
) {
  const sensors = configs.map((cfg) => createRaycastSensor(cfg));

  let masterEnabled = true;
  let showRays = true;
  let showVerticalRays = true;

  // Per-obstacle persistence & HUD hysteresis state (kept separate from raw raycasts)
  const trackedObstacles = new Map();
  let lastClearStartMs = null;

  // Single LineSegments buffer for all sensor rays (2 vertices per sensor)
  const vertexCount = sensors.length * 2;
  const positions = new Float32Array(vertexCount * 3);
  const colors = new Float32Array(vertexCount * 3);
  const rayGeo = new THREE.BufferGeometry();
  rayGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  rayGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const rayMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.85,
  });
  const rayLines = new THREE.LineSegments(rayGeo, rayMat);
  rayLines.name = 'UAVSensorRays';
  rayLines.frustumCulled = false;
  rayLines.visible = false;
  scene.add(rayLines);

  const verticalIds = new Set(['forward_up', 'forward_down', 'upward', 'downward']);

  function update({ telemetry, isSpawned, rayTargets = [], obstacles = [], nowMs = performance.now() }) {
    if (!isSpawned || !masterEnabled) {
      rayLines.visible = false;
      trackedObstacles.clear();
      lastClearStartMs = null;
      return {
        enabled: masterEnabled,
        status: masterEnabled ? 'STANDBY' : 'DISABLED',
        hudStatus: masterEnabled ? 'STANDBY' : 'DISABLED',
        detectedCount: 0,
        retainedCount: 0,
        closestDistance: null,
        closestHorizDistance: null,
        closestRelAltitude: null,
        closestType: null,
        closestSensor: null,
        closestObstacleId: null,
        displayDetection: null,
        trackedObstacles: [],
        detections: [],
        readings: [],
      };
    }

    const obstacleMap = new Map();
    for (let i = 0; i < obstacles.length; i++) {
      obstacleMap.set(obstacles[i].id, obstacles[i]);
    }

    const readings = [];
    const detections = [];
    const detectedIds = new Set();
    let closest = null;

    for (let i = 0; i < sensors.length; i++) {
      const r = sensors[i].sense({
        position: telemetry.position,
        yaw: telemetry.yaw || 0,
        pitch: telemetry.pitch || 0,
        roll: telemetry.roll || 0,
        rayTargets,
        obstacleMap,
        selfId,
      });
      readings.push(r);

      if (r.hit) {
        detectedIds.add(r.obstacleId);
        detections.push({
          obstacleId: r.obstacleId,
          obstacleType: r.obstacleType,
          relX: r.relX,
          relY: r.relY,
          relZ: r.relZ,
          horizontalDistance: r.horizontalDistance,
          distance: r.distance,
          relativeAltitude: r.relativeAltitude,
          sensor: r.label,
          velocity: r.velocity,
        });
        if (!closest || r.distance < closest.distance) {
          closest = r;
        }
      }

      const drawRay = r.enabled && (showVerticalRays || !verticalIds.has(r.id));
      const v0 = i * 6;
      const v1 = v0 + 3;
      if (drawRay) {
        const len = r.hit ? r.distance : r.maxRange;
        positions[v0] = r.worldOrigin.x;
        positions[v0 + 1] = r.worldOrigin.y;
        positions[v0 + 2] = r.worldOrigin.z;
        positions[v1] = r.worldOrigin.x + r.worldDir.x * len;
        positions[v1 + 1] = r.worldOrigin.y + r.worldDir.y * len;
        positions[v1 + 2] = r.worldOrigin.z + r.worldDir.z * len;

        const cr = r.hit ? 1.0 : 0.08;
        const cg = r.hit ? 0.18 : 0.52;
        const cb = r.hit ? 0.18 : 0.65;
        colors[v0] = cr; colors[v0 + 1] = cg; colors[v0 + 2] = cb;
        colors[v1] = cr; colors[v1 + 1] = cg; colors[v1 + 2] = cb;
      } else {
        positions[v0] = positions[v1] = 0;
        positions[v0 + 1] = positions[v1 + 1] = -100;
        positions[v0 + 2] = positions[v1 + 2] = 0;
      }
    }

    rayGeo.attributes.position.needsUpdate = true;
    rayGeo.attributes.color.needsUpdate = true;
    rayLines.visible = showRays;

    // --- Persistence & Hysteresis (per obstacle ID) ---
    // 1. Update live hits (do not reset retention countdown while still detected;
    //    retention begins only once the obstacle stops being hit).
    const liveBestById = new Map();
    for (let i = 0; i < detections.length; i++) {
      const d = detections[i];
      const existing = liveBestById.get(d.obstacleId);
      if (!existing || d.distance < existing.distance) {
        liveBestById.set(d.obstacleId, d);
      }
    }

    for (const [obsId, det] of liveBestById.entries()) {
      const prev = trackedObstacles.get(obsId);
      trackedObstacles.set(obsId, {
        ...det,
        isLive: true,
        firstSeenMs: prev ? prev.firstSeenMs : nowMs,
        lastSeenMs: nowMs,
      });
    }

    // 2. Clean up removed obstacles immediately; mark non-hit active obstacles as retained
    let latestRetained = null;
    for (const [obsId, entry] of trackedObstacles.entries()) {
      if (!obstacleMap.has(obsId)) {
        trackedObstacles.delete(obsId);
        continue;
      }
      if (!liveBestById.has(obsId)) {
        entry.isLive = false;
        if (nowMs - entry.lastSeenMs > retentionMs) {
          trackedObstacles.delete(obsId);
          continue;
        }
        if (!latestRetained || entry.lastSeenMs > latestRetained.lastSeenMs) {
          latestRetained = entry;
        }
      }
    }

    // 3. Clear confirmation hysteresis
    if (detectedIds.size > 0) {
      lastClearStartMs = null;
    } else if (lastClearStartMs === null) {
      lastClearStartMs = nowMs;
    }

    let hudStatus = 'CLEAR';
    if (detectedIds.size > 0) {
      hudStatus = 'OBSTACLE DETECTED';
    } else if (trackedObstacles.size > 0 || (lastClearStartMs !== null && nowMs - lastClearStartMs < clearConfirmMs)) {
      hudStatus = 'RECENTLY DETECTED';
    }

    const displayDetection = closest
      ? {
          obstacleId: closest.obstacleId,
          obstacleType: closest.obstacleType,
          distance: closest.distance,
          horizontalDistance: closest.horizontalDistance,
          relativeAltitude: closest.relativeAltitude,
          sensor: closest.label,
          isLive: true,
        }
      : latestRetained
        ? {
            obstacleId: latestRetained.obstacleId,
            obstacleType: latestRetained.obstacleType,
            distance: latestRetained.distance,
            horizontalDistance: latestRetained.horizontalDistance,
            relativeAltitude: latestRetained.relativeAltitude,
            sensor: latestRetained.sensor,
            isLive: false,
            ageMs: nowMs - latestRetained.lastSeenMs,
          }
        : null;

    return {
      enabled: masterEnabled,
      status: detectedIds.size > 0 ? 'OBSTACLE DETECTED' : 'CLEAR',
      hudStatus,
      detectedCount: detectedIds.size,
      retainedCount: trackedObstacles.size,
      closestDistance: closest ? closest.distance : null,
      closestHorizDistance: closest ? closest.horizontalDistance : null,
      closestRelAltitude: closest ? closest.relativeAltitude : null,
      closestType: closest ? closest.obstacleType : null,
      closestSensor: closest ? closest.label : null,
      closestObstacleId: closest ? closest.obstacleId : null,
      displayDetection,
      trackedObstacles: Array.from(trackedObstacles.values()),
      detections,
      readings,
    };
  }

  return {
    sensors,
    setEnabled(v) {
      masterEnabled = Boolean(v);
      if (!masterEnabled) rayLines.visible = false;
    },
    isEnabled: () => masterEnabled,
    setShowRays(v) {
      showRays = Boolean(v);
      if (!showRays) rayLines.visible = false;
    },
    setShowVerticalRays(v) {
      showVerticalRays = Boolean(v);
    },
    setSensorDirectionEnabled(id, v) {
      const s = sensors.find((x) => x.id === id);
      if (s) s.setEnabled(v);
    },
    update,
  };
}
