#include "city_grid.hpp"
#include "heat_solver.hpp"
#include "simulation_config.hpp"

#include <chrono>
#include <cstdlib>
#include <iomanip>
#include <iostream>
#include <string>

namespace {

void print_usage(const char* prog_name) {
    std::cout << "Usage: " << prog_name << " [options]\n"
              << "Options:\n"
              << "  --size <N>     Set grid width and height to N (default: 256)\n"
              << "  --steps <K>    Set number of iterations (default: 500)\n"
              << "  --seed <S>     Set deterministic city layout seed (default: 42)\n"
              << "  --export       Export temperature and material CSVs to results/\n"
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

    if (cfg.width < 3 || cfg.height < 3 || cfg.iterations < 0) {
        std::cerr << "Invalid grid size or iteration count.\n";
        return 1;
    }

    if (!uhi::is_numerically_stable(cfg)) {
        std::cerr << "Error: Simulation parameters violate numerical stability condition.\n";
        return 1;
    }

    std::cout << "=== Urban Heat Island Simulation (Serial C++17) ===\n";
    std::cout << "Grid Size   : " << cfg.width << " x " << cfg.height << " (abstract units)\n";
    std::cout << "Iterations  : " << cfg.iterations << "\n";
    std::cout << "Seed        : " << cfg.seed << "\n";
    std::cout << "Ambient Temp: " << cfg.ambient_temp << " C (initial & fixed boundary)\n";
    std::cout << "Parameters  : alpha=" << cfg.alpha << ", dt=" << cfg.dt
              << ", dx=" << cfg.dx << " (illustrative)\n\n";

    // Phase 1: Initialization (untimed)
    uhi::CityGrid grid;
    uhi::initialize_city_grid(grid, cfg);

    // Phase 2: Computation (strictly timed, no I/O or validation inside)
    const auto t_start = std::chrono::steady_clock::now();
    uhi::run_serial_simulation(grid, cfg);
    const auto t_end = std::chrono::steady_clock::now();

    const std::chrono::duration<double, std::milli> elapsed_ms = t_end - t_start;

    // Phase 3: Numerical Validation (untimed)
    const uhi::ValidationStats stats = uhi::validate_grid(grid, cfg);

    std::cout << std::fixed << std::setprecision(4);
    std::cout << "Compute Time: " << elapsed_ms.count() << " ms ("
              << (elapsed_ms.count() / 1000.0) << " s)\n";
    std::cout << "Min Temp    : " << stats.min_temp << " C\n";
    std::cout << "Max Temp    : " << stats.max_temp << " C\n";
    std::cout << "Avg Temp    : " << stats.avg_temp << " C\n";
    std::cout << "All Finite  : " << (stats.all_finite ? "PASS" : "FAIL") << "\n";
    std::cout << "In Bounds   : " << (stats.within_bounds ? "PASS" : "FAIL") << "\n";
    std::cout << "Boundary 27C: " << (stats.boundary_preserved ? "PASS" : "FAIL") << "\n";

    // Phase 4: CSV Export (untimed, optional)
    if (export_csv) {
        const std::string size_tag = std::to_string(cfg.width);
        const std::string temp_path = "results/serial_temp_" + size_tag + ".csv";
        const std::string mat_path = "results/city_materials_" + size_tag + ".csv";

        const bool ok_temp = uhi::export_temperature_csv(grid, temp_path);
        const bool ok_mat = uhi::export_materials_csv(grid, mat_path);

        if (ok_temp && ok_mat) {
            std::cout << "Exported CSVs: " << temp_path << ", " << mat_path << "\n";
        } else {
            std::cerr << "Warning: Failed to export CSV files to results/\n";
            return 1;
        }
    }

    return (stats.all_finite && stats.within_bounds && stats.boundary_preserved) ? 0 : 1;
}
