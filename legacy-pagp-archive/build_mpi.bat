@echo off
setlocal

if not exist build mkdir build

set "MPI_INC=%MSMPI_INC%"
set "MPI_LIB=%MSMPI_LIB64%"

if "%MPI_INC%"=="" if exist "C:\Program Files (x86)\Microsoft SDKs\MPI\Include\mpi.h" (
    set "MPI_INC=C:\Program Files (x86)\Microsoft SDKs\MPI\Include"
    set "MPI_LIB=C:\Program Files (x86)\Microsoft SDKs\MPI\Lib\x64"
)

if "%MPI_INC%"=="" (
    echo [ERROR] Microsoft MPI SDK ^(mpi.h^) not found.
    echo Install MS-MPI Runtime and SDK first:
    echo   winget install --id Microsoft.msmpi --exact
    echo   winget install --id Microsoft.msmpisdk --exact
    exit /b 1
)

REM Strip trailing backslash if present so closing quote is not escaped as \"
if "%MPI_INC:~-1%"=="\" set "MPI_INC=%MPI_INC:~0,-1%"
if "%MPI_LIB:~-1%"=="\" set "MPI_LIB=%MPI_LIB:~0,-1%"

call "C:\Program Files\Microsoft Visual Studio\18\Community\VC\Auxiliary\Build\vcvars64.bat" > nul
if errorlevel 1 (
    echo [ERROR] Failed to initialize MSVC x64 environment.
    exit /b 1
)

echo Building mpi_sim.exe using MS-MPI SDK at "%MPI_INC%" ...
cl /nologo /std:c++17 /O2 /EHsc /W4 /I"include" /I"%MPI_INC%" /Fo"build\\" ^
   "src\city_layout.cpp" "src\serial_solver.cpp" "src\validation.cpp" "src\csv_export.cpp" "src\mpi_solver.cpp" "src\mpi_benchmark.cpp" ^
   /Fe"mpi_sim.exe" /link /LIBPATH:"%MPI_LIB%" msmpi.lib

if errorlevel 1 (
    echo [ERROR] Compilation of mpi_sim.exe failed.
    exit /b 1
)

echo Build succeeded: mpi_sim.exe
endlocal
