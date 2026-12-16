#include "city_grid.hpp"
#include "heat_solver.hpp"
#include "simulation_config.hpp"

#include <algorithm>
#include <cmath>
#include <filesystem>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

namespace fs = std::filesystem;

namespace {

std::string format_frame_filename(int iter) {
    std::ostringstream oss;
    oss << "frame_" << std::setw(4) << std::setfill('0') << iter << ".csv";
    return oss.str();
}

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

bool export_frame_metadata_json(const uhi::SimulationConfig& cfg,
                                int frame_interval,
                                const std::vector<int>& frame_iters,
                                const std::string& filepath) {
    std::ofstream out(filepath);
    if (!out.is_open()) {
        return false;
    }

    out << "{\n"
        << "  \"width\": " << cfg.width << ",\n"
        << "  \"height\": " << cfg.height << ",\n"
        << "  \"initial_temp_c\": " << cfg.ambient_temp << ",\n"
        << "  \"ambient_temp_c\": " << cfg.ambient_temp << ",\n"
        << "  \"iterations\": " << cfg.iterations << ",\n"
        << "  \"frame_interval\": " << frame_interval << ",\n"
        << "  \"frame_count\": " << frame_iters.size() << ",\n"
        << "  \"seed\": " << cfg.seed << ",\n"
        << "  \"alpha\": " << cfg.alpha << ",\n"
        << "  \"dt\": " << cfg.dt << ",\n"
        << "  \"dx\": " << cfg.dx << ",\n"
        << "  \"temperature_units\": \"Celsius\",\n"
        << "  \"min_scale_c\": " << cfg.ambient_temp << ",\n"
        << "  \"max_scale_c\": " << uhi::max_equilibrium_temp(cfg) << ",\n"
        << "  \"frame_iterations\": [";

    for (std::size_t i = 0; i < frame_iters.size(); ++i) {
        if (i > 0) out << ", ";
        out << frame_iters[i];
    }
    out << "],\n"
        << "  \"materials\": {\n";

    for (std::size_t i = 0; i < uhi::kDefaultMaterials.size(); ++i) {
        const auto& m = uhi::kDefaultMaterials[i];
        out << "    \"" << i << "\": {\"name\": \"" << m.name
            << "\", \"absorption_q\": " << m.absorption_q
            << ", \"cooling_gamma\": " << m.cooling_gamma << "}";
        if (i + 1 < uhi::kDefaultMaterials.size()) out << ",";
        out << "\n";
    }
    out << "  }\n}\n";
    return out.good();
}

}  // namespace

int main() {
    uhi::SimulationConfig cfg;
    cfg.width = 256;
    cfg.height = 256;
    cfg.iterations = 500;
    cfg.seed = 42;

    constexpr int kFrameInterval = 25;
    constexpr double kTolerance = 1e-12;

    if (!uhi::is_numerically_stable(cfg)) {
        std::cerr << "Error: Simulation parameters are not numerically stable.\n";
        return 1;
    }

    fs::create_directories("simulation_data/frames");

    uhi::CityGrid grid;
    uhi::initialize_city_grid(grid, cfg);

    if (!uhi::export_materials_csv(grid, "simulation_data/materials.csv")) {
        std::cerr << "Error: Failed to write simulation_data/materials.csv\n";
        return 1;
    }

    std::vector<int> frame_iters;
    const int H = grid.height;
    const int W = grid.width;

    // Export initial frame (iteration 0).
    {
        const std::string path = "simulation_data/frames/" + format_frame_filename(0);
        if (!uhi::export_temperature_csv(grid, path)) {
            std::cerr << "Error: Failed to write " << path << "\n";
            return 1;
        }
        frame_iters.push_back(0);
    }

    // Step through simulation using the exact shared compute_next_cell() function.
    for (int step = 1; step <= cfg.iterations; ++step) {
        preserve_boundary(grid.next, W, H, cfg.ambient_temp);

        for (int row = 1; row < H - 1; ++row) {
            for (int col = 1; col < W - 1; ++col) {
                grid.next[grid.index(row, col)] = uhi::compute_next_cell(grid, cfg, row, col);
            }
        }

        std::swap(grid.current, grid.next);

        if (step % kFrameInterval == 0) {
            const std::string path = "simulation_data/frames/" + format_frame_filename(step);
            if (!uhi::export_temperature_csv(grid, path)) {
                std::cerr << "Error: Failed to write " << path << "\n";
                return 1;
            }
            frame_iters.push_back(step);
        }
    }

    if (!uhi::export_temperature_csv(grid, "simulation_data/temperature_final.csv")) {
        std::cerr << "Error: Failed to write simulation_data/temperature_final.csv\n";
        return 1;
    }

    if (!export_frame_metadata_json(cfg, kFrameInterval, frame_iters, "simulation_data/metadata.json")) {
        std::cerr << "Error: Failed to write simulation_data/metadata.json\n";
        return 1;
    }

    // Validate against the existing serial solver.
    uhi::CityGrid serial_ref;
    uhi::initialize_city_grid(serial_ref, cfg);
    uhi::run_serial_simulation(serial_ref, cfg);

    double max_err = 0.0;
    for (std::size_t i = 0; i < grid.current.size(); ++i) {
        max_err = std::max(max_err, std::abs(grid.current[i] - serial_ref.current[i]));
    }

    const uhi::ValidationStats stats = uhi::validate_grid(grid, cfg);
    const bool valid = stats.all_finite && stats.within_bounds &&
                       stats.boundary_preserved && (max_err <= kTolerance);

    std::cout << "=== Simulation Frame Export Complete ===\n";
    std::cout << "Frames Exported : " << frame_iters.size() << " (interval=" << kFrameInterval << ")\n";
    std::cout << "Final Min/Max/Avg: " << std::fixed << std::setprecision(4)
              << stats.min_temp << " / " << stats.max_temp << " / " << stats.avg_temp << " C\n";
    std::cout << "Max Err vs Serial: " << std::scientific << std::setprecision(3) << max_err << " C\n";
    std::cout << "Validation       : " << (valid ? "PASS" : "FAIL") << "\n";

    return valid ? 0 : 1;
}
