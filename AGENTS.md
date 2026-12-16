# Parallel Urban Heat Island Simulation Using OpenMP — Project Rules (`AGENTS.md`)

## Project Overview
- **Title:** Parallel Urban Heat Island Simulation Using OpenMP
- **Language Standard:** C++17
- **Target Hardware:** Intel Core i5-8265U (4 physical cores, 8 logical processors), Windows
- **Compiler & Environment:** Visual Studio 2026 MSVC compiler with OpenMP enabled

## Directory Structure
- `src/` — C++ source files (`.cpp`): serial, OpenMP, MPI solvers, drivers, validation, export, benchmark tools
- `include/` — C++ header files (`.hpp`) with the shared model and solver APIs
- `results/csv/` — Exported simulation/comparison temperature and material CSVs + metadata
- `results/benchmarks/` — Canonical timing, speedup, and scaling benchmark CSV/JSON outputs
- `results/plots/` — Generated static plots (material map, heatmaps, performance charts)
- `simulation_data/` — Dashboard dataset (materials, metadata, and simulation frames)
- `scripts/` — Python helper script (`merge_mpi_benchmarks.py`)
- `visualization/` — Static visualisation script (`visualize.py`)
- `web/` — Three.js + Vite interactive 3D dashboard
- `docs/` — Study notes and presentation material
- `report-generated/` — LaTeX final project report
- Root `*.bat` files — MSVC/MS-MPI build and run automation

## Mandatory Project Rules

1. **Use C++17:** All code must target and compile cleanly under the C++17 standard (`/std:c++17` on MSVC).
2. **Genuine C++ Implementations:** Use genuine, idiomatic C++ implementations for both the serial and OpenMP computations.
3. **Separate Implementations:** Keep the serial implementation and the OpenMP parallel implementation clearly separated (e.g., separate files or functions/modules) so they can be compiled, verified, and benchmarked independently.
4. **Never Fabricate Benchmark Results:** Only report timings, speedups, and metrics directly observed from running the compiled binaries on this machine.
5. **Equivalent Results:** Ensure both the serial and OpenMP implementations produce equivalent numerical results (within floating-point tolerance, or exact where deterministic).
6. **Double Buffering:** Use double buffering (separate read/write grids swapped each iteration) to avoid data races in parallel stencil/grid updates.
7. **Explain Before Implementing:** Explain major implementation decisions and code changes clearly before writing or modifying code.
8. **Compile and Test Every Milestone:** Compile and run verification tests after every major milestone before moving on.
9. **No Unnecessary Dependencies:** Stick to the C++17 standard library and OpenMP; do not introduce external libraries or build dependencies unless strictly necessary and discussed.
10. **Preserve Existing Working Files:** Do not modify or delete existing working files (such as `test.cpp`, `test.exe`, `test.obj`) without explicitly asking first.
