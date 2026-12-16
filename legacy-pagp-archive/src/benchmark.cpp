#include "city_grid.hpp"
#include "heat_solver.hpp"
#include "simulation_config.hpp"

#include <algorithm>
#include <array>
#include <chrono>
#include <cmath>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <numeric>
#include <string>
#include <vector>

namespace {

struct TimingStats {
    double median_ms = 0.0;
    double min_ms = 0.0;
    double avg_ms = 0.0;
};

struct ErrorMetrics {
    double max_abs_error = 0.0;
    double mean_abs_error = 0.0;
    double rmse = 0.0;
};

double compute_median(std::vector<double> values) {
    std::sort(values.begin(), values.end());
    const std::size_t n = values.size();
    if (n % 2 == 1) {
        return values[n / 2];
    }
    return 0.5 * (values[n / 2 - 1] + values[n / 2]);
}

ErrorMetrics compute_errors(const uhi::CityGrid& a, const uhi::CityGrid& b) {
    ErrorMetrics err;
    const std::size_t n = a.current.size();
    if (n == 0 || b.current.size() != n) return err;

    double sum_abs = 0.0;
    double sum_sq = 0.0;
    for (std::size_t i = 0; i < n; ++i) {
        const double d = std::abs(a.current[i] - b.current[i]);
        err.max_abs_error = std::max(err.max_abs_error, d);
        sum_abs += d;
        sum_sq += d * d;
    }
    err.mean_abs_error = sum_abs / static_cast<double>(n);
    err.rmse = std::sqrt(sum_sq / static_cast<double>(n));
    return err;
}

template <typename Fn>
TimingStats measure_timing_ms(const uhi::CityGrid& initial_grid,
                              int repeats,
                              bool warmup,
                              Fn&& solver_fn,
                              uhi::CityGrid& out_final_grid) {
    if (warmup) {
        uhi::CityGrid warm = initial_grid;
        solver_fn(warm);
    }

    std::vector<double> samples;
    samples.reserve(static_cast<std::size_t>(repeats));

    for (int r = 0; r < repeats; ++r) {
        uhi::CityGrid work = initial_grid;
        const auto t0 = std::chrono::steady_clock::now();
        solver_fn(work);
        const auto t1 = std::chrono::steady_clock::now();
        samples.push_back(std::chrono::duration<double, std::milli>(t1 - t0).count());
        if (r == repeats - 1) {
            out_final_grid = std::move(work);
        }
    }

    TimingStats stats;
    stats.min_ms = *std::min_element(samples.begin(), samples.end());
    stats.avg_ms = std::accumulate(samples.begin(), samples.end(), 0.0) / static_cast<double>(samples.size());
    stats.median_ms = compute_median(std::move(samples));
    return stats;
}

}  // namespace

