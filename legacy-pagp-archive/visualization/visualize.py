"""
Python Visualization Script for Parallel Urban Heat Island Simulation
Generates:
  1. City material distribution map (results/plots/city_materials_256.png)
  2. Final temperature heatmap (results/plots/temperature_heatmap_256.png)
  3. Serial vs OpenMP comparison & difference map (results/plots/serial_vs_omp_comparison_256.png)
  4. Performance graphs from benchmark_results.csv (results/plots/performance_analysis.png)

Usage:
  python visualization/visualize.py
"""

import csv
import os
import numpy as np
import matplotlib.pyplot as plt
from matplotlib.colors import ListedColormap
from matplotlib.patches import Patch

PLOTS_DIR = os.path.join("results", "plots")
CSV_DIR = os.path.join("results", "csv")
BENCH_CSV = os.path.join("results", "benchmarks", "benchmark_results.csv")


def plot_material_map(mat_path: str, out_path: str) -> None:
    materials = np.loadtxt(mat_path, delimiter=",", dtype=int)

    # 0: Asphalt, 1: Rooftops, 2: Concrete, 3: Vegetation, 4: Water
    colors = ["#2b2b2b", "#b0413e", "#9e9e9e", "#2e8b57", "#1e90ff"]
    labels = [
        "0: Asphalt (Q=0.22, γ=0.010)",
        "1: Rooftops (Q=0.18, γ=0.012)",
        "2: Concrete (Q=0.14, γ=0.014)",
        "3: Vegetation (Q=0.04, γ=0.025)",
        "4: Water (Q=0.02, γ=0.040)",
    ]
    cmap = ListedColormap(colors)

    fig, ax = plt.subplots(figsize=(8, 7))
    ax.imshow(materials, cmap=cmap, vmin=0, vmax=4, origin="upper")
    ax.set_title("Deterministic Urban Surface Material Distribution (256 x 256)", fontsize=13, pad=12)
    ax.set_xlabel("Grid Column (X)", fontsize=11)
    ax.set_ylabel("Grid Row (Y)", fontsize=11)

    legend_handles = [Patch(facecolor=colors[i], edgecolor="black", label=labels[i]) for i in range(5)]
    ax.legend(handles=legend_handles, loc="upper right", fontsize=8.5, framealpha=0.92)

    fig.tight_layout()
    fig.savefig(out_path, dpi=200)
    plt.close(fig)


def plot_temperature_heatmap(temp_path: str, out_path: str) -> None:
    temp = np.loadtxt(temp_path, delimiter=",", dtype=float)

    fig, ax = plt.subplots(figsize=(8, 7))
    im = ax.imshow(temp, cmap="inferno", vmin=27.0, vmax=max(49.0, float(np.max(temp))), origin="upper")
    cbar = fig.colorbar(im, ax=ax, fraction=0.046, pad=0.04)
    cbar.set_label("Temperature (°C)", fontsize=11)

    ax.set_title("Final Urban Heat Island Temperature Heatmap (256 x 256, 500 Steps)", fontsize=13, pad=12)
    ax.set_xlabel("Grid Column (X)", fontsize=11)
    ax.set_ylabel("Grid Row (Y)", fontsize=11)

    fig.tight_layout()
    fig.savefig(out_path, dpi=200)
    plt.close(fig)


def plot_serial_vs_omp(serial_path: str, omp_path: str, out_path: str) -> None:
    t_serial = np.loadtxt(serial_path, delimiter=",", dtype=float)
    t_omp = np.loadtxt(omp_path, delimiter=",", dtype=float)
    diff = np.abs(t_serial - t_omp)
    max_err = float(np.max(diff))
    mean_err = float(np.mean(diff))

    fig, axes = plt.subplots(1, 3, figsize=(16, 5))

    vmin = 27.0
    vmax = max(49.0, float(np.max(t_serial)))

    im0 = axes[0].imshow(t_serial, cmap="inferno", vmin=vmin, vmax=vmax, origin="upper")
    axes[0].set_title("Serial Temperature (°C)")
    axes[0].set_xlabel("X")
    axes[0].set_ylabel("Y")
    fig.colorbar(im0, ax=axes[0], fraction=0.046, pad=0.04)

    im1 = axes[1].imshow(t_omp, cmap="inferno", vmin=vmin, vmax=vmax, origin="upper")
    axes[1].set_title("OpenMP (8 Threads) Temperature (°C)")
    axes[1].set_xlabel("X")
    axes[1].set_ylabel("Y")
    fig.colorbar(im1, ax=axes[1], fraction=0.046, pad=0.04)

    im2 = axes[2].imshow(diff, cmap="viridis", vmin=0.0, vmax=max(1e-12, max_err), origin="upper")
    axes[2].set_title(f"Absolute Difference |Serial - OpenMP|\nMax={max_err:.2e} °C, Mean={mean_err:.2e} °C")
    axes[2].set_xlabel("X")
    axes[2].set_ylabel("Y")
    fig.colorbar(im2, ax=axes[2], fraction=0.046, pad=0.04)

    fig.suptitle("Numerical Equivalence Verification: Serial vs OpenMP (256 x 256)", fontsize=14, y=1.02)
    fig.tight_layout()
    fig.savefig(out_path, dpi=200, bbox_inches="tight")
    plt.close(fig)


