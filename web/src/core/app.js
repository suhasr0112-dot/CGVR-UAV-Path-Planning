import * as THREE from 'three';
import { createRenderer } from './renderer.js';
import { createSceneManager } from './sceneManager.js';
import { createCameraController } from './cameraController.js';
import { buildUrbanCity } from '../city/cityBuilder.js';
import { buildUrbanEnvironment } from '../city/environment/urbanEnvironment.js';
import { parseMaterialGrid } from '../city/cityMaterials.js';
import { extractCityCollisionData } from '../city/cityCollisionData.js';
import { buildNavigationGrid } from '../navigation/navigationGrid.js';
import { createNavigationGraph } from '../navigation/navigationGraph.js';
import { createNavigationVisualizer } from '../ui/navigationVisualizer.js';
import { planPath, compareAlgorithms } from '../planning/pathPlanner.js';
import { createUAVController } from '../uav/uavController.js';
import { createUAVCamera, UAV_CAMERA_MODES } from '../uav/uavCamera.js';
import { createObstacleSpawner } from '../obstacles/obstacleSpawner.js';
import { getReferencePose, CONTROLLED_SCENARIOS } from '../obstacles/controlledObstacle.js';
import { createSensorSystem } from '../sensors/sensorSystem.js';
import { createSafetyController } from '../avoidance/safetyController.js';

const DEFAULT_CITY_WIDTH = 256;
const DEFAULT_CITY_HEIGHT = 256;
const DEFAULT_CITY_SEED = 42;

export const MISSION_PRESETS = {
  parkToDowntown: {
    label: 'Park -> Downtown',
    start: { x: -48, z: 36, layer: 1 },
    dest: { x: 48, z: -42, layer: 2 },
  },
  southToNorth: {
    label: 'South -> North',
    start: { x: -16, z: 92, layer: 0 },
    dest: { x: 24, z: -88, layer: 1 },
  },
  westToEast: {
    label: 'West -> East',
    start: { x: -96, z: -12, layer: 2 },
    dest: { x: 92, z: 18, layer: 3 },
  },
};

/**
 * Main application bootstrap for the 3D Urban City + Navigation Grid (Milestone 2).
 */
