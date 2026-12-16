# Validation Results & Performance Evaluation

All results below were directly measured by running `node web/src/validation/finalBenchmarkSuite.mjs` and the individual milestone test scripts in this workspace.

## 1. End-to-End Validation Scenarios (A–L)

| Scenario | Algo | Grid | Plan (ms) | Explored | Graph Cost | Smooth Len (u) | Replans | Min Sep (u) | Req Radius (u) | Violations | Final State |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| A. Open Static | A* | 4u | 6.87 | 16 | 84.85 | 84.9 | 0 | -- | -- | 0 | `COMPLETED` |
| B. City Buildings (Park→DT) | A* | 2u | 16.38 | 356 | 138.64 | 132.7 | 0 | -- | -- | 0 | `COMPLETED` |
| C. City Alt Pair (S→N) | A* | 2u | 23.42 | 1182 | 204.75 | 194.8 | 0 | -- | -- | 0 | `COMPLETED` |
| D. Dijkstra vs A* (D) | Dijkstra | 4u | 157.40 | 9765 | 142.98 | 135.0 | 0 | -- | -- | 0 | `PLANNED` |
| D. Dijkstra vs A* (A*) | A* | 4u | 5.17 | 225 | 142.98 | 134.6 | 0 | -- | -- | 0 | `PLANNED` |
| E. Bird Crossing | A* | 4u | 27.00 | 16 | 60.00 | 60.0 | 1 | 8.12 | 3.90 | 0 | `COMPLETED` |
| F. Bird Descending | A* | 4u | 27.00 | 16 | 60.00 | 60.0 | 1 | 4.17 | 3.90 | 0 | `COMPLETED` |
| G. UAV Head-On | A* | 4u | 27.00 | 16 | 60.00 | 60.0 | 1 | 8.02 | 4.25 | 0 | `COMPLETED` |
| H. Multi Converge | A* | 4u | 27.00 | 16 | 60.00 | 60.0 | 1 | 4.01 | 3.90 | 0 | `COMPLETED` |
| I. Hold & Safe Recovery | A* | 4u | 0.05 | 4 | 12.00 | 12.0 | 0 | 23.18 | 16.25 | 0 | `COMPLETED` |
| J. No-Safe-Path Emergency | A* | 4u | 0.05 | 4 | 12.00 | 12.0 | 0 | 23.18 | 16.25 | 0 | `EMERGENCY_NO_SAFE_PATH` |
| K. Safety Violation | A* | 4u | 0.10 | 4 | 12.00 | 12.0 | 0 | 3.76 | 18.75 | 1 | `FAILED` |
| L. Reset & Repeat (2×) | A* | 4u | 27.00 | 16 | 60.00 | 60.0 | 0 | -- | -- | 0 | `COMPLETED (2x)` |

## 2. Dijkstra vs A* on Identical Graph (`Park → Downtown`)

| Grid | Dijkstra Time | Dijkstra Explored | A* Time | A* Explored | Optimal Cost | Raw Len | Smooth Len |
|---|---:|---:|---:|---:|---:|---:|---:|
| `2u` (81,920 nodes) | 563.28 ms | 38,291 | 9.26 ms | 356 | 138.64 | 137.1 u | 132.7 u |
| `4u` (20,480 nodes) | 157.40 ms | 9,765 | 5.17 ms | 225 | 142.98 | 141.5 u | 134.6 u |

## 3. Sensor Raycasting Performance (200-Frame Average)

| Obstacles | Birds | Other UAVs | Avg Frame Time |
|---:|---:|---:|---:|
| 0 | 0 | 0 | 0.0728 ms |
| 5 | 4 | 1 | 0.1684 ms |
| 15 | 10 | 5 | 0.1180 ms |
| 30 | 20 | 10 | 0.1747 ms |
