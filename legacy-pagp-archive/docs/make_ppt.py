"""
Generates a 7-slide widescreen PowerPoint deck (docs/UHI_Presentation.pptx)
for the Parallel Urban Heat Island Simulation project.
"""

import os
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN
from pptx.enum.shapes import MSO_SHAPE

BG_DARK = RGBColor(13, 17, 23)      # #0D1117
CARD_BG = RGBColor(22, 27, 34)      # #161B22
BORDER = RGBColor(48, 54, 61)       # #30363D
ACCENT = RGBColor(59, 130, 246)     # #3B82F6
GREEN = RGBColor(74, 222, 128)      # #4ADE80
TEXT_MAIN = RGBColor(230, 237, 243) # #E6EDF3
TEXT_MUTED = RGBColor(139, 148, 158)# #8B949E


def style_slide_bg(slide):
    bg = slide.background
    fill = bg.fill
    fill.solid()
    fill.fore_color.rgb = BG_DARK


def add_header(slide, title_text, subtitle_text=""):
    # Accent bar at top
    bar = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0), Inches(0), Inches(13.333), Inches(0.08))
    bar.fill.solid()
    bar.fill.fore_color.rgb = ACCENT
    bar.line.fill.background()

    tb = slide.shapes.add_textbox(Inches(0.6), Inches(0.25), Inches(12.1), Inches(0.85))
    tf = tb.text_frame
    tf.word_wrap = True
    p = tf.paragraphs[0]
    p.text = title_text
    p.font.size = Pt(26)
    p.font.bold = True
    p.font.color.rgb = TEXT_MAIN

    if subtitle_text:
        p2 = tf.add_paragraph()
        p2.text = subtitle_text
        p2.font.size = Pt(13)
        p2.font.color.rgb = TEXT_MUTED


def add_card(slide, left, top, width, height, title=None):
    card = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(left), Inches(top), Inches(width), Inches(height))
    card.adjustments[0] = 0.03
    card.fill.solid()
    card.fill.fore_color.rgb = CARD_BG
    card.line.color.rgb = BORDER
    card.line.width = Pt(1)

    if title:
        tb = slide.shapes.add_textbox(Inches(left + 0.2), Inches(top + 0.12), Inches(width - 0.4), Inches(0.4))
        tf = tb.text_frame
        p = tf.paragraphs[0]
        p.text = title
        p.font.size = Pt(15)
        p.font.bold = True
        p.font.color.rgb = ACCENT
    return card


def add_bullets(slide, left, top, width, height, items, font_size=14):
    tb = slide.shapes.add_textbox(Inches(left), Inches(top), Inches(width), Inches(height))
    tf = tb.text_frame
    tf.word_wrap = True
    for idx, (head, body) in enumerate(items):
        p = tf.paragraphs[0] if idx == 0 else tf.add_paragraph()
        p.space_after = Pt(8)
        r1 = p.add_run()
        r1.text = f"• {head}: " if head else "• "
        r1.font.bold = bool(head)
        r1.font.size = Pt(font_size)
        r1.font.color.rgb = TEXT_MAIN

        r2 = p.add_run()
        r2.text = body
        r2.font.size = Pt(font_size)
        r2.font.color.rgb = TEXT_MUTED if head else TEXT_MAIN


def add_table(slide, left, top, width, height, headers, rows, font_size=11):
    table_shape = slide.shapes.add_table(len(rows) + 1, len(headers), Inches(left), Inches(top), Inches(width), Inches(height))
    table = table_shape.table

    for c, h in enumerate(headers):
        cell = table.cell(0, c)
        cell.fill.solid()
        cell.fill.fore_color.rgb = RGBColor(30, 41, 59)
        p = cell.text_frame.paragraphs[0]
        p.text = h
        p.font.size = Pt(font_size)
        p.font.bold = True
        p.font.color.rgb = TEXT_MAIN
        p.alignment = PP_ALIGN.CENTER

    for r_idx, row in enumerate(rows):
        for c_idx, val in enumerate(row):
            cell = table.cell(r_idx + 1, c_idx)
            cell.fill.solid()
            cell.fill.fore_color.rgb = CARD_BG if r_idx % 2 == 0 else RGBColor(28, 34, 43)
            p = cell.text_frame.paragraphs[0]
            p.text = str(val)
            p.font.size = Pt(font_size)
            p.font.color.rgb = GREEN if val == "PASS" else TEXT_MAIN
            p.alignment = PP_ALIGN.CENTER


def add_footer(slide, page_num):
    tb = slide.shapes.add_textbox(Inches(0.6), Inches(7.1), Inches(12.1), Inches(0.3))
    tf = tb.text_frame
    p = tf.paragraphs[0]
    p.text = f"PAGP Project — Parallel Urban Heat Island Simulation (C++17 + OpenMP)   |   Slide {page_num} / 7"
    p.font.size = Pt(10)
    p.font.color.rgb = TEXT_MUTED
    p.alignment = PP_ALIGN.RIGHT


