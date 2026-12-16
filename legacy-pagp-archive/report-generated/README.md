# Final Project Report — `report-generated/`

LaTeX source for the final-year B.Tech CSE (PAGP) project report:

**Parallel Urban Heat Island Simulation Using OpenMP and MPI**
*with an Interactive Three.js Visualisation Dashboard*

The report was rebuilt from the repository's actual implementation, benchmark
artifacts, exported simulation data, and live dashboard screenshots. It follows
the college project-report structure from `paper-report-template-skill/ReportTemplate`
(the IEEE Access and IEEE Conference templates were **not** used).

---

## Quick start (Overleaf)

1. Zip the **contents** of this folder (not the folder itself), so that
   `main.tex` sits at the root of the archive.
2. In Overleaf: *New Project → Upload Project* and select the ZIP.
3. Set the main document to `main.tex` (it is usually detected automatically).
4. Compile with **pdfLaTeX**. Two passes are required so that the table of
   contents, list of figures, list of tables, and all `\ref`/`\cite` links
   resolve. (Overleaf does this automatically.)

No shell-escape, bibliography tool, or external font is required. All packages
used are part of a standard TeX Live / MiKTeX installation.

## Quick start (local)

```powershell
cd report-generated
pdflatex main.tex
pdflatex main.tex
```

or

```powershell
latexmk -pdf main.tex
```

> **Note:** no LaTeX distribution was installed on the machine where this report
> was assembled, so no PDF was compiled locally. The source was audited for
> balanced environments, resolved references, resolved citations, and existing
> figure files, but the typeset PDF has not been visually inspected. Compile once
> on Overleaf and check the front matter pagination before submission.

---

## Folder layout

```
report-generated/
├── main.tex                     entry point: front matter + 9 chapters + references
├── preamble.tex                 packages, page layout, TikZ styles, listings style
├── metadata.tex                 names, USNs, semester, guide, title (single source of truth)
├── sections/
│   ├── titlepage.tex            title page
│   ├── certificate.tex          certificate page
│   ├── declaration.tex          declaration with signature blocks
│   ├── acknowledgement.tex      acknowledgement
│   ├── abstract.tex             abstract + keywords
│   ├── abbreviations.tex        abbreviations and symbols
│   └── bibliography.tex         thebibliography (12 entries)
├── chapters/
│   ├── 01_introduction.tex
│   ├── 02_literature_survey.tex
│   ├── 03_architecture.tex
│   ├── 04_mathematical_model.tex
│   ├── 05_parallel_implementation.tex
│   ├── 06_visualisation.tex
│   ├── 07_results.tex
│   ├── 08_testing.tex
│   └── 09_conclusion.tex
├── figures/                     12 dashboard screenshots + 3 generated plots
└── media/rvce.png               college logo used on title and certificate pages
```

## Chapter map

| Chapter | Title | Content |
|---|---|---|
| 1 | Introduction | Motivation, UHI as a computational problem, problem statement, objectives, contributions, report organisation |
| 2 | Literature Survey | 8 verified works on urban climate, OpenMP, MPI, domain decomposition, finite differences, parallel practice; comparative summary table; research gap |
| 3 | System Architecture and Methodology | Functional/non-functional requirements, hardware and software environment, layered architecture, module map, workflow, data flow, design methodology |
| 4 | Mathematical Model | Domain, deterministic layout, material equilibria, continuous PDE, FTCS discretisation, worked cell example, boundary/initial conditions, von Neumann stability, complexity and arithmetic intensity |
| 5 | Parallel Processing Implementation | Shared kernel, serial baseline and double buffering, OpenMP parallel region/scheduling/synchronisation, MPI decomposition/scatter/halo exchange/gather, detailed structural comparison, build commands |
| 6 | Visualisation and Dashboard | Data pipeline, six visual modes, inspection tools, thermal analytics, OpenMP and MPI performance tabs, implementation notes |
| 7 | Experimental Setup and Results | Controlled parameters, measurement methodology, field statistics, OpenMP table (20 rows), MPI table (12 rows), anomaly analysis, cross-model comparison, discussion |
| 8 | Testing and Validation | Four serial tests, OpenMP equivalence, MPI correctness, invariant validation, benchmark gates, dashboard data checks |
| 9 | Conclusion and Future Scope | Findings, contributions, limitations, future work (numerical, performance, visualisation) |

## Verified sources used

All quantitative claims in the report come from these files:

