#include "heat_solver.hpp"

#include <algorithm>
#include <cmath>
#include <cstddef>
#include <limits>

namespace uhi {

ValidationStats validate_grid(const CityGrid& grid, const SimulationConfig& cfg) {
    ValidationStats stats;
    if (grid.current.empty()) {
        return stats;
    }

    const double min_expected = cfg.ambient_temp - 1e-9;
    const double max_expected = max_equilibrium_temp(cfg) + 1e-9;

    stats.min_temp = std::numeric_limits<double>::infinity();
    stats.max_temp = -std::numeric_limits<double>::infinity();
    stats.all_finite = true;
    stats.within_bounds = true;
    stats.boundary_preserved = true;

    double sum = 0.0;
    const int H = grid.height;
    const int W = grid.width;

    for (int row = 0; row < H; ++row) {
        for (int col = 0; col < W; ++col) {
            const double val = grid.current[grid.index(row, col)];

            if (!std::isfinite(val)) {
                stats.all_finite = false;
                stats.within_bounds = false;
                continue;
            }

            stats.min_temp = std::min(stats.min_temp, val);
            stats.max_temp = std::max(stats.max_temp, val);
            sum += val;

            if (val < min_expected || val > max_expected) {
                stats.within_bounds = false;
            }

            const bool is_boundary = (row == 0 || row == H - 1 || col == 0 || col == W - 1);
            if (is_boundary && std::abs(val - cfg.ambient_temp) > 1e-12) {
                stats.boundary_preserved = false;
            }
        }
    }

    stats.avg_temp = sum / static_cast<double>(grid.current.size());
    return stats;
}

}  // namespace uhi
