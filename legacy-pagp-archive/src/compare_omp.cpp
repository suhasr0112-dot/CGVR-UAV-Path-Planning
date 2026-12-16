#include "city_grid.hpp"
#include "heat_solver.hpp"
#include "simulation_config.hpp"

#include <algorithm>
#include <array>
#include <chrono>
#include <cmath>
#include <cstdlib>
#include <iomanip>
#include <iostream>
#include <string>

namespace {

struct EquivalenceResult {
    double max_abs_error = 0.0;
    double mean_abs_error = 0.0;
    bool within_tolerance = false;
};

EquivalenceResult compare_grids(const uhi::CityGrid& a,
                                const uhi::CityGrid& b,
                                double tolerance) {
    EquivalenceResult res;
    if (a.current.size() != b.current.size() || a.current.empty()) {
        return res;
    }

    double sum_abs_err = 0.0;
    for (std::size_t i = 0; i < a.current.size(); ++i) {
        const double err = std::abs(a.current[i] - b.current[i]);
        res.max_abs_error = std::max(res.max_abs_error, err);
        sum_abs_err += err;
    }
    res.mean_abs_error = sum_abs_err / static_cast<double>(a.current.size());
    res.within_tolerance = (res.max_abs_error <= tolerance);
    return res;
}

void print_usage(const char* prog_name) {
    std::cout << "Usage: " << prog_name << " [options]\n"
              << "Options:\n"
              << "  --size <N>     Set grid width and height to N (default: 256)\n"
              << "  --steps <K>    Set number of iterations (default: 500)\n"
              << "  --seed <S>     Set deterministic city layout seed (default: 42)\n"
              << "  --export       Export serial/OMP CSVs & metadata to results/csv/\n"
              << "  --help         Show this help message\n";
}

}  // namespace