| Report content | Source |
|---|---|
| OpenMP timings, speedups, efficiencies | `results/benchmarks/benchmark_results.csv` (20 rows, medians of 3 runs) |
| MPI timings, speedups, efficiencies | `results/benchmarks/mpi_benchmarks.json` (12 records) |
| Final field statistics, material statistics | `simulation_data/metadata.json` + exported frames |
| Dashboard screenshots | Live Vite app at iteration 500 (`web/`) |
| Material map, heatmap, serial-vs-OpenMP plot | `results/plots/*.png` (regenerated originals) |
| Code listings and function names | `include/heat_solver.hpp`, `src/serial_solver.cpp`, `src/omp_solver.cpp`, `src/mpi_solver.cpp`, `src/city_layout.cpp`, `src/validation.cpp`, `src/export_frames.cpp`, `src/benchmark.cpp`, `src/mpi_benchmark.cpp` |
| Dashboard behaviour | `web/src/main.js`, `cityBuilder.js`, `thermalMapper.js`, `analytics.js`, `performance.js`, `mpiPerformance.js`, `web/vite.config.js` |

No timing, speedup, or temperature value was estimated, interpolated, or
copied from another report. Where the measured data contains an anomaly, the
report states the anomaly and discusses it rather than removing it:

- MPI one-process efficiency above 100% (the MPI kernel does less boundary
  work and uses offset addressing, so it is not the same code as the serial
  baseline, and the baseline is timed at a different moment).
- `1024×1024`, 4-process MPI: serial baseline 4412.95 ms versus 2222.46 ms
  measured minutes earlier at 1 process, giving an untrustworthy 3.23×
  speedup; the absolute MPI time (1366.58 ms) was slower than at 2 processes
  (1143.08 ms).
- `1024×1024` OpenMP: 4 threads slower than 2 threads.
- `2048×2048` OpenMP: 8 threads only 4.1% faster than 4 threads.

## Required figures

| Figure | File | Source |
|---|---|---|
| Realistic mode | `figures/dashboard_realistic.jpg` | live dashboard screenshot |
| Thermal mode | `figures/dashboard_thermal.jpg` | live dashboard screenshot |
| Material mode | `figures/dashboard_material.jpg` | live dashboard screenshot |
| Overlay mode | `figures/dashboard_overlay.jpg` | live dashboard screenshot |
| 3D Surface mode | `figures/dashboard_surface3d.jpg` | live dashboard screenshot |
| Hotspot mode | `figures/dashboard_hotspot.jpg` | live dashboard screenshot |
| Thermal analytics | `figures/dashboard_analytics.jpg`, `dashboard_analytics_lower.jpg` | live dashboard screenshot |
| OpenMP performance | `figures/dashboard_openmp.jpg`, `dashboard_openmp_lower.jpg` | live dashboard screenshot |
| MPI performance | `figures/dashboard_mpi.jpg`, `dashboard_mpi_lower.jpg` | live dashboard screenshot |
| Material map | `figures/city_materials_256.png` | generated plot |
| Final heatmap | `figures/temperature_heatmap_256.png` | generated plot |
| Serial vs OpenMP difference | `figures/serial_vs_omp_comparison_256.png` | generated plot |

## Editing metadata

All personal and institutional details are defined once in `metadata.tex`:
names, USNs, semester, academic year, course name, guide, institution, and
title. Change them there and every front-matter page updates.

Two points to check before submission:

1. **Course code** — no course code was supplied, so it is intentionally
   omitted from the title page and certificate. If your department requires one,
   add `\newcommand{\CourseCode}{...}` to `metadata.tex` and insert
   `(\CourseCode)` after `\CourseName` in `sections/titlepage.tex` and
   `sections/certificate.tex`.
2. **Declaration date** — the signature blocks are blank by design. Fill the
   date and sign the printed copy; do not type a signature.

## Regenerating the evidence

```powershell
# 1. Build the C++ programs (MSVC + OpenMP, then MS-MPI)
build.bat
build_mpi.bat

# 2. Correctness suites
tests_serial.exe
compare_omp.exe --size 256 --steps 500 --seed 42

# 3. Benchmarks (rewrites the CSV/JSON the report tables use)
benchmark.exe
mpiexec -n 1 mpi_sim.exe --benchmark
mpiexec -n 2 mpi_sim.exe --benchmark
mpiexec -n 4 mpi_sim.exe --benchmark
python scripts\merge_mpi_benchmarks.py

# 4. Simulation export for the dashboard
export_frames.exe

# 5. Dashboard
npm --prefix web install
npm --prefix web run dev
```

Re-running the benchmarks produces new timings; the tables in the report
describe the canonical run stored in the two files named above. The methodology
(warm-up, three repetitions, median, correctness gate) is reproducible even
though the exact numbers will vary between runs.

## Scope and honesty statement

The simulation is an academic teaching model: two-dimensional, constant
forcing, illustrative material coefficients, and a fixed ambient boundary. It
is not a calibrated meteorological forecasting system, and the report does not
claim validation against field measurements. Performance conclusions are
specific to the Intel Core i5-8265U laptop used for measurement and should be
re-measured before being generalised to other hardware.
