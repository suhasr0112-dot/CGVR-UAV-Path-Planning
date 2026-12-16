# Parallel Urban Heat Island Simulation

A final-year B.Tech CSE (PAGP) project that simulates **Urban Heat Island (UHI)** thermal behaviour on a 2D urban grid and explores it with **three execution models** and an interactive **3D web dashboard**:

- **Serial C++17** baseline
- **OpenMP** shared-memory parallel solver
- **MPI (MS-MPI)** distributed-memory solver with halo exchange
- **Three.js + Vite** dashboard for thermal, material, hotspot, and performance visualisation

> **Disclaimer:** This is a simplified academic model with illustrative material coefficients and abstract grid/time units. It is **not** a calibrated weather or microclimate prediction system.

---

## Features

- Deterministic 2D city layout with five materials: asphalt, rooftops, concrete, vegetation, water
- Explicit finite-difference heat update: four-neighbour diffusion + material solar heating + Newtonian cooling toward ambient temperature
- Double-buffered temperature grids (race-free reads/writes in every solver)
- Fixed ambient boundary condition at 27.0 °C
- Numerical correctness checks (serial tests, serial-vs-OpenMP, serial-vs-MPI)
- Multi-grid benchmarks: 256², 512², 1024², 2048²
- CSV/JSON export pipeline for the browser dashboard
- Interactive 3D city with realistic, thermal, material, overlay, 3D-surface, and hotspot views
- Thermal analytics (material averages, hotspot counts, distributions) and OpenMP/MPI performance charts

---

## Repository Layout

```text
.
├── include/                  C++ headers (config, grid, solver APIs)
├── src/                      C++ sources (serial, OpenMP, MPI, drivers, export, validation)
├── build.bat                 Build serial + OpenMP + export executables (MSVC)
├── build_mpi.bat             Build MPI executable (MS-MPI)
├── run_all.bat               Build, test, benchmark/export, visualise, launch dashboard
├── run_mpi.bat               MPI run/benchmark helper
├── scripts/
│   └── merge_mpi_benchmarks.py   Merge MPI CSV rows into JSON
├── visualization/
│   └── visualize.py              Generate static plots with NumPy/Matplotlib
├── simulation_data/          Dashboard dataset (materials, metadata, 21 frames)
├── results/
│   ├── csv/                  Serial/OpenMP comparison CSVs + metadata
│   ├── benchmarks/           Canonical benchmark CSV/JSON
│   └── plots/                Generated figures
├── docs/                     Study notes and presentation material
├── report-generated/         LaTeX final report (see its README)
├── web/                      Three.js + Vite dashboard
└── AGENTS.md                 Project conventions
```

`web/node_modules/`, `web/dist/`, `build/`, `*.exe`, and `*.obj` are generated and ignored by `.gitignore`.

---

## Requirements

| Tool | Purpose |
| --- | --- |
| Visual Studio 2026 (MSVC, C++17) | Compile the simulators |
| OpenMP (`/openmp`) | Shared-memory solver |
| Microsoft MPI (MS-MPI SDK + runtime) | Distributed-memory solver |
| Python 3 with NumPy + Matplotlib | Static plots and MPI JSON merge |
| Node.js 18+ and npm | Three.js dashboard build/dev |

Tested on an Intel Core i5-8265U (4 cores / 8 threads) running Windows.

---

## Quick Start

### 1. Build the serial/OpenMP tools

```bat
build.bat
```

Produces `serial_sim.exe`, `tests_serial.exe`, `compare_omp.exe`, `benchmark.exe`, and `export_frames.exe`.

### 2. Build the MPI tool

```bat
build_mpi.bat
```

Produces `mpi_sim.exe` (simulation, comparison, and benchmark modes).

### 3. Verify correctness

```bat
tests_serial.exe
compare_omp.exe --size 256 --steps 500 --seed 42
```

### 4. Run benchmarks

```bat
benchmark.exe
run_mpi.bat --benchmark
```

### 5. Export dashboard data and launch the UI

```bat
export_frames.exe
python visualization\visualize.py
npm --prefix web install
npm --prefix web run dev
```

Open <http://localhost:5173/>. Vite serves `simulation_data/` at `/simulation_data` and `results/benchmarks/` at `/benchmark_data`.

Alternatively, `run_all.bat` performs the build → test → export → visualise → dashboard sequence.

---

## Outputs

| Path | Contents |
| --- | --- |
| `simulation_data/metadata.json` | Grid size, parameters, material map, frame list |
| `simulation_data/materials.csv` | Integer material grid |
| `simulation_data/frames/frame_XXXX.csv` | Temperature snapshots every 25 iterations |
| `results/csv/` | Serial/OpenMP comparison CSVs and metadata |
| `results/benchmarks/benchmark_results.csv` | **Canonical** serial/OpenMP timings |
| `results/benchmarks/mpi_*.csv`, `mpi_benchmarks.json` | **Canonical** MPI timings and correctness |
| `results/plots/` | Material map, heatmap, comparison, and performance figures |

---

## Verified Results (from the canonical files above)

Correctness:

- `tests_serial.exe`: 4/4 PASS
- `compare_omp.exe` (256², 500 steps, seed 42): 1/2/4/8 threads PASS, max/mean absolute error `0.000e+00 °C`
- MPI benchmarks: 12/12 configurations PASS with max absolute error `0.0`

Performance snapshot (median, 500 iterations):

| Configuration | Serial | Parallel | Speedup |
| --- | ---: | ---: | ---: |
| OpenMP 8T, 256² | 117.64 ms | 48.31 ms | 2.43× |
| OpenMP 8T, 2048² | 11551.68 ms | 5836.54 ms | 1.98× |
| MPI 2P, 2048² | 8523.00 ms | 4625.13 ms | 1.84× |

See `results/benchmarks/benchmark_results.csv` and `results/benchmarks/mpi_benchmarks.json` for the complete tables. Some recorded MPI rows report efficiency above 100% and one 1024²/4P row has an inflated serial baseline; these are reported as observed measurement anomalies, not correctness failures.

Scaling is limited by memory bandwidth, per-iteration barriers, and MPI communication overhead — expected for a low-arithmetic-intensity 5-point stencil on a 4-core laptop CPU.

---

## Final Report

The LaTeX report is in [`report-generated/`](report-generated/README.md). It documents the model, architecture, serial/OpenMP/MPI implementations, dashboard, testing, and benchmark analysis. Fill in the metadata placeholders (student names, USNs, guide, course code) before submission; no LaTeX toolchain was available to compile a PDF in this environment.

---

## Limitations

- Simplified 2D thermal model; no wind, humidity, shadows, or diurnal cycle
- Illustrative material coefficients, not measured physical constants
- MPI benchmarks cover 1, 2, and 4 processes on a single machine (no cluster study)
- The dashboard reads exported files; it does not execute the C++ solver in the browser