def build_presentation(out_path):
    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    blank = prs.slide_layouts[6]

    # --- SLIDE 1: TITLE ---
    s1 = prs.slides.add_slide(blank)
    style_slide_bg(s1)
    bar = s1.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0), Inches(0), Inches(13.333), Inches(0.12))
    bar.fill.solid()
    bar.fill.fore_color.rgb = ACCENT
    bar.line.fill.background()

    tb = s1.shapes.add_textbox(Inches(0.9), Inches(1.3), Inches(11.5), Inches(2.2))
    tf = tb.text_frame
    tf.word_wrap = True
    p = tf.paragraphs[0]
    p.text = "Parallel Urban Heat Island Simulation Using OpenMP"
    p.font.size = Pt(38)
    p.font.bold = True
    p.font.color.rgb = TEXT_MAIN

    p2 = tf.add_paragraph()
    p2.space_before = Pt(12)
    p2.text = "Sequential C++17 Baseline, OpenMP Parallelization, Benchmarking & Interactive Three.js Visualization"
    p2.font.size = Pt(18)
    p2.font.color.rgb = ACCENT

    add_card(s1, 0.9, 3.8, 5.5, 2.5, "Project Objectives")
    add_bullets(s1, 1.1, 4.35, 5.1, 1.8, [
        ("Thermal Simulation", "2D finite-difference heat diffusion across 5 urban materials."),
        ("Parallelism", "Race-free OpenMP solver sharing the exact serial math."),
        ("Verification", "Exact equivalence (<= 1e-12 C) & multi-grid scaling."),
        ("Visualization", "Interactive Three.js grid & performance dashboard."),
    ], font_size=13)

    add_card(s1, 6.8, 3.8, 5.6, 2.5, "Target Hardware & Toolchain")
    add_bullets(s1, 7.0, 4.35, 5.2, 1.8, [
        ("Processor", "Intel Core i5-8265U (4 physical cores, 8 logical threads)."),
        ("Compiler", "Visual Studio 2026 MSVC (/std:c++17 /O2 /openmp)."),
        ("Grid Sizes", "256x256 (viz) and 256 to 2048 (benchmarks)."),
        ("Visualization Stack", "Decoupled CSV/JSON outputs rendered by the Three.js + Vite dashboard."),
    ], font_size=13)
    add_footer(s1, 1)

    # --- SLIDE 2: MATHEMATICAL MODEL & MATERIALS ---
    s2 = prs.slides.add_slide(blank)
    style_slide_bg(s2)
    add_header(s2, "2. Mathematical Model & Surface Materials",
               "2D finite-difference heat diffusion with material-dependent heating and Newtonian cooling")

    add_card(s2, 0.6, 1.25, 6.9, 2.25, "Governing Equation & Numerical Stability")
    add_bullets(s2, 0.8, 1.75, 6.5, 1.65, [
        ("Update", "T_new = T + r*(T_up + T_down + T_left + T_right - 4T) + dt*Q_m - dt*gamma_m*(T - Ta)"),
        ("Parameters", "Ta = 27.0 C (initial & fixed boundary), alpha = 0.15, dt = 1.0, dx = 1.0, r = 0.15."),
        ("Stability", "r = 0.15 <= 0.25 and 8r + dt*gamma_max = 1.24 <= 2.0 (bounded in [27, 49] C)."),
    ], font_size=12.5)

    add_table(s2, 0.6, 3.7, 6.9, 3.1,
              ["ID", "Material", "Absorption Q", "Cooling gamma", "Equilibrium T_eq"],
              [
                  ["0", "Asphalt", "0.22", "0.010", "49.0 C"],
                  ["1", "Rooftops", "0.18", "0.012", "42.0 C"],
                  ["2", "Concrete", "0.14", "0.014", "37.0 C"],
                  ["3", "Vegetation", "0.04", "0.025", "28.6 C"],
                  ["4", "Water", "0.02", "0.040", "27.5 C"],
              ], font_size=11.5)

    mat_img = os.path.join("results", "plots", "city_materials_256.png")
    if os.path.exists(mat_img):
        s2.shapes.add_picture(mat_img, Inches(7.75), Inches(1.3), width=Inches(5.0))
    add_footer(s2, 2)

    # --- SLIDE 3: ARCHITECTURE & DOUBLE BUFFERING ---
    s3 = prs.slides.add_slide(blank)
    style_slide_bg(s3)
    add_header(s3, "3. System Architecture & Double Buffering",
               "Shared C++17 core reused identically by both serial and OpenMP solvers")

    add_card(s3, 0.6, 1.25, 6.9, 2.7, "Shared Core Modules")
    add_bullets(s3, 0.8, 1.78, 6.5, 2.1, [
        ("simulation_config.hpp", "Material table, SimulationConfig, and stability check."),
        ("city_grid.hpp / city_layout.cpp", "Row-major CityGrid + deterministic layout (seed 42)."),
        ("heat_solver.hpp", "Shared compute_next_cell() used by serial & OpenMP."),
        ("Strict Timing Separation", "Benchmark timers exclude init, allocation, validation, and I/O."),
    ], font_size=13)

    add_card(s3, 0.6, 4.15, 6.9, 2.65, "Why Double Buffering Is Required")
    add_bullets(s3, 0.8, 4.68, 6.5, 2.0, [
        ("Two Buffers", "Separate current (read-only) and next (write-only) arrays."),
        ("Race Prevention", "No thread ever reads a cell overwritten by another thread."),
        ("O(1) Swap", "std::swap(grid.current, grid.next) swaps pointers without copying."),
        ("Fixed Boundaries", "Outer border cells are explicitly preserved at 27.0 C every step."),
    ], font_size=13)

    heat_img = os.path.join("results", "plots", "temperature_heatmap_256.png")
    if os.path.exists(heat_img):
        s3.shapes.add_picture(heat_img, Inches(7.75), Inches(1.3), width=Inches(5.0))
    add_footer(s3, 3)

    # --- SLIDE 4: OPENMP PARALLELIZATION ---
    s4 = prs.slides.add_slide(blank)
    style_slide_bg(s4)
    add_header(s4, "4. OpenMP Parallelization & Synchronization",
               "Persistent thread team across all iterations with zero locks or critical sections")

    add_card(s4, 0.6, 1.3, 6.0, 5.4, "Execution Structure (src/omp_solver.cpp)")
    add_bullets(s4, 0.8, 1.85, 5.6, 4.6, [
        ("1. Single Parallel Region", "#pragma omp parallel num_threads(threads) wraps the entire time-step loop to avoid spawning threads 500 times."),
        ("2. Static Row Scheduling", "#pragma omp for schedule(static) assigns contiguous row blocks (1 .. H-2) to each thread."),
        ("3. Implicit Barrier #1", "End of 'omp for' guarantees all threads finish writing grid.next before swapping."),
        ("4. Single-Thread Swap", "#pragma omp single swaps current/next and preserves the 27.0 C boundary."),
        ("5. Implicit Barrier #2", "End of 'omp single' ensures all threads see swapped buffers before step + 1."),
    ], font_size=13.5)

    add_card(s4, 6.9, 1.3, 5.8, 5.4, "Parallel Design Highlights")
    add_bullets(s4, 7.1, 1.85, 5.4, 4.6, [
        ("Zero Data Races", "Disjoint row writes into next + read-only access to current."),
        ("Zero Locks / Atomics", "No critical sections or mutexes needed inside the stencil."),
        ("Cache Locality", "Contiguous row-major indexing minimizes false sharing across rows."),
        ("Configurable Threads", "Tested with 1, 2, 4, and 8 OpenMP threads."),
        ("Identical Arithmetic", "Calls the exact same compute_next_cell() as serial."),
    ], font_size=13.5)
    add_footer(s4, 4)

    # --- SLIDE 5: CORRECTNESS & EQUIVALENCE ---
    s5 = prs.slides.add_slide(blank)
    style_slide_bg(s5)
    add_header(s5, "5. Correctness & Numerical Equivalence",
               "Verified against analytical behavior and serial baseline within 1e-12 C tolerance")

    add_card(s5, 0.6, 1.25, 12.1, 1.35, "Serial Unit Tests (tests_serial.exe — 4/4 PASS)")
    add_bullets(s5, 0.8, 1.72, 11.7, 0.8, [
        ("Tests Passed", "Zero-heating stays 27 C  |  Asphalt approaches 49 C (diff = 1.32e-5 C at 1500 steps)  |  Bounds & finiteness PASS  |  Fixed-seed determinism PASS."),
    ], font_size=12.5)

    add_table(s5, 0.6, 2.75, 12.1, 1.9,
              ["Mode / Threads", "Time (256x256)", "Max Abs Error", "Mean Abs Error", "Boundary 27C", "Equiv (<=1e-12)", "Overall"],
              [
                  ["Serial Baseline", "122.68 ms", "0.000e+00 C", "0.000e+00 C", "PASS", "Baseline", "PASS"],
                  ["OpenMP 1 Thread", "134.85 ms", "0.000e+00 C", "0.000e+00 C", "PASS", "PASS", "PASS"],
                  ["OpenMP 2 Threads", "71.90 ms", "0.000e+00 C", "0.000e+00 C", "PASS", "PASS", "PASS"],
                  ["OpenMP 4 Threads", "58.60 ms", "0.000e+00 C", "0.000e+00 C", "PASS", "PASS", "PASS"],
                  ["OpenMP 8 Threads", "50.71 ms", "0.000e+00 C", "0.000e+00 C", "PASS", "PASS", "PASS"],
              ], font_size=11)

    cmp_img = os.path.join("results", "plots", "serial_vs_omp_comparison_256.png")
    if os.path.exists(cmp_img):
        s5.shapes.add_picture(cmp_img, Inches(1.4), Inches(4.78), width=Inches(10.5))
    add_footer(s5, 5)

    # --- SLIDE 6: BENCHMARKING & SCALING ---
    s6 = prs.slides.add_slide(blank)
    style_slide_bg(s6)
    add_header(s6, "6. Performance & Scaling Results",
               "Measured median execution times (500 iterations, excluding init & I/O)")

    add_table(s6, 0.6, 1.3, 5.7, 2.5,
              ["Grid Size", "Serial (ms)", "Fastest OMP", "Speedup", "Valid"],
              [
                  ["256 x 256", "231.53", "69.99 ms (8T)", "3.31x", "PASS"],
                  ["512 x 512", "519.57", "261.25 ms (8T)", "1.99x", "PASS"],
                  ["1024 x 1024", "2545.59", "1320.44 ms (8T)", "1.93x", "PASS"],
                  ["2048 x 2048", "11150.15", "5633.47 ms (2T)", "1.98x", "PASS"],
              ], font_size=11)

    add_card(s6, 0.6, 4.0, 5.7, 2.8, "Hardware Bottleneck Analysis")
    add_bullets(s6, 0.8, 4.5, 5.3, 2.2, [
        ("Memory-Bandwidth Bound", "A 2D 5-point stencil performs few FLOPs per byte loaded from RAM."),
        ("Why 2-4 Threads Saturate", "On a 4-core i5-8265U laptop, 2-4 threads saturate shared DDR4 bandwidth."),
        ("Hyper-Threading Effect", "At 2048x2048, 8 logical threads compete for cache and bus, offering no extra gain over 2-4 threads."),
    ], font_size=12.5)

    perf_img = os.path.join("results", "plots", "performance_analysis.png")
    if os.path.exists(perf_img):
        s6.shapes.add_picture(perf_img, Inches(6.55), Inches(1.25), width=Inches(6.25))
    add_footer(s6, 6)

    # --- SLIDE 7: THREE.JS DASHBOARD & PERFORMANCE ANALYTICS ---
    s7 = prs.slides.add_slide(blank)
    style_slide_bg(s7)
    add_header(s7, "7. Interactive Three.js Dashboard & Performance Analytics",
               "Real-time visualization of C++ simulation frames and OpenMP benchmarks")

    add_card(s7, 0.6, 1.3, 5.9, 5.4, "Three.js + Vite Dashboard (localhost:5173)")
    add_bullets(s7, 0.8, 1.85, 5.5, 4.6, [
        ("21 Exported Frames", "export_frames.exe saves iterations 0..500 (step 25) to simulation_data/."),
        ("Efficient Rendering", "Single 256x256 PlaneGeometry + DataTexture (not 65,536 meshes)."),
        ("Interactive Modes", "Temperature heatmap (fixed 27-49 C scale), Material map, Boundary Overlay, and 3D Surface elevation."),
        ("Controls & Inspection", "Play/Pause/Reset, Timeline, 0.5x-5x speed, live stats, and hover/click Cell Inspector."),
        ("Performance Tab", "Interactive charts, Serial vs OpenMP selector, and validation summary."),
    ], font_size=13)

    add_card(s7, 6.8, 1.3, 5.9, 5.4, "Analytics, Performance Dashboards & Conclusions")
    add_bullets(s7, 7.0, 1.85, 5.5, 4.6, [
        ("Data Pipeline", "export_frames.exe writes metadata.json, materials.csv, and frames/frame_*.csv; the dashboard loads them directly."),
        ("3D Urban Mapping", "Material IDs (0-4) map to roads, buildings, concrete, parks, and water."),
        ("Key Conclusion", "OpenMP achieves genuine ~2x-3.3x speedup with 0.000e+00 C numerical error."),
        ("Limitations", "Simplified 2D model with illustrative parameters; no 3D airflow or diurnal solar cycle."),
    ], font_size=13)
    add_footer(s7, 7)

    prs.save(out_path)
    print(f"Saved presentation to {out_path}")


if __name__ == "__main__":
    os.makedirs("docs", exist_ok=True)
    build_presentation(os.path.join("docs", "UHI_Presentation.pptx"))
