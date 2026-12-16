# Parallel Urban Heat Island (UHI) Simulation — Study & Explanation Notes

**Target Hardware & Toolchain:** Intel Core i5-8265U (4 physical cores, 8 logical processors), Windows, MSVC C++17 (`/std:c++17 /O2 /openmp`), Python (NumPy/Matplotlib), Three.js + Vite.

---

## 1. Problem Statement & Objectives
An **Urban Heat Island (UHI)** occurs when dark, impervious urban surfaces (asphalt roads, building rooftops, concrete) absorb solar radiation and retain heat, making cities noticeably warmer than surrounding rural areas, parks, and water bodies.

**Project Goals:**
1. Simulate 2D spatial temperature evolution across five urban surface materials using a finite-difference thermal model.
2. Build a **sequential C++17 baseline** and a **parallel OpenMP solver** that execute the **exact same mathematical equation** and produce bit-for-bit equivalent results.
3. Measure genuine speedup $S(p)$ and parallel efficiency $E(p)$ across `256×256`, `512×512`, `1024×1024`, and `2048×2048` grids using `1, 2, 4, 8` threads.
4. Visualize both the evolving heat simulation and OpenMP/MPI scaling in an interactive **Three.js** web dashboard built with JavaScript and Vite, while keeping the C++ core cleanly decoupled from the visualization through exported CSV/JSON data.

---

## 2. Mathematical Model & Numerical Stability

### Governing PDE & Finite-Difference Discretization
Each interior cell $(i, j)$ updates its temperature from step $n$ to $n+1$ via:

$$T_{i,j}^{n+1} = T_{i,j}^n + r \left( T_{i-1,j}^n + T_{i+1,j}^n + T_{i,j-1}^n + T_{i,j+1}^n - 4 T_{i,j}^n \right) + \Delta t \cdot Q_m - \Delta t \cdot \gamma_m \left( T_{i,j}^n - T_a \right)$$

- **Diffusion ($r = \alpha \Delta t / \Delta x^2$):** 4-neighbor heat exchange (North, South, East, West). Heat flows from warmer neighbors into cooler ones.
- **Heating ($\Delta t \cdot Q_m$):** Material-dependent solar absorption.
- **Cooling ($-\Delta t \cdot \gamma_m (T - T_a)$):** Newton's law of cooling pulling cells back toward ambient $T_a = 27.0^\circ\text{C}$.

### Illustrative Parameters & Stability
- **Parameters:** $\alpha = 0.15$, $\Delta t = 1.0$, $\Delta x = 1.0 \implies r = 0.15$.
- **Stability:** Satisfies diffusion-only limit $r \le 0.25$, full-update conservative limit $8r + \Delta t \cdot \gamma_{\max} = 1.24 \le 2.0$, and non-oscillatory maximum principle $4r + \Delta t \cdot \gamma_{\max} = 0.64 \le 1.0$. Temperatures remain strictly bounded in $[27.0, 49.0]^\circ\text{C}$.
- **Boundary Condition (Dirichlet):** All outer border cells (`row = 0, H-1` and `col = 0, W-1`) are held fixed at $27.0^\circ\text{C}$ every iteration, representing cooler rural surroundings.

| ID | Material | Absorption $Q_m$ | Cooling $\gamma_m$ | Isolated Equilibrium $T_{\text{eq}} = 27 + Q_m/\gamma_m$ |
| :-: | :--- | :---: | :---: | :---: |
| `0` | **Asphalt** | `0.22` | `0.010` | `49.0 °C` |
| `1` | **Rooftops** | `0.18` | `0.012` | `42.0 °C` |
| `2` | **Concrete** | `0.14` | `0.014` | `37.0 °C` |
| `3` | **Vegetation** | `0.04` | `0.025` | `28.6 °C` |
| `4` | **Water** | `0.02` | `0.040` | `27.5 °C` |

---

## 3. Core C++ Architecture & Important Functions

1. **`include/simulation_config.hpp`:** Centralizes `MaterialType`, `kDefaultMaterials`, `SimulationConfig`, `max_equilibrium_temp()`, and `is_numerically_stable()`.
2. **`include/city_grid.hpp` & `src/city_layout.cpp`:**
   - `CityGrid` stores contiguous row-major `std::vector` arrays: `materials`, `current`, and `next` (`index = row * width + col`) for cache locality.
   - `initialize_city_grid()` uses a fixed `std::mt19937` seed (`42`) to build a deterministic city: concrete base, rooftop clusters, asphalt road grid, two vegetation parks, and an elliptical lake.
