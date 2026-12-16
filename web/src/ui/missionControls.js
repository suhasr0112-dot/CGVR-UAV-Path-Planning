import { FLIGHT_STATES } from '../uav/flightController.js';

/**
 * Wires Mission Controls, Path Planning, Algorithm Comparison, and Location Selection.
 */
export function bindMissionControls(app, el, { onPathPlanned, onMissionReset }) {
  el.btnSpawnUav.addEventListener('click', () => {
    const res = app.spawnUAVOnActiveRoute();
    el.uavStatusMsg.textContent = res.reason;
    el.uavStatusMsg.style.color = res.valid ? '#4ade80' : '#f87171';
  });

  el.btnStartFlight.addEventListener('click', () => {
    const res = app.uavController.start();
    if (!res.ok) {
      el.uavStatusMsg.textContent = res.reason;
      el.uavStatusMsg.style.color = '#f87171';
    } else {
      el.uavStatusMsg.textContent = 'Autonomous flight in progress...';
      el.uavStatusMsg.style.color = '#38bdf8';
    }
  });

  el.btnPauseFlight.addEventListener('click', () => {
    const t = app.uavController.getTelemetry();
    if (t.state === FLIGHT_STATES.PAUSED) {
      app.uavController.resume();
      el.uavStatusMsg.textContent = 'Flight resumed.';
    } else {
      app.uavController.pause();
      el.uavStatusMsg.textContent = 'Flight paused.';
    }
  });

  el.btnResetFlight.addEventListener('click', () => {
    app.safetyController.reset();
    app.navVisualizer.setAlternativePath(null);
    app.uavController.reset();
    if (onMissionReset) onMissionReset();
    el.uavStatusMsg.textContent = 'Mission reset to start position.';
    el.uavStatusMsg.style.color = '';
  });

  el.rangeSpeed.addEventListener('input', (e) => {
    const s = parseFloat(e.target.value);
    el.valSpeed.textContent = String(s);
    app.uavController.setSpeed(s);
  });

  el.btnModeStart.addEventListener('click', () => {
    app.setSelectionMode('start');
    el.btnModeStart.classList.add('btn-primary');
    el.btnModeDest.classList.remove('btn-primary');
  });

  el.btnModeDest.addEventListener('click', () => {
    app.setSelectionMode('dest');
    el.btnModeDest.classList.add('btn-primary');
    el.btnModeStart.classList.remove('btn-primary');
  });

  el.selectAltitude.addEventListener('change', (e) => {
    app.setSelectedLayer(parseInt(e.target.value, 10));
  });

  el.selectSpacing.addEventListener('change', (e) => {
    app.setSpacing(parseInt(e.target.value, 10));
  });

  el.preset1.addEventListener('click', () => app.applyPresetMission('parkToDowntown'));
  el.preset2.addEventListener('click', () => app.applyPresetMission('southToNorth'));
  el.preset3.addEventListener('click', () => app.applyPresetMission('westToEast'));
  el.btnClearMarkers.addEventListener('click', () => app.clearMarkers());

  el.selectAlgo.addEventListener('change', (e) => app.setAlgorithm(e.target.value));
  el.togSmooth.addEventListener('change', (e) => app.setSmoothPath(e.target.checked));
  el.btnCalcPath.addEventListener('click', () => {
    const out = app.calculatePath();
    if (onPathPlanned) onPathPlanned(out);
  });
  el.btnClearPath.addEventListener('click', () => app.clearPath());
}
