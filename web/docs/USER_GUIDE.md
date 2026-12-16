# User Guide & Demonstration Workflow

## 1. Camera & Viewport Controls
- **Orbit / Zoom / Pan:** Left-drag to orbit, scroll wheel to zoom, right-drag to pan.
- **Camera Presets:** `Isometric`, `Elevated`, `Top-Down`, `Perspective`, `Follow UAV`, `Cockpit`, and `Reset`.

## 2. Mission Workflow
1. **Select Locations:** Use presets (`Park→DT`, `S→N`, `W→E`) or choose `Select Start` / `Select Dest`, pick a target altitude (`8 u`–`32 u`), and click any open road, plaza, or park. Invalid locations (buildings, water) are rejected with feedback.
2. **Plan Route:** Choose `A*`, `Dijkstra`, or `Compare Both`, optionally toggle `Safe Path Smoothing` and `Show Explored Nodes`, then click **Calculate Path**.
3. **Fly:** Click **Spawn UAV**, adjust **Cruise Speed** (`4–36 u/s`), and click **Start Mission**. Use **Pause/Resume** and **Reset** at any time.

## 3. Dynamic Obstacle Modes
- **Random Mode:** Use `[−]` / `[+]` steppers (`0–20` per type) to add or remove seeded autonomous birds and other UAVs.
- **Controlled Test Mode:** Switch to `Controlled Test` and use the 6 quick presets (`1. Bird Cross`, `2. Bird Descend`, `3. UAV Head-On`, `4. Parallel Safe`, `5. Move Away`, `6. Multi Converge`) or expand `Custom Obstacle Config` to spawn obstacles at custom `(X, Y, Z)` coordinates and speeds.

## 4. 3–5 Minute Demonstration Sequence
1. **City Overview:** Show the 139-building 3D city using `Isometric`, `Elevated`, and `Top-Down` camera presets; toggle `Navigation Grid` and `Building Collision AABBs`.
2. **Start & Destination:** Load `Park→DT` or click start/destination on the map; show invalid building/water rejection.
3. **Algorithm Comparison:** Run `Compare Both` to show Dijkstra vs A* returning identical optimal cost (`138.64`) with A* exploring far fewer nodes (`356` vs `38,291`).
4. **Autonomous Flight:** Enable `Safe Path Smoothing`, click `Spawn UAV`, switch to `Follow UAV`, and start the mission.
5. **Controlled Avoidance:** Switch to `Controlled Test`, trigger `1. Bird Cross` or `2. Bird Descend` and `3. UAV Head-On`, observing 3D sensor rays turning red, `SLOWDOWN` / `AVOIDING` cyan alternative route, and safe return to the original destination.
6. **Emergency & Analytics:** Point out `Live Simulation HUD & Safety` and `Mission Analytics` (`Graph Path Cost`, `Geometric Length`, `Replans`, `Min Observed Sep`, `Safety Violations`, `Mission Status`).
