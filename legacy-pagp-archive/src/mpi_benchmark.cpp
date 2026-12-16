#include "city_grid.hpp"
#include "heat_solver.hpp"
#include "mpi_solver.hpp"
#include "simulation_config.hpp"

#include <mpi.h>
#include <algorithm>
#include <array>
#include <chrono>
#include <cmath>
#include <cstdlib>
#include <ctime>
#include <filesystem>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <numeric>
#include <sstream>
#include <string>
#include <vector>

namespace fs = std::filesystem;

namespace {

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

ErrorMetrics compute_errors(const uhi::CityGrid& serial_ref, const uhi::CityGrid& mpi_grid) {
    ErrorMetrics err;
    const std::size_t n = serial_ref.current.size();
    if (n == 0 || mpi_grid.current.size() != n) return err;

    double sum_abs = 0.0;
    double sum_sq = 0.0;
    for (std::size_t i = 0; i < n; ++i) {
        const double d = std::abs(serial_ref.current[i] - mpi_grid.current[i]);
        err.max_abs_error = std::max(err.max_abs_error, d);
        sum_abs += d;
        sum_sq += d * d;
    }
    err.mean_abs_error = sum_abs / static_cast<double>(n);
    err.rmse = std::sqrt(sum_sq / static_cast<double>(n));
    return err;
}

std::string current_iso_timestamp() {
    std::time_t now = std::time(nullptr);
    std::tm tm_buf{};
#ifdef _WIN32
    localtime_s(&tm_buf, &now);
#else
    localtime_r(&now, &tm_buf);
#endif
    char buf[32];
    std::strftime(buf, sizeof(buf), "%Y-%m-%dT%H:%M:%S", &tm_buf);
    return std::string(buf);
}

void print_usage(const char* prog) {
    std::cout << "Usage: mpiexec -n <P> " << prog << " [options]\n"
              << "  --size <N>       Grid width and height (default: 256)\n"
              << "  --steps <K>      Iterations (default: 500)\n"
              << "  --seed <S>       City seed (default: 42)\n"
              << "  --export         Export rank-0 CSV to results/csv/mpi_temp_<N>.csv\n"
              << "  --benchmark      Run 256, 512, 1024, 2048 benchmark and write CSV\n"
              << "  --repeats <R>    Override benchmark repeats per grid\n";
}

}  // namespace