int main() {
    constexpr std::array<int, 4> kGridSizes = {256, 512, 1024, 2048};
    constexpr std::array<int, 4> kThreadCounts = {1, 2, 4, 8};
    constexpr int kIterations = 500;
    constexpr unsigned int kSeed = 42;
    constexpr double kTolerance = 1e-12;

    const std::string csv_path = "results/benchmarks/benchmark_results.csv";
    std::ofstream csv(csv_path);
    if (!csv.is_open()) {
        std::cerr << "Failed to open " << csv_path << " for writing.\n";
        return 1;
    }

    csv << "grid_size,iterations,mode,threads,repeats,warmup,median_ms,min_ms,avg_ms,speedup,efficiency_pct,max_abs_error,mean_abs_error,rmse,valid\n";

    std::cout << "=== Urban Heat Island Benchmark Suite (Serial vs OpenMP) ===\n";
    std::cout << "Iterations: " << kIterations << " | Seed: " << kSeed
              << " | Methodology: 1 warmup + 3 repeats (median)\n";
    std::cout << "Timing excludes initialization, memory allocation, validation, and CSV I/O.\n\n";

    bool all_ok = true;

    for (int size : kGridSizes) {
        uhi::SimulationConfig cfg;
        cfg.width = size;
        cfg.height = size;
        cfg.iterations = kIterations;
        cfg.seed = kSeed;

        constexpr int repeats = 3;
        constexpr bool warmup = true;

        // Initialize once outside timing.
        uhi::CityGrid base_grid;
        uhi::initialize_city_grid(base_grid, cfg);

        uhi::CityGrid serial_final;
        const TimingStats serial_timing = measure_timing_ms(
            base_grid, repeats, warmup,
            [&cfg](uhi::CityGrid& g) { uhi::run_serial_simulation(g, cfg); },
            serial_final);
        const double serial_ms = serial_timing.median_ms;

        const uhi::ValidationStats s_stats = uhi::validate_grid(serial_final, cfg);
        const bool s_valid = s_stats.all_finite && s_stats.within_bounds && s_stats.boundary_preserved;
        all_ok &= s_valid;

        csv << size << "," << kIterations << ",Serial,1," << repeats << ",1,"
            << std::fixed << std::setprecision(4) << serial_timing.median_ms << ","
            << serial_timing.min_ms << "," << serial_timing.avg_ms
            << ",1.0000,100.00,0.000e+00,0.000e+00,0.000e+00," << (s_valid ? "PASS" : "FAIL") << "\n";

        std::cout << "--- Grid: " << size << " x " << size
                  << " (repeats=" << repeats << ", warmup=yes) ---\n";
        std::cout << std::fixed << std::setprecision(2);
        std::cout << "  Serial     : " << std::setw(10) << serial_ms << " ms | Speedup: 1.00x | Eff: 100.0% | Valid: "
                  << (s_valid ? "PASS" : "FAIL") << "\n";

        for (int threads : kThreadCounts) {
            uhi::CityGrid omp_final;
            const TimingStats omp_timing = measure_timing_ms(
                base_grid, repeats, warmup,
                [&cfg, threads](uhi::CityGrid& g) { uhi::run_omp_simulation(g, cfg, threads); },
                omp_final);
            const double omp_ms = omp_timing.median_ms;

            const uhi::ValidationStats p_stats = uhi::validate_grid(omp_final, cfg);
            const ErrorMetrics err = compute_errors(serial_final, omp_final);
            const bool p_valid = p_stats.all_finite &&
                                 p_stats.within_bounds &&
                                 p_stats.boundary_preserved &&
                                 (err.max_abs_error <= kTolerance);
            all_ok &= p_valid;

            const double speedup = serial_ms / omp_ms;
            const double eff_pct = (speedup / static_cast<double>(threads)) * 100.0;

            csv << size << "," << kIterations << ",OpenMP," << threads << "," << repeats << ",1,"
                << std::fixed << std::setprecision(4) << omp_timing.median_ms << ","
                << omp_timing.min_ms << "," << omp_timing.avg_ms << ","
                << std::setprecision(4) << speedup << ","
                << std::setprecision(2) << eff_pct << ","
                << std::scientific << std::setprecision(3) << err.max_abs_error << ","
                << err.mean_abs_error << "," << err.rmse << ","
                << (p_valid ? "PASS" : "FAIL") << "\n";

            std::cout << std::fixed << std::setprecision(2);
            std::cout << "  OpenMP " << threads << "T  : " << std::setw(10) << omp_ms
                      << " ms | Speedup: " << std::setw(5) << speedup << "x"
                      << " | Eff: " << std::setw(6) << eff_pct << "%"
                      << " | MaxErr: " << std::scientific << std::setprecision(2) << err.max_abs_error
                      << " | Valid: " << (p_valid ? "PASS" : "FAIL") << "\n";
        }
        std::cout << "\n";
    }

    csv.close();
    std::cout << "Benchmark CSV saved to " << csv_path << "\n";
    std::cout << "Overall Benchmark Validation: " << (all_ok ? "ALL PASSED" : "FAILED") << "\n";
    return all_ok ? 0 : 1;
}
