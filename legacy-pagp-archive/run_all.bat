@echo off
setlocal
cd /d "%~dp0"

echo ============================================================
echo   Urban Heat Island Simulation - Automated Build ^& Run
echo ============================================================

echo.
echo [1/6] Building all C++ executables...
call build.bat
if errorlevel 1 (
    echo Build failed.
    exit /b 1
)

echo.
echo [2/6] Running serial correctness tests...
tests_serial.exe
if errorlevel 1 (
    echo Serial tests failed.
    exit /b 1
)

echo.
echo [3/6] Running Serial vs OpenMP equivalence check...
compare_omp.exe --size 256 --steps 500 --seed 42 --export
if errorlevel 1 (
    echo Equivalence check failed.
    exit /b 1
)

if /i "%1"=="--full" (
    echo.
    echo [3b/6] Running full multi-grid benchmark suite ^(256-2048^)...
    benchmark.exe
    if errorlevel 1 exit /b 1
) else (
    if not exist "results\benchmarks\benchmark_results.csv" (
        echo.
        echo [3b/6] Benchmark CSV missing; running benchmark.exe...
        benchmark.exe
        if errorlevel 1 exit /b 1
    ) else (
        echo.
        echo [3b/6] Reusing existing results\benchmarks\benchmark_results.csv ^(pass --full to re-run^).
    )
)

echo.
echo [4/6] Exporting 21 simulation frames for Three.js...
export_frames.exe
if errorlevel 1 (
    echo Frame export failed.
    exit /b 1
)

echo.
echo [5/6] Generating Python visualization plots...
if exist "C:\Users\suhas\AppData\Local\Programs\Python\Python313\python.exe" (
    "C:\Users\suhas\AppData\Local\Programs\Python\Python313\python.exe" visualization\visualize.py
) else (
    python visualization\visualize.py
)
if errorlevel 1 (
    echo Python visualization failed.
    exit /b 1
)

echo.
echo [6/6] Launching Three.js + Performance Dashboard at http://localhost:5173/ ...
echo Press Ctrl+C in this window when you want to stop the web server.
start "" http://localhost:5173/
call npm --prefix web run dev -- --port 5173

endlocal
