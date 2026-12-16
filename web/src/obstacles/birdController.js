import * as THREE from 'three';
import { createDynamicObstacle } from './dynamicObstacle.js';

const bodyGeo = new THREE.ConeGeometry(0.24, 0.95, 6);
bodyGeo.rotateX(Math.PI / 2);
const wingGeo = new THREE.BoxGeometry(0.9, 0.04, 0.32);
wingGeo.translate(0.45, 0, 0);

const birdBodyMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6 });
const birdWingMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.7 });

/**
 * Create a lightweight 3D bird with animated flapping wings and a deterministic
 * elliptical patrol trajectory across the urban airspace.
 */
export function createBirdObstacle({
  id,
  centerX,
  centerZ,
  radiusX,
  radiusZ,
  altitude,
  angularSpeed,
  initialPhase,
  flapSpeed = 10,
}) {
  const visual = new THREE.Group();

  const body = new THREE.Mesh(bodyGeo, birdBodyMat);
  body.castShadow = true;
  visual.add(body);

  const leftWing = new THREE.Mesh(wingGeo, birdWingMat);
  leftWing.position.set(0.08, 0.04, 0);
  const rightWing = new THREE.Mesh(wingGeo, birdWingMat);
  rightWing.scale.x = -1;
  rightWing.position.set(-0.08, 0.04, 0);
  visual.add(leftWing, rightWing);

  let phase = initialPhase;
  let flapPhase = initialPhase * 2.3;

  function computePose(state, ph) {
    const x = centerX + Math.cos(ph) * radiusX;
    const z = centerZ + Math.sin(ph) * radiusZ;
    const y = altitude + Math.sin(ph * 2.0) * 1.4;

    const vx = -Math.sin(ph) * radiusX * angularSpeed;
    const vz = Math.cos(ph) * radiusZ * angularSpeed;
    const vy = Math.cos(ph * 2.0) * 2.8 * angularSpeed;

    state.position.x = x;
    state.position.y = y;
    state.position.z = z;
    state.velocity.vx = vx;
    state.velocity.vy = vy;
    state.velocity.vz = vz;
    state.yaw = Math.atan2(vx, vz);
  }

  const obstacle = createDynamicObstacle({
    id,
    type: 'bird',
    boundingRadius: 1.15,
    visualGroup: visual,
    onUpdate(state, dtSec) {
      phase += angularSpeed * dtSec;
      flapPhase += flapSpeed * dtSec;
      computePose(state, phase);

      const flapAngle = Math.sin(flapPhase) * 0.55;
      leftWing.rotation.z = flapAngle;
      rightWing.rotation.z = -flapAngle;
    },
    onReset(state) {
      phase = initialPhase;
      flapPhase = initialPhase * 2.3;
      computePose(state, phase);
      leftWing.rotation.z = 0;
      rightWing.rotation.z = 0;
    },
  });

  obstacle.reset();
  return obstacle;
}
