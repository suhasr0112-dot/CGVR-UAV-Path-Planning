"""
Merges per-process-count MPI benchmark CSVs (results/benchmarks/mpi_p1.csv, mpi_p2.csv, mpi_p4.csv)
into results/benchmarks/mpi_benchmarks.json (served at /benchmark_data/mpi_benchmarks.json).
"""

import csv
import datetime
import json
import os

BENCH_DIR = os.path.join("results", "benchmarks")


def main() -> None:
    records = []
    for p in (1, 2, 4):
        csv_path = os.path.join(BENCH_DIR, f"mpi_p{p}.csv")
        if not os.path.exists(csv_path):
            continue
        with open(csv_path, "r", newline="") as f:
            reader = csv.DictReader(f)
            for row in reader:
                records.append({
                    "grid_size": int(row["grid_size"]),
                    "iterations": int(row["iterations"]),
                    "processes": int(row["processes"]),
                    "repeats": int(row.get("repeats", 3)),
                    "warmup": bool(int(row.get("warmup", 1))),
                    "serial_ms": float(row["serial_ms"]),
                    "min_ms": float(row["min_ms"]),
                    "median_ms": float(row.get("median_ms", row["avg_ms"])),
                    "avg_ms": float(row["avg_ms"]),
                    "max_ms": float(row["max_ms"]),
                    "speedup": float(row["speedup"]),
                    "efficiency_pct": float(row["efficiency_pct"]),
                    "max_abs_error": float(row["max_abs_error"]),
                    "mean_abs_error": float(row["mean_abs_error"]),
                    "rmse": float(row["rmse"]),
                    "status": row["valid"],
                    "timestamp": row["timestamp"],
                })

    records.sort(key=lambda r: (r["grid_size"], r["processes"]))
    payload = {
        "generated_at": datetime.datetime.now().isoformat(timespec="seconds"),
        "mpi_implementation": "Microsoft MPI (MS-MPI)",
        "methodology": {
            "warmup_runs": 1,
            "measured_repeats": 3,
            "primary_metric": "median_ms",
            "tolerance_c": 1e-12,
        },
        "process_counts_tested": sorted(list({r["processes"] for r in records})),
        "grid_sizes_tested": sorted(list({r["grid_size"] for r in records})),
        "records": records,
    }

    os.makedirs(BENCH_DIR, exist_ok=True)
    out_main = os.path.join(BENCH_DIR, "mpi_benchmarks.json")
    with open(out_main, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2)

    print(f"Wrote {len(records)} MPI benchmark records to {out_main}")


if __name__ == "__main__":
    main()
