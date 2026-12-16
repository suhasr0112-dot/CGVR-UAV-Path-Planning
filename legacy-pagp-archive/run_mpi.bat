@echo off
setlocal
cd /d "%~dp0"

set "MPIEXEC=mpiexec"
where mpiexec >nul 2>nul
if errorlevel 1 (
    if exist "C:\Program Files\Microsoft MPI\Bin\mpiexec.exe" (
        set "MPIEXEC=C:\Program Files\Microsoft MPI\Bin\mpiexec.exe"
    ) else (
        echo [ERROR] mpiexec not found. Please install Microsoft MPI Runtime:
        echo   winget install --id Microsoft.msmpi --exact
        exit /b 1
    )
)

if not exist mpi_sim.exe (
    echo mpi_sim.exe not found; running build_mpi.bat...
    call build_mpi.bat
    if errorlevel 1 exit /b 1
)

if /i "%1"=="--benchmark" (
    echo Running MPI Benchmark Suite for 1, 2, and 4 processes...
    "%MPIEXEC%" -n 1 mpi_sim.exe --benchmark
    if errorlevel 1 exit /b 1
    "%MPIEXEC%" -n 2 mpi_sim.exe --benchmark
    if errorlevel 1 exit /b 1
    "%MPIEXEC%" -n 4 mpi_sim.exe --benchmark
    if errorlevel 1 exit /b 1

    echo Merging MPI benchmark results into JSON...
    C:\Users\suhas\AppData\Local\Programs\Python\Python313\python.exe scripts\merge_mpi_benchmarks.py
    if errorlevel 1 exit /b 1
    exit /b 0
)

set "NP=%1"
if "%NP%"=="" set "NP=4"
echo Running MPI verification with %NP% processes on 256x256 grid...
"%MPIEXEC%" -n %NP% mpi_sim.exe --size 256 --steps 500 --seed 42
endlocal
