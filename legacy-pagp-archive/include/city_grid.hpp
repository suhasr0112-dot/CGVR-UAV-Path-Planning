#pragma once

#include "simulation_config.hpp"
#include <vector>

namespace uhi {

// Holds the 2D city material map and double-buffered temperature arrays.
// Stored in row-major order: index = row * width + col.
struct CityGrid {
    int width = 0;
    int height = 0;
    std::vector<MaterialType> materials;
    std::vector<double> current;
    std::vector<double> next;

    inline int index(int row, int col) const {
        return row * width + col;
    }
};

// Allocates buffers, sets all temperatures (current and next) to ambient_temp,
// and generates a deterministic structured urban layout from cfg.seed.
void initialize_city_grid(CityGrid& grid, const SimulationConfig& cfg);

// Allocates buffers, sets all temperatures to ambient_temp, and fills the
// entire grid with a single material (used for analytical verification tests).
void initialize_uniform_grid(CityGrid& grid, const SimulationConfig& cfg, MaterialType mat);

}  // namespace uhi
