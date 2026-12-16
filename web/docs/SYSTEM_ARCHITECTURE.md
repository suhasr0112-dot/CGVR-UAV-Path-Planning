# System Architecture

## Module Structure (`web/src/`)

| Layer | Modules | Responsibility |
|---|---|---|
| **Core** | `core/app.js`, `renderer.js`, `sceneManager.js`, `cameraController.js` | Three.js lifecycle, lighting, shadow map, OrbitControls, and simulation loop |
| **City** | `city/cityBuilder.js`, `cityMaterials.js`, `cityCollisionData.js`, `city/environment/*` | Procedural 139-building city, ground texture, street details, and decoupled AABB metadata |
| **Navigation** | `navigation/navigationConstraints.js`, `navigationNode.js`, `navigationGrid.js`, `navigationGraph.js` | Pure-JS 2.5D layered grid, spatial-hashed AABB filtering, and corner-safe neighbor graph |
| **Planning** | `planning/minHeap.js`, `dijkstra.js`, `astar.js`, `pathPlanner.js`, `pathSmoothing.js` | Pure-JS shortest-path solvers, 3D slab edge validation, and safe smoothing |
| **UAV** | `uav/uavModel.js`, `flightController.js`, `uavController.js`, `uavCamera.js` | Quadcopter 3D mesh, delta-time flight state machine (`IDLE..COMPLETED/FAILED`), and Follow/Cockpit cameras |
| **Sensors** | `sensors/raycastSensor.js`, `sensorSystem.js` | 9-ray 3D `THREE.Raycaster` suite, 1-draw-call `LineSegments` rays, and per-ID HUD hysteresis |
| **Obstacles** | `obstacles/dynamicObstacle.js`, `birdController.js`, `otherUavController.js`, `controlledObstacle.js`, `obstacleSpawner.js` | Seeded random birds/UAVs, 7 deterministic controlled scenarios, and geodesic sphere colliders |
| **Avoidance** | `avoidance/dynamicAvoidance.js`, `pathReplanner.js`, `safetyController.js` | 3D CPA prediction, time-aware A* replanning, safe hold search, and emergency/violation handling |
| **UI & Validation** | `ui/dashboard.js`, `simulationHUD.js`, `missionControls.js`, `visualizationControls.js`, `navigationVisualizer.js`, `validation/simulationMetrics.js` | Modular dashboard, live analytics, 3D visualizers, and automated validation scripts |

## Data Flow

1. `materials.csv` → `cityBuilder.js` → `cityCollisionData.js` (139 static AABBs).
2. `cityCollisionData.js` → `navigationGrid.js` → `navigationGraph.js`.
3. User/Preset Start & Destination → `pathPlanner.js` (`Dijkstra` / `A*`) → `pathSmoothing.js`.
4. `uavController.js` spawns UAV → `flightController.js` executes takeoff, cruise, arrival, and landing.
5. Every frame: `obstacleSpawner.update()` → `sensorSystem.update()` → `safetyController.update()` (10 Hz CPA prediction, time-aware replanning, safe hold relocation, or emergency/violation abort) → `uavController.update()`.
