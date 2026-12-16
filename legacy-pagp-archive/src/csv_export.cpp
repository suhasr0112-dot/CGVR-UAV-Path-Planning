#include "heat_solver.hpp"

#include <fstream>
#include <iomanip>

namespace uhi {

bool export_temperature_csv(const CityGrid& grid, const std::string& filepath) {
    std::ofstream out(filepath);
    if (!out.is_open()) {
        return false;
    }

    out << std::fixed << std::setprecision(4);
    for (int row = 0; row < grid.height; ++row) {
        for (int col = 0; col < grid.width; ++col) {
            if (col > 0) {
                out << ',';
            }
            out << grid.current[grid.index(row, col)];
        }
        out << '\n';
    }
    return out.good();
}

bool export_materials_csv(const CityGrid& grid, const std::string& filepath) {
    std::ofstream out(filepath);
    if (!out.is_open()) {
        return false;
    }

    for (int row = 0; row < grid.height; ++row) {
        for (int col = 0; col < grid.width; ++col) {
            if (col > 0) {
                out << ',';
            }
            out << static_cast<int>(grid.materials[grid.index(row, col)]);
        }
        out << '\n';
    }
    return out.good();
}

bool export_metadata_json(const SimulationConfig& cfg, const std::string& filepath) {
    std::ofstream out(filepath);
    if (!out.is_open()) {
        return false;
    }

    out << "{\n"
        << "  \"width\": " << cfg.width << ",\n"
        << "  \"height\": " << cfg.height << ",\n"
        << "  \"iterations\": " << cfg.iterations << ",\n"
        << "  \"seed\": " << cfg.seed << ",\n"
        << "  \"ambient_temp_c\": " << cfg.ambient_temp << ",\n"
        << "  \"alpha\": " << cfg.alpha << ",\n"
        << "  \"dt\": " << cfg.dt << ",\n"
        << "  \"dx\": " << cfg.dx << ",\n"
        << "  \"temperature_units\": \"Celsius\",\n"
        << "  \"materials\": {\n";

    for (std::size_t i = 0; i < kDefaultMaterials.size(); ++i) {
        const auto& m = kDefaultMaterials[i];
        out << "    \"" << i << "\": {\"name\": \"" << m.name
            << "\", \"absorption_q\": " << m.absorption_q
            << ", \"cooling_gamma\": " << m.cooling_gamma << "}";
        if (i + 1 < kDefaultMaterials.size()) {
            out << ",";
        }
        out << "\n";
    }
    out << "  }\n}\n";
    return out.good();
}

}  // namespace uhi
