#include "mpi_solver.hpp"
#include "heat_solver.hpp"

#include <mpi.h>
#include <algorithm>
#include <cstdint>
#include <utility>
#include <vector>

namespace uhi {

void run_mpi_simulation(CityGrid& root_grid,
                        const SimulationConfig& cfg,
                        double* out_max_elapsed_ms) {
    int rank = 0;
    int comm_size = 1;
    MPI_Comm_rank(MPI_COMM_WORLD, &rank);
    MPI_Comm_size(MPI_COMM_WORLD, &comm_size);

    const int H = cfg.height;
    const int W = cfg.width;

    if (H < 3 || W < 3) {
        if (out_max_elapsed_ms) *out_max_elapsed_ms = 0.0;
        return;
    }

    // Decompose the (H - 2) interior rows across ranks (supports uneven division).
    const int interior_rows = H - 2;
    const int base_rows = interior_rows / comm_size;
    const int rem_rows = interior_rows % comm_size;

    std::vector<int> counts(comm_size, 0);
    std::vector<int> displs(comm_size, 0);
    int active_ranks = 0;
    int running_offset = W; // interior rows start at global row 1 -> index W

    for (int p = 0; p < comm_size; ++p) {
        const int r_cnt = base_rows + (p < rem_rows ? 1 : 0);
        counts[p] = r_cnt * W;
        displs[p] = running_offset;
        running_offset += counts[p];
        if (r_cnt > 0) active_ranks = p + 1;
    }

    const int local_rows = base_rows + (rank < rem_rows ? 1 : 0);

    // Local material buffer for owned interior rows (distributed once at init).
    std::vector<std::uint8_t> local_mats(static_cast<std::size_t>(local_rows) * W, 0);

    const std::uint8_t* send_mats = (rank == 0)
        ? reinterpret_cast<const std::uint8_t*>(root_grid.materials.data())
        : nullptr;

    MPI_Scatterv(send_mats, counts.data(), displs.data(), MPI_UNSIGNED_CHAR,
                 local_mats.data(), local_rows * W, MPI_UNSIGNED_CHAR,
                 0, MPI_COMM_WORLD);

    // Local double buffers include 1 upper halo row (0) and 1 lower halo row (local_rows + 1).
    // Global boundaries (left/right cols, rank 0 top halo, last active rank bottom halo)
    // remain fixed at cfg.ambient_temp throughout the simulation.
    const std::size_t buf_elems = static_cast<std::size_t>(local_rows + 2) * W;
    std::vector<double> local_current(buf_elems, cfg.ambient_temp);
    std::vector<double> local_next(buf_elems, cfg.ambient_temp);

    const int up_rank = (local_rows > 0 && rank > 0) ? (rank - 1) : MPI_PROC_NULL;
    const int down_rank = (local_rows > 0 && rank < active_ranks - 1) ? (rank + 1) : MPI_PROC_NULL;

    // Synchronize all ranks before starting pure compute + halo timing.
    MPI_Barrier(MPI_COMM_WORLD);
    const double t_start = MPI_Wtime();

    for (int step = 0; step < cfg.iterations; ++step) {
        if (local_rows > 0) {
            // 1. Exchange upper boundary row with up_rank -> fill local row 0.
            MPI_Sendrecv(
                local_current.data() + W, W, MPI_DOUBLE, up_rank, 100,
                local_current.data(), W, MPI_DOUBLE, up_rank, 200,
                MPI_COMM_WORLD, MPI_STATUS_IGNORE
            );

            // 2. Exchange lower boundary row with down_rank -> fill local row (local_rows + 1).
            MPI_Sendrecv(
                local_current.data() + static_cast<std::size_t>(local_rows) * W, W, MPI_DOUBLE, down_rank, 200,
                local_current.data() + static_cast<std::size_t>(local_rows + 1) * W, W, MPI_DOUBLE, down_rank, 100,
                MPI_COMM_WORLD, MPI_STATUS_IGNORE
            );

            // 3. Compute updated temperatures for all owned interior cells.
            for (int r = 1; r <= local_rows; ++r) {
                const int row_off = r * W;
                const int up_off = (r - 1) * W;
                const int dn_off = (r + 1) * W;
                const int mat_row_off = (r - 1) * W;

                // Preserve global left and right boundaries at ambient_temp.
                local_next[row_off] = cfg.ambient_temp;
                local_next[row_off + (W - 1)] = cfg.ambient_temp;

                for (int c = 1; c < W - 1; ++c) {
                    const auto mat = static_cast<MaterialType>(local_mats[mat_row_off + c]);
                    local_next[row_off + c] = compute_cell_from_values(
                        local_current[row_off + c],
                        local_current[up_off + c],
                        local_current[dn_off + c],
                        local_current[row_off + (c - 1)],
                        local_current[row_off + (c + 1)],
                        mat,
                        cfg
                    );
                }
            }

            // 4. Double buffering swap.
            std::swap(local_current, local_next);
        }
    }

    const double t_end = MPI_Wtime();
    const double local_elapsed_ms = (t_end - t_start) * 1000.0;

    double max_elapsed_ms = local_elapsed_ms;
    MPI_Reduce(&local_elapsed_ms, &max_elapsed_ms, 1, MPI_DOUBLE, MPI_MAX, 0, MPI_COMM_WORLD);
    MPI_Bcast(&max_elapsed_ms, 1, MPI_DOUBLE, 0, MPI_COMM_WORLD);

    if (out_max_elapsed_ms) {
        *out_max_elapsed_ms = max_elapsed_ms;
    }

    // Gather computed interior rows back into root_grid.current on rank 0.
    // Global row 0 and global row H - 1 on rank 0 remain at cfg.ambient_temp.
    double* recv_temps = (rank == 0) ? root_grid.current.data() : nullptr;
    MPI_Gatherv(local_current.data() + W, local_rows * W, MPI_DOUBLE,
                recv_temps, counts.data(), displs.data(), MPI_DOUBLE,
                0, MPI_COMM_WORLD);
}

}  // namespace uhi
