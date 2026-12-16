# Urban Heat Island Simulation Using OpenMP — Presentation Deck (7 Slides)

---

## Slide 1: Title & Problem Statement
**Title:** Parallel Urban Heat Island (UHI) Simulation Using C++17 & OpenMP  
**Subtitle:** PAGP Project • Serial Baseline, OpenMP Parallelism & Interactive Visualization  

- **What is the Urban Heat Island effect?** Urban surfaces (asphalt, rooftops, concrete) absorb solar heat and cool slowly compared to vegetation and water.
- **Project Goal:** Simulate 2D urban heat evolution, parallelize it race-free with OpenMP, verify exact numerical equivalence, and visualize results interactively.
- **Hardware & Environment:** Intel Core i5-8265U (4 physical cores, 8 logical threads), Windows, MSVC C++17 (`/O2 /openmp`), Python, Three.js.

*Speaker Note:* Keep it crisp—state that we built a genuine C++17 finite-difference simulation, benchmarked it across 4 grid sizes, and built an interactive Three.js dashboard on top of the exported frames.

---

## Slide 2: Mathematical Model & City Grid
**Title:** 2D Finite-Difference Thermal Model  

- **Domain:** $256 \times 256$ (up to $2048 \times 2048$) deterministic city grid (`seed = 42`), initial & fixed outer boundary $T_a = 27.0^\circ\text{C}$.
- **Governing Update (`compute_next_cell`):**
  $$T_{i,j}^{n+1} = T_{i,j}^n + r(T_{\text{up}} + T_{\text{down}} + T_{\text{left}} + T_{\text{right}} - 4T_{i,j}^n) + \Delta t\,Q_m - \Delta t\,\gamma_m(T_{i,j}^n - T_a)$$
- **5 Surface Materials (Illustrative):**
  - Asphalt ($T_{\text{eq}} = 49.0^\circ\text{C}$), Rooftops ($42.0^\circ\text{C}$), Concrete ($37.0^\circ\text{C}$), Vegetation ($28.6^\circ\text{C}$), Water ($27.5^\circ\text{C}$).
- **Numerical Stability:** $\alpha = 0.15, \Delta t = 1, \Delta x = 1 \implies r = 0.15 \le 0.25$ and $8r + \Delta t\gamma_{\max} = 1.24 \le 2.0$.

*Visual to show:* `results/plots/city_materials_256.png`

---

## Slide 3: System Architecture & Double Buffering
**Title:** Shared Core Architecture & Double Buffering  

- **Shared Core:** `CityGrid`, `SimulationConfig`, and `compute_next_cell()` are reused identically by both Serial and OpenMP solvers.
- **Why Double Buffering?**
  - Two flat arrays: `current` (read-only) and `next` (write-only).
  - Swapped in $O(1)$ via `std::swap(current, next)` after each iteration.
  - Prevents threads from reading partially updated neighbor cells (**zero data races**).
- **Strict Timing Separation:** Benchmark timers (`std::chrono::steady_clock`) measure **only** the compute loop—excluding city generation, allocation, validation, and CSV I/O.

*Visual to show:* Architecture diagram from `README.md` (Shared Core -> Serial / OpenMP -> CSV / Three.js).

---

## Slide 4: OpenMP Parallelization & Synchronization
**Title:** Parallelizing the Stencil with OpenMP  

- **Persistent Parallel Region:** `#pragma omp parallel num_threads(threads)` wraps the entire time-step loop (forked once, not per iteration).
- **Static Row Partitioning:** `#pragma omp for schedule(static)` distributes interior rows (`1 .. H-2`) across threads—no locks, atomics, or critical sections.
- **Two Implicit Barriers per Step:**
  1. End of `omp for` → guarantees all cells in `next` are finished before swapping.
  2. End of `omp single` (buffer swap + boundary preservation) → guarantees all threads see the new `current` buffer before the next step.

---

## Slide 5: Correctness & Numerical Equivalence
**Title:** Verification: Serial vs. OpenMP Equivalence  

- **Serial Unit Tests (`tests_serial.exe`):** 4/4 PASS (zero-heating `27 °C`, Asphalt equilibrium `diff = 1.32e-5 °C`, bounds, determinism).
- **Serial vs. OpenMP (`compare_omp.exe`, 256×256, 500 steps):**
  - Tested `1, 2, 4, 8` threads against serial baseline.
  - **Max Absolute Error:** `0.000e+00 °C` (tolerance `1e-12 °C`).
  - **Mean Absolute Error:** `0.000e+00 °C`.
  - **Boundary (`27.0 °C`) & Bounds (`[27, 49] °C`):** ALL PASS.

*Visual to show:* `results/plots/serial_vs_omp_comparison_256.png` (point out the flat purple `0.0` difference map!).

---

## Slide 6: Performance & Scaling Results
**Title:** Benchmark Results & Hardware Analysis  

| Grid Size | Serial (ms) | Best OpenMP | Speedup |
| :---: | :---: | :---: | :---: |
| `256 × 256` | 231.53 | 69.99 ms (8T) | **3.31×** |
| `512 × 512` | 519.57 | 261.25 ms (8T) | **1.99×** |
| `1024 × 1024` | 2545.59 | 1320.44 ms (8T) | **1.93×** |
| `2048 × 2048` | 11150.15 | 5633.47 ms (2T) | **1.98×** |

- **Why speedup plateaus around ~2× on large grids:** A 2D 5-point stencil is **memory-bandwidth bound** (low FLOPs per byte). On a 4-core i5-8265U, 2–4 threads saturate DDR4 bandwidth; 8 logical Hyper-Threads add cache/bus contention.

*Visual to show:* `results/plots/performance_analysis.png` (or live **OpenMP Performance Analysis** tab at `localhost:5173`).

---

## Slide 7: Interactive Three.js Dashboard & Analytics
**Title:** Interactive 3D Visualization & Performance Dashboards  

- **Three.js + Vite Dashboard (`localhost:5173`):**
  - Plays 21 actual C++-exported CSV frames (`0..500`, step `25`) on a single `256×256` `DataTexture` mesh.
  - Interactive **Temperature / Material / Overlay / 3D Elevation** views, Timeline & Speed controls, live **Frame Statistics**, and **Cell Inspector**.
  - Integrated **OpenMP Performance Analysis** tab with interactive Serial vs. OpenMP comparison.
- **Thermal Analytics & MPI Performance Tabs:**
  - Analytics tab computes material averages, histogram, progression, and hotspot share from the exported frames.
  - MPI tab reads `results/benchmarks/mpi_benchmarks.json` and charts per-process time, speedup, efficiency, and validation.
  - All numbers shown in the dashboard are loaded from the exported CSV/JSON files, never hard-coded.

*Live Demo:* Open `http://localhost:5173/`, hit **Play**, toggle **3D Surface**, click a road vs. lake cell, then switch to **OpenMP Performance Analysis**.
