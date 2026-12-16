# Algorithms & Mathematical Models

## 1. 2.5D Navigation Graph
- **World Alignment:** `X, Z ∈ [-128, +128]`, discrete altitude layers $Y \in \{8, 14, 20, 26, 32\}$ u.
- **Safety Margins:** Static building AABBs are inflated by `1.5 u` horizontally and `1.5 u` vertically above `maxStructureY` (including rooftops, penthouses, and solar panels).
- **Movement Costs:**
  - Cardinal horizontal step: $s \in \{2, 4\}$ u
  - Diagonal horizontal step: $s \sqrt{2}$ (allowed only when both orthogonal neighbors are valid)
  - Vertical layer transition: $|\Delta Y| \cdot 1.25$ ($6 \times 1.25 = 7.5$ per layer)

## 2. Dijkstra & A* Path Planning
- Both solvers operate on the identical `navigationGraph.js` neighbor list and validate every edge $(u, v)$ against all 139 inflated building AABBs via 3D slab intersection (`isSegmentCollisionFree`).
- **A* Admissible 2.5D Heuristic:**
  $$h(n) = s \cdot \bigl(\max(\Delta x, \Delta z) + (\sqrt{2}-1)\min(\Delta x, \Delta z)\bigr) + |y_n - y_{\text{goal}}| \cdot 1.25$$
  This equals the exact obstacle-free 8-way + vertical shortest path cost and never overestimates.

## 3. Safe Path Smoothing
- Greedy string-pulling (`smoothPath`) operates within constant-altitude spans so vertical climbs/descents are preserved, accepting a shortcut only when `isSegmentCollisionFree` passes.

## 4. 3D CPA Collision Prediction & Time-Aware Replanning
- **Closest Point of Approach (CPA):** Over horizon $H = 6.0$ s, relative position $\mathbf{r} = \mathbf{p}_{\text{obs}} - \mathbf{p}_{\text{uav}}$ and relative velocity $\mathbf{v}_{\text{rel}} = \mathbf{v}_{\text{obs}} - \mathbf{v}_{\text{uav}}$ give:
  $$t_{\text{CPA}} = \operatorname{clamp}\left(-\frac{\mathbf{r} \cdot \mathbf{v}_{\text{rel}}}{\|\mathbf{v}_{\text{rel}}\|^2}, 0, H\right), \quad d_{\min} = \|\mathbf{r} + \mathbf{v}_{\text{rel}} t_{\text{CPA}}\|$$
- **Combined Safety Radius:** $R_{\text{safe}} = 1.25 + r_{\text{obs}} + 1.5$ (`3.90 u` for birds, `4.25 u` for other UAVs).
- **Time-Aware Replanner (`pathReplanner.js`):** Runs A* with accumulated segment arrival times $[t_u - 0.3, t_v + 0.3]$ checked against each obstacle's predicted linear trajectory, followed by static + dynamic validation of the final smoothed path.
- **Safe Holding & Emergency States:** If replanning fails or cooldown is active, `findSafeHoldingPosition` searches valid nodes within `20 u` (or `45 u` for `EMERGENCY_AVOIDANCE`) that are collision-free during transit and stationary hold. If none exist, `EMERGENCY_NO_SAFE_PATH` holds and monitors; if $d < R_{\text{safe}}$ occurs, `SAFETY_VIOLATION` aborts the mission to `FAILED`.
