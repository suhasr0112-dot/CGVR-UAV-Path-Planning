import * as THREE from 'three';

/**
 * Create and configure the WebGLRenderer matching the PAGP visual quality.
 */
export function createRenderer(canvasHost) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  canvasHost.appendChild(renderer.domElement);

  function resize() {
    const w = canvasHost.clientWidth || 800;
    const h = canvasHost.clientHeight || 600;
    renderer.setSize(w, h);
    return { width: w, height: h };
  }

  return { renderer, resize };
}
