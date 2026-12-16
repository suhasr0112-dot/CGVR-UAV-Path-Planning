@echo off
setlocal

if not exist build mkdir build

call "C:\Program Files\Microsoft Visual Studio\18\Community\VC\Auxiliary\Build\vcvars64.bat" > nul
if errorlevel 1 (
    echo Failed to initialize MSVC x64 environment.
    exit /b 1
)

echo [1/4] Building serial_sim.exe ...
cl /nologo /std:c++17 /O2 /EHsc /W4 /I include /Fo:build\ ^
   src\city_layout.cpp src\serial_solver.cpp src\validation.cpp src\csv_export.cpp src\main_serial.cpp ^
   /Fe:serial_sim.exe
if errorlevel 1 exit /b 1

echo [2/4] Building tests_serial.exe ...
cl /nologo /std:c++17 /O2 /EHsc /W4 /I include /Fo:build\ ^
   src\city_layout.cpp src\serial_solver.cpp src\validation.cpp src\tests_serial.cpp ^
   /Fe:tests_serial.exe
if errorlevel 1 exit /b 1

echo [3/4] Building compare_omp.exe ...
cl /nologo /std:c++17 /O2 /EHsc /W4 /openmp /I include /Fo:build\ ^
   src\city_layout.cpp src\serial_solver.cpp src\omp_solver.cpp src\validation.cpp src\csv_export.cpp src\compare_omp.cpp ^
   /Fe:compare_omp.exe
if errorlevel 1 exit /b 1

echo [4/5] Building benchmark.exe ...
cl /nologo /std:c++17 /O2 /EHsc /W4 /openmp /I include /Fo:build\ ^
   src\city_layout.cpp src\serial_solver.cpp src\omp_solver.cpp src\validation.cpp src\benchmark.cpp ^
   /Fe:benchmark.exe
if errorlevel 1 exit /b 1

echo [5/5] Building export_frames.exe ...
cl /nologo /std:c++17 /O2 /EHsc /W4 /I include /Fo:build\ ^
   src\city_layout.cpp src\serial_solver.cpp src\validation.cpp src\csv_export.cpp src\export_frames.cpp ^
   /Fe:export_frames.exe
if errorlevel 1 exit /b 1

echo Build succeeded for all executables.
endlocal