def plot_performance(bench_csv: str, out_path: str) -> None:
    rows = []
    with open(bench_csv, "r", newline="") as f:
        reader = csv.DictReader(f)
        for r in reader:
            rows.append({
                "size": int(r["grid_size"]),
                "mode": r["mode"],
                "threads": int(r["threads"]),
                "median_ms": float(r["median_ms"]),
                "speedup": float(r["speedup"]),
                "efficiency_pct": float(r["efficiency_pct"]),
            })

    sizes = sorted(set(r["size"] for r in rows))
    omp_threads = [1, 2, 4, 8]

    fig, axes = plt.subplots(2, 2, figsize=(13, 10))

    # 1. Grid size vs Execution Time (Serial vs OpenMP 4T and 8T)
    ax = axes[0, 0]
    serial_times = [next(r["median_ms"] for r in rows if r["size"] == s and r["mode"] == "Serial") for s in sizes]
    ax.plot(sizes, serial_times, marker="o", linewidth=2, label="Serial")
    for t in [2, 4, 8]:
        t_times = [next(r["median_ms"] for r in rows if r["size"] == s and r["mode"] == "OpenMP" and r["threads"] == t) for s in sizes]
        ax.plot(sizes, t_times, marker="s", linewidth=2, label=f"OpenMP {t}T")
    ax.set_title("Grid Size vs Execution Time (Median)")
    ax.set_xlabel("Grid Dimension N (N x N)")
    ax.set_ylabel("Execution Time (ms)")
    ax.set_xticks(sizes)
    ax.grid(True, linestyle="--", alpha=0.5)
    ax.legend()

    # 2. Thread count vs Execution Time
    ax = axes[0, 1]
    for s in sizes:
        t_times = [next(r["median_ms"] for r in rows if r["size"] == s and r["mode"] == "OpenMP" and r["threads"] == t) for t in omp_threads]
        ax.plot(omp_threads, t_times, marker="o", linewidth=2, label=f"{s} x {s}")
    ax.set_title("Thread Count vs Execution Time (OpenMP)")
    ax.set_xlabel("OpenMP Thread Count")
    ax.set_ylabel("Execution Time (ms)")
    ax.set_xticks(omp_threads)
    ax.set_yscale("log")
    ax.grid(True, linestyle="--", alpha=0.5)
    ax.legend()

    # 3. Thread count vs Speedup
    ax = axes[1, 0]
    for s in sizes:
        speedups = [next(r["speedup"] for r in rows if r["size"] == s and r["mode"] == "OpenMP" and r["threads"] == t) for t in omp_threads]
        ax.plot(omp_threads, speedups, marker="o", linewidth=2, label=f"{s} x {s}")
    ax.plot(omp_threads, omp_threads, linestyle="--", color="gray", label="Ideal Linear Speedup")
    ax.set_title("Thread Count vs Speedup S(p) = T_serial / T_omp(p)")
    ax.set_xlabel("OpenMP Thread Count (p)")
    ax.set_ylabel("Speedup S(p)")
    ax.set_xticks(omp_threads)
    ax.grid(True, linestyle="--", alpha=0.5)
    ax.legend()

    # 4. Thread count vs Parallel Efficiency (%)
    ax = axes[1, 1]
    for s in sizes:
        effs = [next(r["efficiency_pct"] for r in rows if r["size"] == s and r["mode"] == "OpenMP" and r["threads"] == t) for t in omp_threads]
        ax.plot(omp_threads, effs, marker="o", linewidth=2, label=f"{s} x {s}")
    ax.axhline(100.0, linestyle="--", color="gray", label="Ideal 100%")
    ax.set_title("Thread Count vs Parallel Efficiency E(p) = S(p) / p")
    ax.set_xlabel("OpenMP Thread Count (p)")
    ax.set_ylabel("Parallel Efficiency (%)")
    ax.set_xticks(omp_threads)
    ax.set_ylim(0, 120)
    ax.grid(True, linestyle="--", alpha=0.5)
    ax.legend()

    fig.suptitle("Urban Heat Island Simulation — OpenMP Performance Analysis (500 Iterations)", fontsize=14)
    fig.tight_layout()
    fig.savefig(out_path, dpi=200)
    plt.close(fig)


def main() -> None:
    os.makedirs(PLOTS_DIR, exist_ok=True)

    mat_csv = os.path.join(CSV_DIR, "city_materials_256.csv")
    serial_csv = os.path.join(CSV_DIR, "serial_temp_256.csv")
    omp_csv = os.path.join(CSV_DIR, "omp_temp_256.csv")

    if os.path.exists(mat_csv):
        plot_material_map(mat_csv, os.path.join(PLOTS_DIR, "city_materials_256.png"))
        print("Saved:", os.path.join(PLOTS_DIR, "city_materials_256.png"))

    if os.path.exists(serial_csv):
        plot_temperature_heatmap(serial_csv, os.path.join(PLOTS_DIR, "temperature_heatmap_256.png"))
        print("Saved:", os.path.join(PLOTS_DIR, "temperature_heatmap_256.png"))

    if os.path.exists(serial_csv) and os.path.exists(omp_csv):
        plot_serial_vs_omp(serial_csv, omp_csv, os.path.join(PLOTS_DIR, "serial_vs_omp_comparison_256.png"))
        print("Saved:", os.path.join(PLOTS_DIR, "serial_vs_omp_comparison_256.png"))

    if os.path.exists(BENCH_CSV):
        plot_performance(BENCH_CSV, os.path.join(PLOTS_DIR, "performance_analysis.png"))
        print("Saved:", os.path.join(PLOTS_DIR, "performance_analysis.png"))


if __name__ == "__main__":
    main()
