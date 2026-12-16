# Repository Cleanup Audit — CGVR UAV Path Planning & Navigation

**Status:** Audit Only — **No files have been deleted, moved, renamed, or modified.**  
**Active Application:** `web/` (Vite dev server at `http://localhost:5173`, production bundle in `web/dist/`).

---

## 1. Classification Summary

| Category | Count / Scope | Action |
|---|---|---|
| **MUST PRESERVE** | Active `web/` UAV app, `simulation_data/materials.csv`, `web/docs/`, `web/README.md`, `AGENTS.md` | Keep untouched |
| **SAFE TO DELETE** | Unreferenced legacy `web/src/` thermal/old-city files, root compiled `*.exe` binaries, `build/` | Safe to remove when approved |
| **ARCHIVE** | Legacy PAGP C++ backend (`src/`, `include/`), `*.bat`, `results/`, `simulation_data/frames/`, `report-generated*`, `docs/`, `scripts/`, `visualization/`, root `README.md` | Archive externally (or remove after confirming PAGP original is backed up separately) |
| **NEEDS FURTHER INVESTIGATION** | `web/vite.config.js` line 29 (`/benchmark_data` mount) | Remove unused mount line only when `results/benchmarks/` is removed |

---

## 2. Complete Candidate Inventory & Evidence

### A. MUST PRESERVE (Active UAV Application & Shared Assets)

| Path | Evidence & Role |
|---|---|
| `simulation_data/materials.csv` | **CRITICAL:** Fetched at runtime by `web/src/core/app.js:307` (`fetch('/simulation_data/materials.csv')`) via `web/vite.config.js:28`, and read by `testNavigation.mjs`, `testPlanning.mjs`, `testFlight.mjs`, `testAvoidance.mjs`, `finalBenchmarkSuite.mjs`. Deleting breaks the entire city and all city tests. |
| `web/index.html`, `web/package.json`, `web/package-lock.json`, `web/node_modules/`, `web/vite.config.js` | Active Vite + Three.js application entry, dependencies (`three ^0.170.0`, `vite ^6.0.0`), and `/simulation_data` static server. |
| `web/src/main.js`, `web/src/style.css` | Active frontend bootstrap and dashboard styles. |
| `web/src/core/*` | `app.js`, `renderer.js`, `sceneManager.js`, `cameraController.js` — active Three.js loop & scene. |
| `web/src/city/*` | `cityBuilder.js`, `cityMaterials.js`, `cityCollisionData.js`, `environment/*` (8 modules) — active 139-building city & street details. |
| `web/src/navigation/*` | `navigationConstraints.js`, `navigationNode.js`, `navigationGrid.js`, `navigationGraph.js` — active 2.5D navigation graph. |
| `web/src/planning/*` | `minHeap.js`, `dijkstra.js`, `astar.js`, `pathPlanner.js`, `pathSmoothing.js` — active pathfinding & smoothing. |
| `web/src/uav/*` | `uavModel.js`, `flightController.js`, `uavController.js`, `uavCamera.js` — active quadcopter & flight state machine. |
| `web/src/sensors/*` | `raycastSensor.js`, `sensorSystem.js` — active 9-ray 3D Raycaster sensor suite. |
| `web/src/obstacles/*` | `dynamicObstacle.js`, `birdController.js`, `otherUavController.js`, `controlledObstacle.js`, `obstacleSpawner.js` — active random & controlled obstacles. |
| `web/src/avoidance/*` | `dynamicAvoidance.js`, `pathReplanner.js`, `safetyController.js` — active CPA prediction, time-aware replanning, safe hold, emergency/violation states. |
| `web/src/ui/*` | `dashboard.js`, `simulationHUD.js`, `missionControls.js`, `visualizationControls.js`, `navigationVisualizer.js` — active modular dashboard & 3D visualizers. |
| `web/src/validation/*` | `simulationMetrics.js`, `testNavigation.mjs`, `testPlanning.mjs`, `testFlight.mjs`, `testSensors.mjs`, `testAvoidance.mjs`, `testControlledAvoidance.mjs`, `testMetrics.mjs`, `finalBenchmarkSuite.mjs`. |
| `web/README.md`, `web/docs/*` | `SYSTEM_ARCHITECTURE.md`, `ALGORITHMS.md`, `VALIDATION_RESULTS.md`, `USER_GUIDE.md` — Milestone 8 documentation. |
| `AGENTS.md`, `.gitignore`, `.gitattributes`, `.git/` | Workspace rules and Git repository metadata. |

---

### B. SAFE TO DELETE (Unreferenced Legacy Frontend Duplicates & Build Binaries)