export async function initApp({ canvasHost, onReady, onNavUpdate, onSelectionFeedback, onPathUpdate, onFlightUpdate, onSensorUpdate, onSafetyUpdate, onError }) {
  const { renderer, resize } = createRenderer(canvasHost);
  const { scene } = createSceneManager();
  const cameraController = createCameraController(renderer.domElement);
  const navVisualizer = createNavigationVisualizer(scene);
  const uavController = createUAVController(scene);
  const uavCamera = createUAVCamera(cameraController);
  const obstacleSpawner = createObstacleSpawner(scene, { seed: 1337 });
  const sensorSystem = createSensorSystem(scene);
  const safetyController = createSafetyController();
  let lastReplanCount = 0;

  function handleResize() {
    const { width, height } = resize();
    cameraController.updateAspect(width, height);
  }

  window.addEventListener('resize', handleResize);
  handleResize();

  let cityResult = null;
  let urbanEnv = null;
  let groundMesh = null;
  let materials = null;
  let collisionData = null;
  let navGrid = null;
  let navGraph = null;
  let animFrameId = null;
  let lastAnimTime = performance.now();

  const navState = {
    spacing: 2,
    selectedLayer: 0,      // Altitude layer index for new start/dest picks
    selectionMode: 'start', // 'start' | 'dest'
    startNode: null,
    destNode: null,
    algorithm: 'astar',     // 'astar' | 'dijkstra' | 'compare'
    smoothPath: false,
    lastPlanResult: null,
  };

  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  let pointerDownPos = null;

  function findNearestValidNode(targetX, targetZ, layer) {
    if (!navGrid) return null;
    const direct = navGrid.validateLocation(targetX, targetZ, layer);
    if (direct.valid) return direct.node;

    let best = null;
    let bestDist = Infinity;
    const { nodesPerLayer, nodes } = navGrid;
    const offset = layer * nodesPerLayer;
    for (let i = 0; i < nodesPerLayer; i++) {
      const n = nodes[offset + i];
      if (!n.valid || !n.canTakeoffLand) continue;
      const d = (n.x - targetX) * (n.x - targetX) + (n.z - targetZ) * (n.z - targetZ);
      if (d < bestDist) {
        bestDist = d;
        best = n;
      }
    }
    return best;
  }

  function rebuildNavigation(spacing = navState.spacing) {
    if (!collisionData || !materials) return null;
    navState.spacing = spacing;
    navGrid = buildNavigationGrid({
      collisionData,
      materials,
      constraints: { horizontalSpacing: spacing },
    });
    navGraph = createNavigationGraph(navGrid);
    navVisualizer.setNavigationGrid(navGrid);

    if (navState.startNode) {
      navState.startNode = findNearestValidNode(
        navState.startNode.x,
        navState.startNode.z,
        navState.startNode.layer
      );
      navVisualizer.setStartMarker(navState.startNode);
    }
    if (navState.destNode) {
      navState.destNode = findNearestValidNode(
        navState.destNode.x,
        navState.destNode.z,
        navState.destNode.layer
      );
      navVisualizer.setDestinationMarker(navState.destNode);
    }

    if (onNavUpdate) {
      onNavUpdate({
        navGrid,
        startNode: navState.startNode,
        destNode: navState.destNode,
      });
    }
    return navGrid;
  }

  function getGroundHit(clientX, clientY) {
    if (!groundMesh) return null;
    const rect = renderer.domElement.getBoundingClientRect();
    pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, cameraController.camera);
    const hits = raycaster.intersectObject(groundMesh, false);
    return hits.length > 0 ? hits[0].point : null;
  }

  renderer.domElement.addEventListener('pointerdown', (e) => {
    pointerDownPos = { x: e.clientX, y: e.clientY };
  });

  renderer.domElement.addEventListener('pointermove', (e) => {
    if (!navGrid) return;
    const pt = getGroundHit(e.clientX, e.clientY);
    if (!pt) {
      navVisualizer.clearHover();
      return;
    }
    const res = navGrid.validateLocation(pt.x, pt.z, navState.selectedLayer);
    const altY = navGrid.constraints.altitudeLayers[navState.selectedLayer];
    navVisualizer.setHoverResult(res, altY);
  });

  renderer.domElement.addEventListener('pointerleave', () => {
    navVisualizer.clearHover();
  });

  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!pointerDownPos || !navGrid || e.button !== 0) return;
    const moved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
    pointerDownPos = null;
    if (moved > 5) return;

    const pt = getGroundHit(e.clientX, e.clientY);
    if (!pt) return;

    const res = navGrid.validateLocation(pt.x, pt.z, navState.selectedLayer);
    if (!res.valid) {
      if (onSelectionFeedback) {
        onSelectionFeedback({ accepted: false, message: res.reason });
      }
      return;
    }

    if (navState.selectionMode === 'start') {
      navState.startNode = res.node;
      navVisualizer.setStartMarker(res.node);
    } else {
      navState.destNode = res.node;
      navVisualizer.setDestinationMarker(res.node);
    }

    if (onSelectionFeedback) {
      const label = navState.selectionMode === 'start' ? 'Start' : 'Destination';
      onSelectionFeedback({
        accepted: true,
        message: `${label} set at (${res.node.x.toFixed(0)}, ${res.node.y}u, ${res.node.z.toFixed(0)})`,
      });
    }
    if (onNavUpdate) {
      onNavUpdate({
        navGrid,
        startNode: navState.startNode,
        destNode: navState.destNode,
      });
    }
  });

  function applyPresetMission(presetKey) {
    const preset = MISSION_PRESETS[presetKey];
    if (!preset || !navGrid) return;
    navState.startNode = findNearestValidNode(preset.start.x, preset.start.z, preset.start.layer);
    navState.destNode = findNearestValidNode(preset.dest.x, preset.dest.z, preset.dest.layer);
    navVisualizer.setStartMarker(navState.startNode);
    navVisualizer.setDestinationMarker(navState.destNode);

    if (onSelectionFeedback) {
      onSelectionFeedback({
        accepted: true,
        message: `Loaded preset: ${preset.label}`,
      });
    }
    if (onNavUpdate) {
      onNavUpdate({
        navGrid,
        startNode: navState.startNode,
        destNode: navState.destNode,
      });
    }
  }

  function animate(now) {
    animFrameId = requestAnimationFrame(animate);
    const dtSec = Math.min(0.1, Math.max(0, (now - lastAnimTime) * 0.001));
    lastAnimTime = now;
    const timeSec = now * 0.001;

    if (cityResult) cityResult.updateWater(timeSec);
    if (urbanEnv) urbanEnv.update(timeSec);

    obstacleSpawner.update(dtSec, timeSec);
    const preTelemetry = uavController.getTelemetry();
    const obstacles = obstacleSpawner.getObstacles();
    const sensorSummary = sensorSystem.update({
      telemetry: preTelemetry,
      isSpawned: uavController.isSpawned(),
      rayTargets: obstacleSpawner.getRayTargets(),
      obstacles,
      nowMs: now,
    });

    const safetyStatus = safetyController.update({
      dtSec,
      flightController: uavController.flight,
      navGraph,
      destNode: navState.destNode,
      obstacles,
      sensorSummary,
    });

    if (safetyStatus.replanningCount !== lastReplanCount) {
      lastReplanCount = safetyStatus.replanningCount;
      if (safetyStatus.isAlternativeRoute) {
        navVisualizer.setAlternativePath(uavController.flight.getWaypoints());
      }
    }
    navVisualizer.updateSafetyZones(obstacles, safetyStatus.predictions);

    const telemetry = uavController.update(dtSec);

    if (onFlightUpdate) {
      onFlightUpdate(telemetry, uavController.isSpawned(), dtSec);
    }
    if (onSensorUpdate) {
      onSensorUpdate(sensorSummary, obstacles);
    }
    if (onSafetyUpdate) {
      onSafetyUpdate(safetyStatus, telemetry);
    }

    if (uavCamera.getMode() === UAV_CAMERA_MODES.FREE) {
      cameraController.update();
    } else {
      uavCamera.update(telemetry, uavController.isSpawned());
    }
    renderer.render(scene, cameraController.camera);
  }

  animFrameId = requestAnimationFrame(animate);

  try {
    const width = DEFAULT_CITY_WIDTH;
    const height = DEFAULT_CITY_HEIGHT;
    const seed = DEFAULT_CITY_SEED;

    const matResp = await fetch('/simulation_data/materials.csv');
    if (!matResp.ok) {
      throw new Error(`Failed to load materials.csv (HTTP ${matResp.status})`);
    }
    materials = parseMaterialGrid(await matResp.text(), width, height);

    cityResult = buildUrbanCity({ scene, materials, width, height, seed });

    const groundGeo = new THREE.PlaneGeometry(width, height, width - 1, height - 1);
    groundGeo.rotateX(-Math.PI / 2);
    const groundMat = new THREE.MeshLambertMaterial({
      map: cityResult.realisticGroundTexture,
      side: THREE.DoubleSide,
    });
    groundMesh = new THREE.Mesh(groundGeo, groundMat);
    groundMesh.name = 'CityGroundMesh';
    groundMesh.receiveShadow = true;
    scene.add(groundMesh);

    urbanEnv = buildUrbanEnvironment({ scene, materials, width, height, seed });
    collisionData = extractCityCollisionData(cityResult.buildings, width, height);

    rebuildNavigation(navState.spacing);
    applyPresetMission('parkToDowntown');
    obstacleSpawner.spawnBirds(6);
    obstacleSpawner.spawnOtherUAVs(3);

    const summary = {
      width,
      height,
      seed,
      ...cityResult.stats,
      ...urbanEnv.stats,
      maxBuildingHeight: collisionData.maxBuildingHeight,
    };

    window.__uavNavDebug = {
      getStats: () => summary,
      getCollisionData: () => collisionData,
      getNavGridStats: () => ({
        spacing: navGrid.constraints.horizontalSpacing,
        gridCols: navGrid.gridCols,
        gridRows: navGrid.gridRows,
        layerCount: navGrid.layerCount,
        totalNodes: navGrid.totalNodes,
        validCount: navGrid.validCount,
        blockedCount: navGrid.blockedCount,
        buildTimeMs: navGrid.buildTimeMs,
        layerStats: navGrid.layerStats,
      }),
      validateLocation: (x, z, layer) => navGrid.validateLocation(x, z, layer),
      setSpacing: (s) => rebuildNavigation(s),
      calculatePath: (algo, smooth) => calculatePath(algo, smooth),
      getLastPlanResult: () => navState.lastPlanResult,
      spawnUAV: () => spawnUAVOnActiveRoute(),
      startMission: () => uavController.start(),
      pauseMission: () => uavController.pause(),
      resumeMission: () => uavController.resume(),
      resetMission: () => uavController.reset(),
      getUAVTelemetry: () => uavController.getTelemetry(),
      getObstacles: () => obstacleSpawner.getObstacles(),
      spawnBirds: (n) => obstacleSpawner.spawnBirds(n),
      spawnOtherUAVs: (n) => obstacleSpawner.spawnOtherUAVs(n),
      clearObstacles: () => obstacleSpawner.clear(),
      getSafetyStatus: () => safetyController.getStatus(),
    };

    if (onReady) onReady(summary);
  } catch (err) {
    console.error(err);
    if (onError) onError(err);
  }

  function getActiveWaypoints() {
    const lp = navState.lastPlanResult;
    if (!lp || !lp.success) return null;
    const res = lp.mode === 'compare' ? lp.astar : lp.result;
    if (!res || !res.success) return null;
    return res.smoothedPath || res.rawPath;
  }

  function spawnUAVOnActiveRoute() {
    const wps = getActiveWaypoints();
    if (!wps) {
      return { valid: false, reason: 'Calculate a valid path before spawning the UAV' };
    }
    safetyController.reset();
    lastReplanCount = 0;
    navVisualizer.setAlternativePath(null);
    const res = uavController.spawnAtRoute(wps, navGrid);
    if (onFlightUpdate) {
      onFlightUpdate(uavController.getTelemetry(), uavController.isSpawned());
    }
    return res;
  }

  function clearPath() {
    safetyController.reset();
    lastReplanCount = 0;
    uavController.despawn();
    uavCamera.setMode(UAV_CAMERA_MODES.FREE);
    navState.lastPlanResult = null;
    navVisualizer.clearPaths();
    if (onPathUpdate) onPathUpdate(null);
    if (onFlightUpdate) onFlightUpdate(uavController.getTelemetry(), false);
  }

  function calculatePath(algorithmOverride = navState.algorithm, smoothOverride = navState.smoothPath) {
    if (!navGraph || !navState.startNode || !navState.destNode) {
      const errRes = {
        mode: algorithmOverride,
        success: false,
        reason: 'Select both Start and Destination before calculating a path',
      };
      if (onPathUpdate) onPathUpdate(errRes);
      return errRes;
    }

    if (algorithmOverride === 'compare') {
      const cmp = compareAlgorithms({
        startNode: navState.startNode,
        destNode: navState.destNode,
        navGraph,
        smooth: smoothOverride,
      });
      navVisualizer.setPaths({
        dijkstraPath: cmp.dijkstra.success ? cmp.dijkstra.rawPath : null,
        astarPath: cmp.astar.success ? cmp.astar.rawPath : null,
        smoothedPath: smoothOverride && cmp.astar.success ? cmp.astar.smoothedPath : null,
        exploredIndices: cmp.astar.exploredIndices,
      });
      const out = { mode: 'compare', ...cmp, success: cmp.dijkstra.success || cmp.astar.success };
      navState.lastPlanResult = out;
      if (onPathUpdate) onPathUpdate(out);
      return out;
    }

    const res = planPath({
      startNode: navState.startNode,
      destNode: navState.destNode,
      algorithm: algorithmOverride,
      navGraph,
      smooth: smoothOverride,
    });

    navVisualizer.setPaths({
      dijkstraPath: algorithmOverride === 'dijkstra' && res.success ? res.rawPath : null,
      astarPath: algorithmOverride === 'astar' && res.success ? res.rawPath : null,
      smoothedPath: smoothOverride && res.success ? res.smoothedPath : null,
      exploredIndices: res.exploredIndices,
    });

    const out = { mode: algorithmOverride, result: res, success: res.success, reason: res.reason };
    navState.lastPlanResult = out;
    if (onPathUpdate) onPathUpdate(out);
    return out;
  }

  function getObstacleReferencePose() {
    return getReferencePose({
      telemetry: uavController.getTelemetry(),
      waypoints: getActiveWaypoints(),
    });
  }

  function switchObstacleMode(mode) {
    obstacleSpawner.setMode(mode);
    safetyController.reset();
    navVisualizer.setAlternativePath(null);
    if (mode === 'random') {
      obstacleSpawner.spawnBirds(6);
      obstacleSpawner.spawnOtherUAVs(3);
    }
    sensorSystem.update({
      telemetry: uavController.getTelemetry(),
      isSpawned: uavController.isSpawned(),
      rayTargets: obstacleSpawner.getRayTargets(),
      obstacles: obstacleSpawner.getObstacles(),
      nowMs: performance.now(),
    });
  }

  function spawnControlledPreset(presetKey) {
    const refPose = getObstacleReferencePose();
    obstacleSpawner.resetControlledObstacles();

    if (presetKey === 'birdCross') {
      obstacleSpawner.spawnControlledObstacle({ type: 'bird', scenario: CONTROLLED_SCENARIOS.CROSS_ROUTE, speed: 10, refPose });
    } else if (presetKey === 'birdDescend') {
      obstacleSpawner.spawnControlledObstacle({ type: 'bird', scenario: CONTROLLED_SCENARIOS.DESCEND_ABOVE, speed: 10, refPose });
    } else if (presetKey === 'uavHeadOn') {
      obstacleSpawner.spawnControlledObstacle({ type: 'other_uav', scenario: CONTROLLED_SCENARIOS.HEAD_ON, speed: 12, refPose });
    } else if (presetKey === 'parallelSafe') {
      obstacleSpawner.spawnControlledObstacle({ type: 'other_uav', scenario: CONTROLLED_SCENARIOS.PARALLEL, speed: 14, refPose, lateralOffset: 10 });
    } else if (presetKey === 'moveAway') {
      obstacleSpawner.spawnControlledObstacle({ type: 'bird', scenario: CONTROLLED_SCENARIOS.MOVE_AWAY, speed: 22, refPose });
    } else if (presetKey === 'multiConverge') {
      obstacleSpawner.spawnControlledObstacle({ type: 'bird', scenario: CONTROLLED_SCENARIOS.CROSS_ROUTE, speed: 10, refPose });
      obstacleSpawner.spawnControlledObstacle({ type: 'other_uav', scenario: CONTROLLED_SCENARIOS.DESCEND_ABOVE, speed: 10, refPose });
    }
    return obstacleSpawner.getControlledObstacles();
  }

  return {
    scene,
    renderer,
    cameraController,
    navVisualizer,
    uavController,
    uavCamera,
    obstacleSpawner,
    sensorSystem,
    safetyController,
    spawnUAVOnActiveRoute,
    getObstacleReferencePose,
    switchObstacleMode,
    spawnControlledPreset,
    setSelectionMode(mode) {
      navState.selectionMode = mode;
    },
    setSelectedLayer(layerIdx) {
      navState.selectedLayer = layerIdx;
    },
    setSpacing(spacing) {
      clearPath();
      rebuildNavigation(spacing);
    },
    setAlgorithm(algo) {
      navState.algorithm = algo;
    },
    getAlgorithm: () => navState.algorithm,
    setSmoothPath(smooth) {
      navState.smoothPath = smooth;
    },
    calculatePath,
    clearPath,
    applyPresetMission,
    clearMarkers() {
      clearPath();
      navState.startNode = null;
      navState.destNode = null;
      navVisualizer.setStartMarker(null);
      navVisualizer.setDestinationMarker(null);
      if (onNavUpdate) onNavUpdate({ navGrid, startNode: null, destNode: null });
    },
    dispose() {
      if (animFrameId !== null) cancelAnimationFrame(animFrameId);
      window.removeEventListener('resize', handleResize);
      renderer.dispose();
    },
  };
}
