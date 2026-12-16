#pragma once

#include <array>
#include <cstdint>

namespace uhi {

// Five urban surface materials represented in the simulation.
enum class MaterialType : std::uint8_t {
    Asphalt = 0,
    Rooftops = 1,
    Concrete = 2,
    Vegetation = 3,
    Water = 4
};

// Illustrative thermal properties for each material.
// Note: These values are chosen for academic demonstration of relative
// Urban Heat Island effects, not experimentally measured physical constants.
struct MaterialProperties {
    const char* name;
    double absorption_q;   // Solar heating rate (deg C per unit time)
    double cooling_gamma;  // Newtonian cooling coefficient (per unit time)
};

// Default illustrative material table.
// Isolated equilibrium temperature: T_eq = T_ambient + (absorption_q / cooling_gamma).
// With T_ambient = 27.0 C:
//   Asphalt    -> 49.0 C
//   Rooftops   -> 42.0 C
//   Concrete   -> 37.0 C
//   Vegetation -> 28.6 C
//   Water      -> 27.5 C
inline constexpr std::array<MaterialProperties, 5> kDefaultMaterials = {{
    {"Asphalt",    0.22, 0.010},
    {"Rooftops",   0.18, 0.012},
    {"Concrete",   0.14, 0.014},
    {"Vegetation", 0.04, 0.025},
    {"Water",      0.02, 0.040}
}};

// Simulation parameters using abstract grid and time units.
struct SimulationConfig {
    int width = 256;
    int height = 256;
    int iterations = 500;
    unsigned int seed = 42;

    double ambient_temp = 27.0;  // Initial and fixed boundary temperature (deg C)
    double alpha = 0.15;         // Effective thermal diffusion coefficient
    double dt = 1.0;             // Time step size
    double dx = 1.0;             // Grid cell spacing (abstract unit)

    bool enable_heating = true;  // Can be disabled for zero-heating verification tests
};

// Returns the maximum isolated equilibrium temperature across all materials.
inline double max_equilibrium_temp(const SimulationConfig& cfg) {
    double max_eq = cfg.ambient_temp;
    for (const auto& mat : kDefaultMaterials) {
        double eq = cfg.ambient_temp + (mat.absorption_q / mat.cooling_gamma);
        if (eq > max_eq) {
            max_eq = eq;
        }
    }
    return max_eq;
}

// Checks the explicit FTCS + cooling stability condition: 4*r + gamma_max*dt <= 1.0.
inline bool is_numerically_stable(const SimulationConfig& cfg) {
    double r = cfg.alpha * cfg.dt / (cfg.dx * cfg.dx);
    double max_gamma = 0.0;
    for (const auto& mat : kDefaultMaterials) {
        if (mat.cooling_gamma > max_gamma) {
            max_gamma = mat.cooling_gamma;
        }
    }
    return (4.0 * r + max_gamma * cfg.dt) <= 1.0;
}

}  // namespace uhi