| Candidate | Evidence | Dependency / Risk Notes |
|---|---|---|
| `web/src/thermalMapper.js` | Zero imports in `web/index.html`, `main.js`, `core/*`, or any active module. | None. |
| `web/src/analytics.js` | Zero imports in active app. Imports `./explorer.js` internally. | Delete together with `explorer.js`. |
| `web/src/explorer.js` | Zero imports in active app (`gridToWorld`/`worldToGrid` were ported to `city/cityCollisionData.js`). | Imported only by `web/src/analytics.js`. |
| `web/src/performance.js` | Zero imports in active app; fetched `/benchmark_data/benchmark_results.csv` for old OpenMP tab. | None. |
| `web/src/mpiPerformance.js` | Zero imports in active app; fetched `/benchmark_data/mpi_benchmarks.json` for old MPI tab. | None. |
| `web/src/cityBuilder.js` | Superseded by `web/src/city/cityBuilder.js` (imported by `core/app.js:5`). Zero imports of root `web/src/cityBuilder.js`. | None. |
| `web/src/environment/` (8 files) | Superseded by `web/src/city/environment/*` (imported by `core/app.js:6`). Zero imports of `web/src/environment/`. | None. |
| `*.exe` (`benchmark.exe`, `compare_omp.exe`, `export_frames.exe`, `serial_sim.exe`, `tests_serial.exe`), `build/` | Compiled PAGP C++ binaries and object files. Zero references from `web/`. | Reproducible from `src/` + `*.bat` if ever needed. |

---

### C. ARCHIVE (Legacy PAGP Thermal Simulation & Reports)

| Candidate | Evidence | Dependency / Risk Notes |
|---|---|---|
| `simulation_data/frames/` (21 CSVs), `simulation_data/temperature_final.csv`, `simulation_data/metadata.json` | Zero references in `web/src/` or `web/src/validation/`. Only `simulation_data/materials.csv` is loaded. | **Risk:** Do NOT delete `simulation_data/` as a whole directory — only archive/remove `frames/`, `temperature_final.csv`, `metadata.json`, keeping `simulation_data/materials.csv` intact! |
| `src/`, `include/`, `build.bat`, `build_mpi.bat`, `run_all.bat`, `run_mpi.bat` | Legacy C++17 / OpenMP / MS-MPI thermal diffusion solver. Zero references from `web/`. | Keep archived until user confirms original PAGP copy is safely backed up separately. |
| `results/` (`csv/`, `benchmarks/`, `plots/`) | Legacy thermal outputs & OpenMP/MPI benchmarks. | `web/vite.config.js:29` still mounts `/benchmark_data` → `../results/benchmarks`, though nothing in `web/src/` fetches `/benchmark_data`. |
| `scripts/`, `visualization/`, `docs/`, `report-generated/`, `report-generated.zip`, root `README.md` | Legacy PAGP Python scripts, Matplotlib visualizations, and LaTeX report. Zero references from `web/`. | Archive before removing from this UAV repo. |

---

### D. NEEDS FURTHER INVESTIGATION

| Item | Reason |
|---|---|
| `web/vite.config.js` line 29 (`serveStaticDir('/benchmark_data', ...)`) | Harmless while `results/benchmarks` exists, and unused by the UAV frontend. Should be removed from `web/vite.config.js` at the same time `results/` is archived/deleted so Vite doesn't point to a nonexistent directory. |

---

## 3. Recommended Deletion / Cleanup Order (When Approved)

1. **Step 1 — Legacy `web/src/` duplicates & thermal JS:** Delete `web/src/analytics.js`, `web/src/explorer.js`, `web/src/thermalMapper.js`, `web/src/performance.js`, `web/src/mpiPerformance.js`, `web/src/cityBuilder.js`, and `web/src/environment/`.
2. **Step 2 — Compiled binaries & build artifacts:** Delete `build/` and `*.exe` in the workspace root.
3. **Step 3 — Legacy thermal data (preserving `materials.csv`):** Delete `simulation_data/frames/`, `simulation_data/temperature_final.csv`, and `simulation_data/metadata.json` (verify `simulation_data/materials.csv` remains!).
4. **Step 4 — Archive & remove PAGP backend/reports:** Once confirmed backed up in the separate original PAGP folder, archive/remove `src/`, `include/`, `*.bat`, `results/`, `scripts/`, `visualization/`, `docs/`, `report-generated/`, `report-generated.zip`, and remove line 29 from `web/vite.config.js`.
5. **Step 5 — Re-verify:** Run all 8 validation scripts in `web/src/validation/` and `vite build` to confirm 100% pass after cleanup.
