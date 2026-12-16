#pragma once

#include "city_grid.hpp"
#include "simulation_config.hpp"
#include <cstddef>
#include <string>

namespace uhi {

// Pure cell-update arithmetic shared across Serial, OpenMP, and MPI solvers.
inline double compute_cell_from_values(double t_center,
                                       double t_up,
                                       double t_down,
                                       double t_left,
                                       double t_right,
                                       MaterialType material,
                                       const SimulationConfig& cfg) {
    const auto mat_index = static_cast<std::size_t>(material);
    const MaterialProperties& props = kDefaultMaterials[mat_index];

    const double r = cfg.alpha * cfg.dt / (cfg.dx * cfg.dx);
    const double diffusion = r * (t_up + t_down + t_left + t_right - 4.0 * t_center);
    const double heating   = cfg.enable_heating ? (cfg.dt * props.absorption_q) : 0.0;
    const double cooling   = cfg.dt * props.cooling_gamma * (t_center - cfg.ambient_temp);

    return t_center + diffusion + heating - cooling;
}

// Shared 4-neighbor finite-difference update equation for a single interior cell.
// Both the serial solver and OpenMP solver call this exact function.
inline double compute_next_cell(const CityGrid& grid,
                                const SimulationConfig& cfg,
                                int row,
                                int col) {
    const int idx = grid.index(row, col);
    return compute_cell_from_values(
        grid.current[idx],
        grid.current[grid.index(row - 1, col)],
        grid.current[grid.index(row + 1, col)],
        grid.current[grid.index(row, col - 1)],
        grid.current[grid.index(row, col + 1)],
        grid.materials[idx],
        cfg
    );
}

// Runs the sequential simulation for cfg.iterations steps using double buffering.
void run_serial_simulation(CityGrid& grid, const SimulationConfig& cfg);

// Runs the OpenMP parallel simulation for cfg.iterations steps using double buffering.
// If num_threads > 0, sets the OpenMP team size to num_threads.
void run_omp_simulation(CityGrid& grid, const SimulationConfig& cfg, int num_threads = 0);

// Summary statistics produced by numerical validation.
struct ValidationStats {
    double min_temp = 0.0;
    double max_temp = 0.0;
    double avg_temp = 0.0;
    bool all_finite = false;
    bool within_bounds = false;
    bool boundary_preserved = false;
};

// Inspects grid.current for min/max/avg temperatures, NaN/Inf, bounds, and boundary values.
ValidationStats validate_grid(const CityGrid& grid, const SimulationConfig& cfg);

// Exports the final temperature grid and material map to CSV files (untimed).
bool export_temperature_csv(const CityGrid& grid, const std::string& filepath);
bool export_materials_csv(const CityGrid& grid, const std::string& filepath);

// Exports simulation metadata and material ID mapping as JSON for the Three.js dashboard / external tools.
bool export_metadata_json(const SimulationConfig& cfg, const std::string& filepath);

}  // namespace uhi
