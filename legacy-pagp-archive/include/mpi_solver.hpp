#pragma once

#include "city_grid.hpp"
#include "simulation_config.hpp"

namespace uhi {

// Runs the distributed-memory MPI simulation across all ranks in MPI_COMM_WORLD.
// - Root rank (rank 0) distributes grid.materials via MPI_Scatterv once.
// - Each rank owns an uneven-safe slice of interior rows plus upper/lower halo rows.
// - Each iteration performs MPI_Sendrecv halo exchange, computes interior cells via
//   compute_cell_from_values(), and double-buffers via std::swap().
// - Final interior temperatures are gathered back into root's grid.current via MPI_Gatherv.
// - out_max_elapsed_ms (populated on all ranks via MPI_Reduce MPI_MAX) measures
//   pure distributed compute + halo exchange time (excluding init, scatter, gather, I/O).
void run_mpi_simulation(CityGrid& root_grid,
                        const SimulationConfig& cfg,
                        double* out_max_elapsed_ms = nullptr);

}  // namespace uhi
