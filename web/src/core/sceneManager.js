import * as THREE from 'three';

/**
 * Create the Three.js Scene with the exact PAGP sky background, fog, and lighting rig.
 */
export function createSceneManager() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b1220);
  scene.fog = new THREE.FogExp2(0x0b1220, 0.00095);

  // Ambient + sky/ground hemisphere fill
  scene.add(new THREE.HemisphereLight(0xa5d8ff, 0x1e293b, 0.78));
  scene.add(new THREE.AmbientLight(0xffffff, 0.18));

  // Primary directional sun light with soft shadows
  const dirLight = new THREE.DirectionalLight(0xfff7ed, 1.35);
  dirLight.position.set(130, 200, 110);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.width = 1024;
  dirLight.shadow.mapSize.height = 1024;
  dirLight.shadow.camera.near = 20;
  dirLight.shadow.camera.far = 520;
  const shadowBound = 145;
  dirLight.shadow.camera.left = -shadowBound;
  dirLight.shadow.camera.right = shadowBound;
  dirLight.shadow.camera.top = shadowBound;
  dirLight.shadow.camera.bottom = -shadowBound;
  dirLight.shadow.bias = -0.0007;
  scene.add(dirLight);

  // Cool rim/fill light so shaded building facades retain architectural depth
  const fillLight = new THREE.DirectionalLight(0x93c5fd, 0.35);
  fillLight.position.set(-140, 110, -120);
  scene.add(fillLight);

  return { scene, dirLight, fillLight };
}
