#include "heat_solver.hpp"

#include <omp.h>
#include <utility>

namespace uhi {

namespace {

void preserve_boundary(std::vector<double>& buffer, int width, int height, double ambient_temp) {
    for (int col = 0; col < width; ++col) {
        buffer[col] = ambient_temp;
        buffer[(height - 1) * width + col] = ambient_temp;
    }
    for (int row = 1; row < height - 1; ++row) {
        buffer[row * width] = ambient_temp;
        buffer[row * width + (width - 1)] = ambient_temp;
    }
}

}  // namespace

void run_omp_simulation(CityGrid& grid, const SimulationConfig& cfg, int num_threads) {
    const int H = grid.height;
    const int W = grid.width;

    if (H < 3 || W < 3) {
        return;
    }

    const int threads = (num_threads > 0) ? num_threads : omp_get_max_threads();

    // Ensure outer boundary starts at ambient_temp in both buffers.
    preserve_boundary(grid.current, W, H, cfg.ambient_temp);
    preserve_boundary(grid.next, W, H, cfg.ambient_temp);

    // Fork the OpenMP thread team once outside the time-step loop to avoid
    // repeated thread creation/destruction overhead every iteration.
    #pragma omp parallel num_threads(threads)
    {
        for (int step = 0; step < cfg.iterations; ++step) {
            // Static schedule assigns contiguous row blocks to each thread.
            // Threads read only from grid.current and write to disjoint rows in grid.next.
            // Implicit barrier at the end of 'omp for' guarantees all writes to
            // grid.next complete before any thread reaches the buffer swap.
            #pragma omp for schedule(static)
            for (int row = 1; row < H - 1; ++row) {
                for (int col = 1; col < W - 1; ++col) {
                    grid.next[grid.index(row, col)] = compute_next_cell(grid, cfg, row, col);
                }
            }

            // One thread swaps the double buffers and preserves boundary cells in the
            // new write buffer. Implicit barrier at the end of 'omp single' ensures
            // all threads see the swapped buffers before starting the next step.
            #pragma omp single
            {
                std::swap(grid.current, grid.next);
                preserve_boundary(grid.next, W, H, cfg.ambient_temp);
            }
        }
    }
}

}  // namespace uhi
