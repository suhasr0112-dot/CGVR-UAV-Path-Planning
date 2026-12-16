import * as THREE from 'three';

export const UAV_CAMERA_MODES = {
  FREE: 'free',
  FOLLOW: 'follow',
  COCKPIT: 'cockpit',
};

/**
 * Manages Follow-UAV and Cockpit (FPV) camera modes alongside the city OrbitControls.
 */
export function createUAVCamera(cameraController) {
  let mode = UAV_CAMERA_MODES.FREE;
  const desiredPos = new THREE.Vector3();
  const desiredTarget = new THREE.Vector3();

  function setMode(newMode) {
    mode = newMode;
    cameraController.controls.enabled = (mode === UAV_CAMERA_MODES.FREE);
    if (mode === UAV_CAMERA_MODES.FREE) {
      cameraController.reset();
    }
  }

  function update(telemetry, isSpawned) {
    if (mode === UAV_CAMERA_MODES.FREE || !isSpawned) return;

    const { position, yaw } = telemetry;
    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);

    if (mode === UAV_CAMERA_MODES.FOLLOW) {
      desiredPos.set(
        position.x - fwdX * 15,
        Math.max(4.5, position.y + 6.5),
        position.z - fwdZ * 15
      );
      desiredTarget.set(
        position.x + fwdX * 6,
        position.y + 0.5,
        position.z + fwdZ * 6
      );
      cameraController.camera.position.lerp(desiredPos, 0.1);
      cameraController.controls.target.lerp(desiredTarget, 0.15);
      cameraController.camera.lookAt(cameraController.controls.target);
    } else if (mode === UAV_CAMERA_MODES.COCKPIT) {
      desiredPos.set(
        position.x + fwdX * 0.75,
        position.y + 0.1,
        position.z + fwdZ * 0.75
      );
      desiredTarget.set(
        position.x + fwdX * 18,
        position.y - 0.8,
        position.z + fwdZ * 18
      );
      cameraController.camera.position.lerp(desiredPos, 0.35);
      cameraController.controls.target.lerp(desiredTarget, 0.35);
      cameraController.camera.lookAt(cameraController.controls.target);
    }
  }

  return {
    getMode: () => mode,
    setMode,
    update,
  };
}
