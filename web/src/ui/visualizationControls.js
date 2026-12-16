import { UAV_CAMERA_MODES } from '../uav/uavCamera.js';

/**
 * Wires Camera Presets, Navigation Grid Visualization, Sensor Rays, and Safety Zones.
 */
export function bindVisualizationControls(app, el) {
  const presetButtons = {
    iso: el.camIso,
    elevated: el.camElevated,
    top: el.camTop,
    persp: el.camPersp,
    follow: el.camFollow,
    cockpit: el.camCockpit,
  };

  function setActiveCamButton(activeKey) {
    Object.entries(presetButtons).forEach(([key, btn]) => {
      btn.classList.toggle('active', key === activeKey);
    });
  }

  Object.entries(presetButtons).forEach(([key, btn]) => {
    btn.addEventListener('click', () => {
      if (key === 'follow') {
        app.uavCamera.setMode(UAV_CAMERA_MODES.FOLLOW);
      } else if (key === 'cockpit') {
        app.uavCamera.setMode(UAV_CAMERA_MODES.COCKPIT);
      } else {
        app.uavCamera.setMode(UAV_CAMERA_MODES.FREE);
        app.cameraController.setPreset(key);
      }
      setActiveCamButton(key);
    });
  });

  el.camReset.addEventListener('click', () => {
    app.uavCamera.setMode(UAV_CAMERA_MODES.FREE);
    app.cameraController.reset();
    setActiveCamButton('iso');
  });

  el.selectVisLayer.addEventListener('change', (e) => {
    app.navVisualizer.setLayerFilter(parseInt(e.target.value, 10));
  });

  el.togGrid.addEventListener('change', (e) => app.navVisualizer.setShowGrid(e.target.checked));
  el.togValid.addEventListener('change', (e) => app.navVisualizer.setShowValid(e.target.checked));
  el.togBlocked.addEventListener('change', (e) => app.navVisualizer.setShowBlocked(e.target.checked));
  el.togBounds.addEventListener('change', (e) => app.navVisualizer.setShowBounds(e.target.checked));
  el.togExplored.addEventListener('change', (e) => app.navVisualizer.setShowExplored(e.target.checked));

  el.togSensors.addEventListener('change', (e) => app.sensorSystem.setEnabled(e.target.checked));
  el.togSensorRays.addEventListener('change', (e) => app.sensorSystem.setShowRays(e.target.checked));
  el.togSensorVertical.addEventListener('change', (e) => app.sensorSystem.setShowVerticalRays(e.target.checked));
  el.togSensorDown.addEventListener('change', (e) => {
    app.sensorSystem.setSensorDirectionEnabled('downward', e.target.checked);
  });

  el.togAvoidance.addEventListener('change', (e) => app.safetyController.setEnabled(e.target.checked));
  el.togSafetyZones.addEventListener('change', (e) => app.navVisualizer.setShowSafetyZones(e.target.checked));
  el.togAltRoute.addEventListener('change', (e) => app.navVisualizer.setShowAltRoute(e.target.checked));
}