int main(int argc, char* argv[]) {
    uhi::SimulationConfig cfg;
    bool export_csv = false;

    for (int i = 1; i < argc; ++i) {
        const std::string arg = argv[i];
        if (arg == "--size" && i + 1 < argc) {
            const int n = std::atoi(argv[++i]);
            cfg.width = n;
            cfg.height = n;
        } else if (arg == "--steps" && i + 1 < argc) {
            cfg.iterations = std::atoi(argv[++i]);
        } else if (arg == "--seed" && i + 1 < argc) {
            cfg.seed = static_cast<unsigned int>(std::strtoul(argv[++i], nullptr, 10));
        } else if (arg == "--export") {
            export_csv = true;
        } else if (arg == "--help") {
            print_usage(argv[0]);
            return 0;
        } else {
            std::cerr << "Unknown or incomplete option: " << arg << "\n";
            print_usage(argv[0]);
            return 1;
        }
    }

    if (cfg.width < 3 || cfg.height < 3 || cfg.iterations < 0 || !uhi::is_numerically_stable(cfg)) {
        std::cerr << "Invalid or unstable simulation configuration.\n";
        return 1;
    }

    constexpr double kTolerance = 1e-12;
    constexpr std::array<int, 4> kThreadCounts = {1, 2, 4, 8};

    std::cout << "=== Serial vs OpenMP Correctness & Equivalence Comparison ===\n";
    std::cout << "Grid Size : " << cfg.width << " x " << cfg.height << "\n";
    std::cout << "Iterations: " << cfg.iterations << "\n";
    std::cout << "Seed      : " << cfg.seed << "\n";
    std::cout << "Tolerance : " << kTolerance << " C\n\n";

    // --- Serial baseline ---
    uhi::CityGrid serial_grid;
    uhi::initialize_city_grid(serial_grid, cfg);

    // Keep a snapshot of initial state to verify identical initial conditions.
    const uhi::CityGrid initial_reference = serial_grid;

    const auto s_start = std::chrono::steady_clock::now();
    uhi::run_serial_simulation(serial_grid, cfg);
    const auto s_end = std::chrono::steady_clock::now();
    const double serial_ms = std::chrono::duration<double, std::milli>(s_end - s_start).count();

    const uhi::ValidationStats serial_stats = uhi::validate_grid(serial_grid, cfg);
    const bool serial_valid = serial_stats.all_finite &&
                              serial_stats.within_bounds &&
                              serial_stats.boundary_preserved;

    std::cout << std::fixed << std::setprecision(4);
    std::cout << "Serial Baseline: " << serial_ms << " ms | "
              << "Min: " << serial_stats.min_temp << " C | "
              << "Max: " << serial_stats.max_temp << " C | "
              << "Avg: " << serial_stats.avg_temp << " C | "
              << "Valid: " << (serial_valid ? "PASS" : "FAIL") << "\n\n";

    std::cout << std::left
              << std::setw(9)  << "Threads"
              << std::setw(13) << "Time (ms)"
              << std::setw(10) << "Speedup"
              << std::setw(14) << "Max Abs Err"
              << std::setw(14) << "Mean Abs Err"
              << std::setw(10) << "Boundary"
              << std::setw(10) << "Equiv"
              << std::setw(10) << "Overall" << "\n";
    std::cout << std::string(90, '-') << "\n";

    bool all_passed = serial_valid;
    uhi::CityGrid last_omp_grid;

    for (int threads : kThreadCounts) {
        uhi::CityGrid omp_grid;
        uhi::initialize_city_grid(omp_grid, cfg);

        const bool init_identical =
            (omp_grid.materials == initial_reference.materials) &&
            (omp_grid.current == initial_reference.current);

        const auto p_start = std::chrono::steady_clock::now();
        uhi::run_omp_simulation(omp_grid, cfg, threads);
        const auto p_end = std::chrono::steady_clock::now();
        const double omp_ms = std::chrono::duration<double, std::milli>(p_end - p_start).count();

        const uhi::ValidationStats omp_stats = uhi::validate_grid(omp_grid, cfg);
        const bool omp_valid = omp_stats.all_finite &&
                               omp_stats.within_bounds &&
                               omp_stats.boundary_preserved;

        const EquivalenceResult eq = compare_grids(serial_grid, omp_grid, kTolerance);
        const double speedup = serial_ms / omp_ms;
        const bool passed = init_identical && omp_valid && eq.within_tolerance;
        all_passed &= passed;

        std::cout << std::left << std::setw(9) << threads
                  << std::fixed << std::setprecision(3) << std::setw(13) << omp_ms
                  << std::setprecision(2) << std::setw(10) << (std::to_string(speedup).substr(0, 4) + "x")
                  << std::scientific << std::setprecision(3) << std::setw(14) << eq.max_abs_error
                  << std::setw(14) << eq.mean_abs_error
                  << std::setw(10) << (omp_stats.boundary_preserved ? "PASS" : "FAIL")
                  << std::setw(10) << (eq.within_tolerance ? "PASS" : "FAIL")
                  << std::setw(10) << (passed ? "PASS" : "FAIL") << "\n";

        if (threads == 8) {
            last_omp_grid = std::move(omp_grid);
        }
    }

    if (export_csv) {
        const std::string tag = std::to_string(cfg.width);
        const std::string serial_path = "results/csv/serial_temp_" + tag + ".csv";
        const std::string omp_path    = "results/csv/omp_temp_" + tag + ".csv";
        const std::string mat_path    = "results/csv/city_materials_" + tag + ".csv";
        const std::string meta_path   = "results/csv/metadata_" + tag + ".json";

        const bool ok1 = uhi::export_temperature_csv(serial_grid, serial_path);
        const bool ok2 = uhi::export_temperature_csv(last_omp_grid, omp_path);
        const bool ok3 = uhi::export_materials_csv(serial_grid, mat_path);
        const bool ok4 = uhi::export_metadata_json(cfg, meta_path);

        if (ok1 && ok2 && ok3 && ok4) {
            std::cout << "\nExported CSVs & metadata to results/csv/\n";
        } else {
            std::cerr << "\nError: Failed to export CSVs to results/csv/\n";
            return 1;
        }
    }

    std::cout << "\nOverall Correctness Result: "
              << (all_passed ? "ALL PASSED" : "FAILED") << "\n";
    return all_passed ? 0 : 1;
}
