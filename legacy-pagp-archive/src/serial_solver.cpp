#include "heat_solver.hpp"

#include <utility>

namespace uhi {

void run_serial_simulation(CityGrid& grid, const SimulationConfig& cfg) {
    const int H = grid.height;
    const int W = grid.width;

    if (H < 3 || W < 3) {
        return;
    }

    for (int step = 0; step < cfg.iterations; ++step) {
        // Explicitly preserve all outer boundary cells at ambient_temp.
        for (int col = 0; col < W; ++col) {
            grid.next[grid.index(0, col)] = cfg.ambient_temp;
            grid.next[grid.index(H - 1, col)] = cfg.ambient_temp;
        }
        for (int row = 1; row < H - 1; ++row) {
            grid.next[grid.index(row, 0)] = cfg.ambient_temp;
            grid.next[grid.index(row, W - 1)] = cfg.ambient_temp;
        }

        // Update interior cells only using the shared 4-neighbor stencil.
        for (int row = 1; row < H - 1; ++row) {
            for (int col = 1; col < W - 1; ++col) {
                grid.next[grid.index(row, col)] = compute_next_cell(grid, cfg, row, col);
            }
        }

        // Double-buffering swap: O(1) pointer swap, no data copy.
        std::swap(grid.current, grid.next);
    }
}

}  // namespace uhi
