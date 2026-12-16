import { createSimulationHUD } from './simulationHUD.js';
import { bindMissionControls } from './missionControls.js';
import { bindVisualizationControls } from './visualizationControls.js';

/**
 * Top-level Dashboard coordinator binding HUD, Mission Controls,
 * Dynamic Obstacle Controls, Visualization Controls, and Analytics.
 */
export function createDashboard(el, metrics) {
  const hud = createSimulationHUD(el);

  function formatNode(node) {
    if (!node) return '--';
    return `(${node.x.toFixed(0)}, ${node.y}u, ${node.z.toFixed(0)})`;
  }

  function onReady(summary) {
    el.gridDims.textContent = `${summary.width} × ${summary.height}`;
    el.statBuildings.textContent = String(summary.buildingCount);
    el.statMaxHeight.textContent = `${summary.maxBuildingHeight.toFixed(1)} u`;
    el.statTrees.textContent = String(summary.treeCount);
    el.statTraffic.textContent = `${summary.vehicles} / ${summary.pedestrians}`;
    el.statusBadge.textContent = `City Ready • ${summary.buildingCount} Buildings`;
    el.statusBadge.className = 'badge badge-ready';
  }

  function onNavUpdate({ navGrid, startNode, destNode }) {
    el.navDims.textContent = `${navGrid.gridCols} × ${navGrid.gridRows} × ${navGrid.layerCount}`;
    el.navTotal.textContent = navGrid.totalNodes.toLocaleString();
    el.navValid.textContent = navGrid.validCount.toLocaleString();
    el.navBlocked.textContent = navGrid.blockedCount.toLocaleString();
    el.navTime.textContent = `${navGrid.buildTimeMs.toFixed(1)} ms`;
    el.valStart.textContent = formatNode(startNode);
    el.valDest.textContent = formatNode(destNode);
  }

  function onSelectionFeedback({ accepted, message }) {
    el.selectionFeedback.textContent = message;
    el.selectionFeedback.style.color = accepted ? '#4ade80' : '#f87171';
  }

  function onPathUpdate(planOut) {
    if (!planOut) {
      metrics.resetMissionMetrics();
    }
    metrics.recordPlan(planOut);
    hud.updateAnalytics(metrics.getSnapshot());

    if (!planOut) {
      el.pathStatus.textContent = 'Path cleared.';
      el.pathStatus.style.color = '';
      el.pmNodes.textContent = '--';
      el.compareMetrics.classList.add('hidden');
      return;
    }

    if (planOut.mode === 'compare') {
      const { dijkstra: d, astar: a } = planOut;
      el.compareMetrics.classList.remove('hidden');
      if (el.cmpConfigLabel) {
        const sp = el.selectSpacing ? `${el.selectSpacing.value}u` : '';
        el.cmpConfigLabel.textContent = `Identical Graph (${sp} • ${el.valStart.textContent} → ${el.valDest.textContent})`;
      }

      if (!d.success && !a.success) {
        el.pathStatus.textContent = d.reason;
        el.pathStatus.style.color = '#f87171';
      } else {
        el.pathStatus.textContent = 'Compared Dijkstra vs A* on identical graph.';
        el.pathStatus.style.color = '#4ade80';
      }

      el.cmpDijkstra.textContent = d.success
        ? `${d.planningTimeMs.toFixed(2)} ms / ${d.nodesExplored.toLocaleString()}`
        : 'Unreachable';
      el.cmpAstar.textContent = a.success
        ? `${a.planningTimeMs.toFixed(2)} ms / ${a.nodesExplored.toLocaleString()}`
        : 'Unreachable';

      const costMatch = d.success && a.success && Math.abs(d.totalCost - a.totalCost) < 1e-6;
      el.cmpCostMatch.textContent = d.success && a.success
        ? (costMatch ? `Exact (${a.totalCost.toFixed(2)})` : `Diff (${d.totalCost.toFixed(2)} vs ${a.totalCost.toFixed(2)})`)
        : '--';
      el.cmpLength.textContent = d.success && a.success
        ? `${d.pathLength.toFixed(1)} / ${a.pathLength.toFixed(1)} u`
        : '--';
      return;
    }

    el.compareMetrics.classList.add('hidden');

    if (!planOut.success) {
      el.pathStatus.textContent = planOut.reason;
      el.pathStatus.style.color = '#f87171';
      el.pmNodes.textContent = '--';
      return;
    }

    const r = planOut.result;
    el.pathStatus.textContent = `${r.algorithm.toUpperCase()} route found.`;
    el.pathStatus.style.color = '#4ade80';
    el.pmNodes.textContent = r.smoothedPath
      ? `${r.nodeCount} → ${r.smoothedNodeCount}`
      : String(r.nodeCount);
  }

  function bindApp(app) {
    bindMissionControls(app, el, {
      onMissionReset: () => {
        metrics.resetMissionMetrics();
        hud.updateAnalytics(metrics.getSnapshot());
      },
    });
    bindVisualizationControls(app, el);

    function refreshPopulationControls() {
      const birds = app.obstacleSpawner.getBirdCount();
      const uavs = app.obstacleSpawner.getOtherUAVCount();
      const maxPerType = app.obstacleSpawner.maxPerType;

      el.valBirdCount.textContent = String(birds);
      el.btnBirdDec.disabled = birds <= 0;
      el.btnBirdInc.disabled = birds >= maxPerType;

      el.valUavCount.textContent = String(uavs);
      el.btnUavDec.disabled = uavs <= 0;
      el.btnUavInc.disabled = uavs >= maxPerType;

      el.senActiveObs.textContent = String(birds + uavs);
    }

    function refreshControlledList() {
      const list = app.obstacleSpawner.getControlledObstacles();
      el.ctrlObstacleList.innerHTML = '';
      if (list.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'empty-hint';
        empty.textContent = 'No controlled obstacles active.';
        el.ctrlObstacleList.appendChild(empty);
        return;
      }
      list.forEach((obs) => {
        const row = document.createElement('div');
        row.className = 'stat-row';
        row.style.fontSize = '11px';
        const label = document.createElement('span');
        label.textContent = `${obs.id} (${obs.scenario}, y=${obs.position.y.toFixed(0)}u)`;
        const rm = document.createElement('button');
        rm.className = 'mini-btn';
        rm.textContent = '×';
        rm.addEventListener('click', () => {
          app.obstacleSpawner.despawnById(obs.id);
          refreshControlledList();
          refreshPopulationControls();
        });
        row.append(label, rm);
        el.ctrlObstacleList.appendChild(row);
      });
    }

    refreshPopulationControls();

    el.btnBirdInc.addEventListener('click', () => { app.obstacleSpawner.addBird(); refreshPopulationControls(); });
    el.btnBirdDec.addEventListener('click', () => { app.obstacleSpawner.removeBird(); refreshPopulationControls(); });
    el.btnUavInc.addEventListener('click', () => { app.obstacleSpawner.addOtherUAV(); refreshPopulationControls(); });
    el.btnUavDec.addEventListener('click', () => { app.obstacleSpawner.removeOtherUAV(); refreshPopulationControls(); });

    el.btnObsRandom.addEventListener('click', () => {
      app.switchObstacleMode('random');
      el.btnObsRandom.classList.add('btn-primary');
      el.btnObsControlled.classList.remove('btn-primary');
      el.randomObstacleControls.classList.remove('hidden');
      el.controlledObstacleControls.classList.add('hidden');
      refreshPopulationControls();
    });

    el.btnObsControlled.addEventListener('click', () => {
      app.switchObstacleMode('controlled');
      el.btnObsControlled.classList.add('btn-primary');
      el.btnObsRandom.classList.remove('btn-primary');
      el.controlledObstacleControls.classList.remove('hidden');
      el.randomObstacleControls.classList.add('hidden');
      refreshControlledList();
      refreshPopulationControls();
    });

    const presetMap = {
      ctrlPCross: 'birdCross',
      ctrlPDescend: 'birdDescend',
      ctrlPHeadOn: 'uavHeadOn',
      ctrlPParallel: 'parallelSafe',
      ctrlPAway: 'moveAway',
      ctrlPMulti: 'multiConverge',
    };
    Object.entries(presetMap).forEach(([elKey, presetKey]) => {
      el[elKey].addEventListener('click', () => {
        app.spawnControlledPreset(presetKey);
        refreshControlledList();
        refreshPopulationControls();
      });
    });

    el.togCtrlDebug.addEventListener('change', (e) => app.obstacleSpawner.setControlledDebugVisible(e.target.checked));
    el.btnCtrlReset.addEventListener('click', () => {
      app.obstacleSpawner.resetControlledObstacles();
      refreshControlledList();
      refreshPopulationControls();
    });
    el.btnCtrlSpawn.addEventListener('click', () => {
      const xRaw = parseFloat(el.ctrlX.value);
      const yRaw = parseFloat(el.ctrlY.value);
      const zRaw = parseFloat(el.ctrlZ.value);
      const customStart = (Number.isFinite(xRaw) && Number.isFinite(yRaw) && Number.isFinite(zRaw))
        ? { x: xRaw, y: yRaw, z: zRaw }
        : null;
      app.obstacleSpawner.spawnControlledObstacle({
        type: el.ctrlType.value,
        scenario: el.ctrlScenario.value,
        speed: Math.max(0, Math.min(35, parseFloat(el.ctrlSpeed.value) || 10)),
        refPose: app.getObstacleReferencePose(),
        customStart,
      });
      refreshControlledList();
      refreshPopulationControls();
    });
  }

  return {
    hud,
    onReady,
    onNavUpdate,
    onSelectionFeedback,
    onPathUpdate,
    bindApp,
  };
}
