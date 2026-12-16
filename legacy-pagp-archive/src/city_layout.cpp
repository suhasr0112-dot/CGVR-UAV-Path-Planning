#include "city_grid.hpp"

#include <algorithm>
#include <cmath>
#include <cstddef>
#include <random>

namespace uhi {

namespace {

void fill_rect(CityGrid& grid, int r0, int c0, int r1, int c1, MaterialType mat) {
    const int row_start = std::max(0, r0);
    const int row_end   = std::min(grid.height - 1, r1);
    const int col_start = std::max(0, c0);
    const int col_end   = std::min(grid.width - 1, c1);

    for (int r = row_start; r <= row_end; ++r) {
        for (int c = col_start; c <= col_end; ++c) {
            grid.materials[grid.index(r, c)] = mat;
        }
    }
}

void fill_ellipse(CityGrid& grid, double center_r, double center_c,
                  double radius_r, double radius_c, MaterialType mat) {
    const int r0 = std::max(0, static_cast<int>(std::floor(center_r - radius_r)));
    const int r1 = std::min(grid.height - 1, static_cast<int>(std::ceil(center_r + radius_r)));
    const int c0 = std::max(0, static_cast<int>(std::floor(center_c - radius_c)));
    const int c1 = std::min(grid.width - 1, static_cast<int>(std::ceil(center_c + radius_c)));

    for (int r = r0; r <= r1; ++r) {
        for (int c = c0; c <= c1; ++c) {
            const double dr = (r - center_r) / radius_r;
            const double dc = (c - center_c) / radius_c;
            if (dr * dr + dc * dc <= 1.0) {
                grid.materials[grid.index(r, c)] = mat;
            }
        }
    }
}

}  // namespace

void initialize_uniform_grid(CityGrid& grid, const SimulationConfig& cfg, MaterialType mat) {
    grid.width = cfg.width;
    grid.height = cfg.height;
    const std::size_t total_cells = static_cast<std::size_t>(cfg.width) * cfg.height;

    grid.materials.assign(total_cells, mat);
    grid.current.assign(total_cells, cfg.ambient_temp);
    grid.next.assign(total_cells, cfg.ambient_temp);
}

void initialize_city_grid(CityGrid& grid, const SimulationConfig& cfg) {
    // 1. Start with Concrete as the base urban commercial/residential fabric.
    initialize_uniform_grid(grid, cfg, MaterialType::Concrete);

    std::mt19937 rng(cfg.seed);
    const int H = cfg.height;
    const int W = cfg.width;

    // 2. Place rooftop clusters inside city blocks before carving roads.
    // Block spacing scales proportionally with grid dimensions.
    const int block_step_r = std::max(16, H / 10);
    const int block_step_c = std::max(16, W / 10);
    const int road_half_w  = std::max(1, std::min(W, H) / 128);

    std::uniform_int_distribution<int> inset_dist(2, std::max(2, block_step_r / 6));
    std::uniform_int_distribution<int> roof_count_dist(2, 4);

    for (int br = 0; br < H; br += block_step_r) {
        for (int bc = 0; bc < W; bc += block_step_c) {
            const int inner_r0 = br + road_half_w + 2;
            const int inner_c0 = bc + road_half_w + 2;
            const int inner_r1 = std::min(H - 2, br + block_step_r - road_half_w - 2);
            const int inner_c1 = std::min(W - 2, bc + block_step_c - road_half_w - 2);

            if (inner_r1 - inner_r0 < 4 || inner_c1 - inner_c0 < 4) {
                continue;
            }

            const int num_roofs = roof_count_dist(rng);
            for (int k = 0; k < num_roofs; ++k) {
                const int pad_r = inset_dist(rng);
                const int pad_c = inset_dist(rng);
                const int r0 = inner_r0 + (k % 2) * ((inner_r1 - inner_r0) / 2);
                const int c0 = inner_c0 + (k / 2) * ((inner_c1 - inner_c0) / 2);
                const int r1 = std::min(inner_r1, r0 + (inner_r1 - inner_r0) / 2 - pad_r / 2);
                const int c1 = std::min(inner_c1, c0 + (inner_c1 - inner_c0) / 2 - pad_c / 2);
                if (r1 > r0 && c1 > c0) {
                    fill_rect(grid, r0, c0, r1, c1, MaterialType::Rooftops);
                }
            }
        }
    }

    // 3. Carve an asphalt road network (arterial avenues + secondary streets).
    for (int r = 0; r < H; r += block_step_r) {
        fill_rect(grid, r - road_half_w, 0, r + road_half_w, W - 1, MaterialType::Asphalt);
    }
    for (int c = 0; c < W; c += block_step_c) {
        fill_rect(grid, 0, c - road_half_w, H - 1, c + road_half_w, MaterialType::Asphalt);
    }

    // 4. Add large vegetation parks (deterministic positions with slight seed jitter).
    std::uniform_int_distribution<int> jitter_dist(-H / 32, H / 32);
    const int park_r_size = std::max(8, H / 7);
    const int park_c_size = std::max(8, W / 7);

    const int park1_r = H / 4 + jitter_dist(rng);
    const int park1_c = W / 4 + jitter_dist(rng);
    fill_rect(grid, park1_r - park_r_size / 2, park1_c - park_c_size / 2,
              park1_r + park_r_size / 2, park1_c + park_c_size / 2,
              MaterialType::Vegetation);

    const int park2_r = (3 * H) / 4 + jitter_dist(rng);
    const int park2_c = (2 * W) / 3 + jitter_dist(rng);
    fill_rect(grid, park2_r - park_r_size / 2, park2_c - park_c_size / 2,
              park2_r + park_r_size / 2, park2_c + park_c_size / 2,
              MaterialType::Vegetation);

    // 5. Add a large lake (water body) with a vegetation buffer along part of its shore.
    const double lake_r = (0.55 * H) + jitter_dist(rng) * 0.5;
    const double lake_c = (0.35 * W) + jitter_dist(rng) * 0.5;
    const double lake_rad_r = std::max(6.0, H * 0.11);
    const double lake_rad_c = std::max(8.0, W * 0.14);

    fill_ellipse(grid, lake_r, lake_c, lake_rad_r * 1.25, lake_rad_c * 1.25, MaterialType::Vegetation);
    fill_ellipse(grid, lake_r, lake_c, lake_rad_r, lake_rad_c, MaterialType::Water);
}

}  // namespace uhi
