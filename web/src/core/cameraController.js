import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export const CAMERA_PRESETS = {
  iso:      { pos: new THREE.Vector3(165, 145, 165), target: new THREE.Vector3(0, 0, 0) },
  elevated: { pos: new THREE.Vector3(210, 120, 210), target: new THREE.Vector3(0, 0, 0) },
  top:      { pos: new THREE.Vector3(0, 290, 0.5),   target: new THREE.Vector3(0, 0, 0) },
  persp:    { pos: new THREE.Vector3(0, 68, 195),    target: new THREE.Vector3(0, 0, 0) },
};

/**
 * Manage PerspectiveCamera, OrbitControls, and smooth preset transitions.
 */
export function createCameraController(domElement) {
  const camera = new THREE.PerspectiveCamera(45, 1, 0.5, 2000);
  camera.position.copy(CAMERA_PRESETS.iso.pos);

  const controls = new OrbitControls(camera, domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.target.copy(CAMERA_PRESETS.iso.target);
  controls.maxPolarAngle = Math.PI * 0.46;
  controls.minDistance = 28;
  controls.maxDistance = 600;

  let transition = null;
  let activePreset = 'iso';

  controls.addEventListener('start', () => {
    transition = null;
  });

  function setPreset(name) {
    const preset = CAMERA_PRESETS[name];
    if (!preset) return;
    activePreset = name;
    transition = {
      toPos: preset.pos.clone(),
      toTarget: preset.target.clone(),
    };
  }

  function reset() {
    setPreset(activePreset);
  }

  function updateAspect(width, height) {
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  function update() {
    if (transition) {
      camera.position.lerp(transition.toPos, 0.12);
      controls.target.lerp(transition.toTarget, 0.12);
      if (camera.position.distanceTo(transition.toPos) < 0.3) {
        camera.position.copy(transition.toPos);
        controls.target.copy(transition.toTarget);
        transition = null;
      }
    }
    controls.update();
    if (camera.position.y < 4.0) camera.position.y = 4.0;
  }

  return {
    camera,
    controls,
    setPreset,
    reset,
    updateAspect,
    update,
  };
}
