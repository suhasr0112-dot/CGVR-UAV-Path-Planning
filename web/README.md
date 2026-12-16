# Autonomous UAV Path Planning and Navigation in a Dynamic 3D Urban Environment

An interactive Three.js + Vite 3D UAV simulation built on the 256×256 urban environment (139 buildings, roads, central lake, parks, vehicles, and pedestrians), featuring a 2.5D layered navigation grid, Dijkstra and A* pathfinding, 3D multi-directional Raycaster sensors, deterministic dynamic obstacles (birds and other UAVs), 3D CPA collision prediction, time-aware A* replanning, safe holding relocation, and emergency/violation handling.

## Setup & Execution

```bash
cd web
npm install        # Only if node_modules is not already present
npm run dev        # Starts Vite dev server on http://localhost:5173
npm run build      # Production bundle -> web/dist/
```

## Automated Validation Suites

Run from the repository root (`CGVR lab/`):

```bash
node web/src/validation/testNavigation.mjs
node web/src/validation/testPlanning.mjs
node web/src/validation/testFlight.mjs
node web/src/validation/testSensors.mjs
node web/src/validation/testAvoidance.mjs
node web/src/validation/testControlledAvoidance.mjs
node web/src/validation/testMetrics.mjs
node web/src/validation/finalBenchmarkSuite.mjs
```

## Key Features
- **3D Urban Environment:** 139 building footprints with podiums, textured facades, roofs, penthouses, solar panels, animated lake, 644 trees, 22 vehicles, and 36 pedestrians.
- **2.5D Navigation Grid:** Configurable `2u` (`81,920` nodes) and `4u` (`20,480` nodes) spacing across `[8, 14, 20, 26, 32] u` altitude layers with `1.5 u` horizontal/vertical safety margins and strict corner-cutting prevention.
- **Path Planning:** Identical-graph Dijkstra and A* with admissible 2.5D octile + vertical heuristic, 3D segment-vs-AABB edge validation, and collision-validated string-pulling smoothing.
- **3D Sensors & Dynamic Obstacles:** 9 directional `THREE.Raycaster` sensors (including `Forward-Up`, `Forward-Down`, `Upward`, and configurable `Downward`) with 500 ms retention / 300 ms clear hysteresis, plus both **Random Mode** and **Controlled Test Mode** (7 deterministic scenarios + 6 quick presets).
- **Dynamic Avoidance & Safety:** 3D CPA collision prediction (`6.0 s` horizon), time-aware A* replanning, safe holding-position relocation, and explicit `EMERGENCY_AVOIDANCE`, `EMERGENCY_NO_SAFE_PATH`, and `SAFETY_VIOLATION` (`FAILED`) states.

## Documentation
- [SYSTEM_ARCHITECTURE.md](./docs/SYSTEM_ARCHITECTURE.md)
- [ALGORITHMS.md](./docs/ALGORITHMS.md)
- [VALIDATION_RESULTS.md](./docs/VALIDATION_RESULTS.md)
- [USER_GUIDE.md](./docs/USER_GUIDE.md)