int main(int argc, char* argv[]) {
    MPI_Init(&argc, &argv);

    int rank = 0;
    int comm_size = 1;
    MPI_Comm_rank(MPI_COMM_WORLD, &rank);
    MPI_Comm_size(MPI_COMM_WORLD, &comm_size);

    uhi::SimulationConfig cfg;
    bool benchmark_mode = false;
    bool export_csv = false;
    int override_repeats = 0;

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
        } else if (arg == "--repeats" && i + 1 < argc) {
            override_repeats = std::atoi(argv[++i]);
        } else if (arg == "--benchmark") {
            benchmark_mode = true;
        } else if (arg == "--export") {
            export_csv = true;
        } else if (arg == "--help") {
            if (rank == 0) print_usage(argv[0]);
            MPI_Finalize();
            return 0;
        }
    }

    constexpr double kTolerance = 1e-12;

    if (!benchmark_mode) {
        uhi::CityGrid serial_ref;
        uhi::CityGrid mpi_grid;
        double serial_ms = 0.0;

        if (rank == 0) {
            uhi::initialize_city_grid(serial_ref, cfg);
            uhi::initialize_city_grid(mpi_grid, cfg);

            const auto s0 = std::chrono::steady_clock::now();
            uhi::run_serial_simulation(serial_ref, cfg);
            const auto s1 = std::chrono::steady_clock::now();
            serial_ms = std::chrono::duration<double, std::milli>(s1 - s0).count();
        }

        double mpi_ms = 0.0;
        uhi::run_mpi_simulation(mpi_grid, cfg, &mpi_ms);

        int exit_code = 0;
        if (rank == 0) {
            const uhi::ValidationStats v_stats = uhi::validate_grid(mpi_grid, cfg);
            const ErrorMetrics err = compute_errors(serial_ref, mpi_grid);
            const bool passed = v_stats.all_finite && v_stats.within_bounds &&
                                v_stats.boundary_preserved && (err.max_abs_error <= kTolerance);

            const double speedup = (mpi_ms > 0.0) ? (serial_ms / mpi_ms) : 0.0;
            const double eff_pct = (speedup / static_cast<double>(comm_size)) * 100.0;

            std::cout << "=== MPI Heat Island Simulation (np=" << comm_size << ") ===\n";
            std::cout << "Grid: " << cfg.width << "x" << cfg.height
                      << " | Steps: " << cfg.iterations << " | Seed: " << cfg.seed << "\n";
            std::cout << std::fixed << std::setprecision(4);
            std::cout << "Serial Time   : " << serial_ms << " ms\n";
            std::cout << "MPI Max Time  : " << mpi_ms << " ms\n";
            std::cout << std::setprecision(2);
            std::cout << "Speedup       : " << speedup << "x | Efficiency: " << eff_pct << "%\n";
            std::cout << std::scientific << std::setprecision(3);
            std::cout << "Max Abs Error : " << err.max_abs_error << " C\n";
            std::cout << "Mean Abs Error: " << err.mean_abs_error << " C\n";
            std::cout << "RMSE          : " << err.rmse << " C\n";
            std::cout << "Validation    : " << (passed ? "PASS" : "FAIL") << "\n";

            if (export_csv) {
                fs::create_directories("results/csv");
                const std::string out_path = "results/csv/mpi_temp_" + std::to_string(cfg.width) + ".csv";
                uhi::export_temperature_csv(mpi_grid, out_path);
                std::cout << "Exported: " << out_path << "\n";
            }
            if (!passed) exit_code = 1;
        }

        MPI_Finalize();
        return exit_code;
    }

    // Benchmark suite mode across 256, 512, 1024, 2048 for current comm_size
    constexpr std::array<int, 4> kGridSizes = {256, 512, 1024, 2048};
    constexpr int kBenchIterations = 500;
    constexpr unsigned int kBenchSeed = 42;

    std::ofstream csv;
    if (rank == 0) {
        fs::create_directories("results/benchmarks");
        const std::string csv_path = "results/benchmarks/mpi_p" + std::to_string(comm_size) + ".csv";
        csv.open(csv_path);
        csv << "grid_size,iterations,processes,repeats,warmup,serial_ms,min_ms,median_ms,avg_ms,max_ms,speedup,efficiency_pct,max_abs_error,mean_abs_error,rmse,valid,timestamp\n";
        std::cout << "=== MPI Benchmark Suite (processes=" << comm_size << ", steps=" << kBenchIterations
                  << ", warmup=1, repeats=3, metric=median) ===\n";
    }

    int overall_ok = 1;
    const std::string ts = current_iso_timestamp();

    for (int size : kGridSizes) {
        uhi::SimulationConfig bcfg;
        bcfg.width = size;
        bcfg.height = size;
        bcfg.iterations = kBenchIterations;
        bcfg.seed = kBenchSeed;

        const int repeats = (override_repeats > 0) ? override_repeats : 3;
        constexpr bool warmup = true;

        uhi::CityGrid serial_ref;
        uhi::CityGrid mpi_grid;
        double serial_ms = 0.0;

        if (rank == 0) {
            if (warmup) {
                uhi::CityGrid serial_warm;
                uhi::initialize_city_grid(serial_warm, bcfg);
                uhi::run_serial_simulation(serial_warm, bcfg);
            }
            std::vector<double> serial_samples;
            serial_samples.reserve(static_cast<std::size_t>(repeats));
            for (int r = 0; r < repeats; ++r) {
                uhi::CityGrid work_serial;
                uhi::initialize_city_grid(work_serial, bcfg);
                const auto s0 = std::chrono::steady_clock::now();
                uhi::run_serial_simulation(work_serial, bcfg);
                const auto s1 = std::chrono::steady_clock::now();
                serial_samples.push_back(std::chrono::duration<double, std::milli>(s1 - s0).count());
                if (r == repeats - 1) {
                    serial_ref = std::move(work_serial);
                }
            }
            serial_ms = compute_median(std::move(serial_samples));
        }

        if (warmup) {
            if (rank == 0) uhi::initialize_city_grid(mpi_grid, bcfg);
            double dummy_ms = 0.0;
            uhi::run_mpi_simulation(mpi_grid, bcfg, &dummy_ms);
        }

        std::vector<double> samples;
        samples.reserve(static_cast<std::size_t>(repeats));

        for (int r = 0; r < repeats; ++r) {
            if (rank == 0) uhi::initialize_city_grid(mpi_grid, bcfg);
            double run_ms = 0.0;
            uhi::run_mpi_simulation(mpi_grid, bcfg, &run_ms);
            samples.push_back(run_ms);
        }

        if (rank == 0) {
            const double min_ms = *std::min_element(samples.begin(), samples.end());
            const double max_ms = *std::max_element(samples.begin(), samples.end());
            const double avg_ms = std::accumulate(samples.begin(), samples.end(), 0.0) / static_cast<double>(samples.size());
            const double median_ms = compute_median(samples);
            const double speedup = (median_ms > 0.0) ? (serial_ms / median_ms) : 0.0;
            const double eff_pct = (speedup / static_cast<double>(comm_size)) * 100.0;

            const uhi::ValidationStats v_stats = uhi::validate_grid(mpi_grid, bcfg);
            const ErrorMetrics err = compute_errors(serial_ref, mpi_grid);
            const bool passed = v_stats.all_finite && v_stats.within_bounds &&
                                v_stats.boundary_preserved && (err.max_abs_error <= kTolerance);
            if (!passed) overall_ok = 0;

            csv << size << "," << kBenchIterations << "," << comm_size << "," << repeats << ",1,"
                << std::fixed << std::setprecision(4) << serial_ms << ","
                << min_ms << "," << median_ms << "," << avg_ms << "," << max_ms << ","
                << speedup << "," << std::setprecision(2) << eff_pct << ","
                << std::scientific << std::setprecision(3) << err.max_abs_error << ","
                << err.mean_abs_error << "," << err.rmse << ","
                << (passed ? "PASS" : "FAIL") << "," << ts << "\n";

            std::cout << std::fixed << std::setprecision(2);
            std::cout << "  " << std::setw(4) << size << "x" << std::setw(4) << size
                      << " | Serial(med): " << std::setw(9) << serial_ms << " ms"
                      << " | MPI(" << comm_size << "P) Med: " << std::setw(9) << median_ms << " ms"
                      << " | Speedup: " << std::setw(5) << speedup << "x"
                      << " | Eff: " << std::setw(6) << eff_pct << "%"
                      << " | MaxErr: " << std::scientific << std::setprecision(2) << err.max_abs_error
                      << " | " << (passed ? "PASS" : "FAIL") << "\n";
        }
    }

    if (rank == 0) {
        csv.close();
        std::cout << "Saved results/benchmarks/mpi_p" << comm_size << ".csv\n";
    }

    MPI_Bcast(&overall_ok, 1, MPI_INT, 0, MPI_COMM_WORLD);
    MPI_Finalize();
    return overall_ok ? 0 : 1;
}
