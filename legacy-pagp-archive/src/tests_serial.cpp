#include "city_grid.hpp"
#include "heat_solver.hpp"
#include "simulation_config.hpp"

#include <cmath>
#include <iostream>

namespace {

bool test_zero_heating_uniform_ambient() {
    uhi::SimulationConfig cfg;
    cfg.width = 64;
    cfg.height = 64;
    cfg.iterations = 200;
    cfg.enable_heating = false;

    uhi::CityGrid grid;
    uhi::initialize_city_grid(grid, cfg);
    uhi::run_serial_simulation(grid, cfg);

    const uhi::ValidationStats stats = uhi::validate_grid(grid, cfg);
    const bool ok = stats.all_finite &&
                    stats.boundary_preserved &&
                    std::abs(stats.min_temp - cfg.ambient_temp) < 1e-12 &&
                    std::abs(stats.max_temp - cfg.ambient_temp) < 1e-12;

    std::cout << "[Test 1] Zero-heating uniform ambient remains 27 C: "
              << (ok ? "PASS" : "FAIL") << "\n";
    return ok;
}

bool test_single_material_equilibrium() {
    uhi::SimulationConfig cfg;
    cfg.width = 128;
    cfg.height = 128;
    cfg.iterations = 1500;
    cfg.enable_heating = true;

    uhi::CityGrid grid;
    uhi::initialize_uniform_grid(grid, cfg, uhi::MaterialType::Asphalt);
    uhi::run_serial_simulation(grid, cfg);

    const uhi::ValidationStats stats = uhi::validate_grid(grid, cfg);
    const double analytical_eq = cfg.ambient_temp +
        (uhi::kDefaultMaterials[0].absorption_q / uhi::kDefaultMaterials[0].cooling_gamma);
    const double center_temp = grid.current[grid.index(cfg.height / 2, cfg.width / 2)];
    const double diff = std::abs(center_temp - analytical_eq);

    const bool ok = stats.all_finite && stats.within_bounds && stats.boundary_preserved && (diff < 0.05);
    std::cout << "[Test 2] Single-material (Asphalt) approaches equilibrium ("
              << analytical_eq << " C): center=" << center_temp
              << " C, diff=" << diff << " C -> " << (ok ? "PASS" : "FAIL") << "\n";
    return ok;
}

bool test_city_bounds_and_finiteness() {
    uhi::SimulationConfig cfg;
    cfg.width = 256;
    cfg.height = 256;
    cfg.iterations = 500;
    cfg.seed = 42;

    uhi::CityGrid grid;
    uhi::initialize_city_grid(grid, cfg);
    uhi::run_serial_simulation(grid, cfg);

    const uhi::ValidationStats stats = uhi::validate_grid(grid, cfg);
    const bool ok = stats.all_finite && stats.within_bounds && stats.boundary_preserved;

    std::cout << "[Test 3] City layout finite, within bounds, boundary preserved: "
              << (ok ? "PASS" : "FAIL") << "\n";
    return ok;
}

bool test_fixed_seed_determinism() {
    uhi::SimulationConfig cfg1;
    cfg1.width = 128;
    cfg1.height = 128;
    cfg1.seed = 42;

    uhi::SimulationConfig cfg2 = cfg1;
    uhi::SimulationConfig cfg3 = cfg1;
    cfg3.seed = 99;

    uhi::CityGrid g1, g2, g3;
    uhi::initialize_city_grid(g1, cfg1);
    uhi::initialize_city_grid(g2, cfg2);
    uhi::initialize_city_grid(g3, cfg3);

    const bool same_seed_identical = (g1.materials == g2.materials);
    const bool diff_seed_different = (g1.materials != g3.materials);
    const bool ok = same_seed_identical && diff_seed_different;

    std::cout << "[Test 4] Fixed seed produces identical material maps: "
              << (ok ? "PASS" : "FAIL") << "\n";
    return ok;
}

}  // namespace

int main() {
    std::cout << "=== Running Serial Correctness Tests ===\n";
    bool all_passed = true;
    all_passed &= test_zero_heating_uniform_ambient();
    all_passed &= test_single_material_equilibrium();
    all_passed &= test_city_bounds_and_finiteness();
    all_passed &= test_fixed_seed_determinism();

    std::cout << "\nOverall Test Result: " << (all_passed ? "ALL PASSED" : "FAILED") << "\n";
    return all_passed ? 0 : 1;
}