3. **`include/heat_solver.hpp` (`compute_next_cell`):**
   - Single inline stencil function shared by **both** `run_serial_simulation()` and `run_omp_simulation()`, guaranteeing identical per-cell arithmetic.
4. **Double Buffering (Why It Is Essential):**
   - Threads **read only** from `grid.current` ($T^n$) and **write only** to disjoint cells in `grid.next` ($T^{n+1}$).
   - At the end of each step, `std::swap(grid.current, grid.next)` swaps pointers in $O(1)$ time with zero copying and **zero read-after-write data races**.
5. **`src/omp_solver.cpp` (`run_omp_simulation`):**
   - **Persistent Parallel Region:** `#pragma omp parallel num_threads(threads)` wraps the entire `step` loop so threads are forked **once**, avoiding per-iteration thread creation overhead.
   - **Work Distribution:** `#pragma omp for schedule(static)` splits interior rows (`1 .. H-2`) evenly across threads with zero locks, atomics, or critical sections.
   - **Synchronization:**
     1. Implicit barrier at the end of `omp for` ensures all threads finish writing `grid.next` before any buffer swap.
     2. `#pragma omp single` performs `std::swap(grid.current, grid.next)` and `preserve_boundary(grid.next, ...)`; its implicit barrier ensures all threads see the swapped buffers before starting `step + 1`.
6. **`src/validation.cpp` (`validate_grid`):** Computes `min_temp`, `max_temp`, `avg_temp`, checks `std::isfinite()` (no NaN/Inf), checks $[27, 49]^\circ\text{C}$ bounds, and verifies all border cells stay at `27.0 °C`.

---

## 4. Verification, Benchmarking & Key Findings

- **Correctness Tests (`tests_serial.exe`):** 4/4 PASS (zero-heating `27 °C`, single-material Asphalt equilibrium `diff = 1.31715e-05 °C` at 1500 steps, city bounds, seed determinism).
- **Serial vs. OpenMP Equivalence (`compare_omp.exe`):** Tested `1, 2, 4, 8` threads against serial baseline — **all PASS** with `Max Abs Error = 0.000e+00 °C` and `Mean Abs Error = 0.000e+00 °C` (within `1e-12 °C`).
- **Benchmarking (`benchmark.exe`, 500 steps, timing excludes init/I/O):**
  - `256×256`: Serial `231.53 ms` → OMP 8T `69.99 ms` (**3.31×** speedup)
  - `512×512`: Serial `519.57 ms` → OMP 8T `261.25 ms` (**1.99×** speedup)
  - `1024×1024`: Serial `2545.59 ms` → OMP 8T `1320.44 ms` (**1.93×** speedup)
  - `2048×2048`: Serial `11150.15 ms` → OMP 2T `5633.47 ms` (**1.98×**, `98.96%` efficiency); OMP 8T `5702.76 ms` (**1.96×**).
  - **Key Insight:** A 2D 5-point stencil is **memory-bandwidth bound** (low arithmetic intensity). On a 4-core laptop CPU (i5-8265U), 2–4 threads saturate DDR4 memory bandwidth; adding Hyper-Threads (up to 8) increases cache/bus contention rather than scaling linearly.

---

## 5. Interactive Three.js Dashboard
- **`src/export_frames.cpp` (`export_frames.exe`):** Exports 21 snapshots (`frame_0000.csv` .. `frame_0500.csv`, interval 25), `materials.csv`, and `metadata.json` to `simulation_data/`, validated to `0.000e+00 °C` error vs. serial.
- **Three.js App (`web/src/main.js`):** Renders a single `256×256` `PlaneGeometry` with a `DataTexture` (`NearestFilter`) + `OrbitControls` (avoiding 65,536 separate meshes). Supports Temperature/Material/Overlay/3D-Surface modes, Play/Pause/Reset/Timeline/Speed, live Frame Statistics, and Raycast Cell Inspection.
- **Performance Tab (`web/src/performance.js`):** Reads `results/benchmarks/benchmark_results.csv` directly and plots Grid Size vs Time, Thread Count vs Time, Speedup, Efficiency, interactive Bar Comparison, Validation Panel, and Benchmark Table.
- **Thermal Analytics Tab (`web/src/analytics.js`):** Computes material averages, the temperature histogram, frame progression, and hotspot share directly from the exported frames.
- **MPI Performance Tab (`web/src/mpiPerformance.js`):** Reads `results/benchmarks/mpi_benchmarks.json` and plots per-process time, speedup, efficiency, and the correctness table alongside the OpenMP results.
