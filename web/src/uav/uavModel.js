import * as THREE from 'three';

/**
 * Detailed, lightweight Three.js quadcopter model.
 * Forward direction is +Z; Y is up. Span ~2.4 world units.
 */
export function createUAVModel({ accentColor = 0x38bdf8 } = {}) {
  const root = new THREE.Group();
  root.name = 'PrimaryUAV';

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.4,
    metalness: 0.6,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: 0.45,
    roughness: 0.3,
    metalness: 0.4,
  });
  const armMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.5,
    metalness: 0.7,
  });
  const skidMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.6,
    metalness: 0.5,
  });
  const propMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.3,
    metalness: 0.2,
    transparent: true,
    opacity: 0.88,
  });
  const frontLedMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });
  const rearLedMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });

  // Central fuselage + top canopy
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.24, 1.05), bodyMat);
  chassis.castShadow = true;
  root.add(chassis);

  const canopy = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.16, 0.65), accentMat);
  canopy.position.set(0, 0.18, -0.05);
  canopy.castShadow = true;
  root.add(canopy);

  // Front-facing camera / sensor pod (+Z)
  const camPod = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), bodyMat);
  camPod.position.set(0, -0.04, 0.55);
  root.add(camPod);

  const camLens = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.06, 10), accentMat);
  camLens.rotation.x = Math.PI / 2;
  camLens.position.set(0, -0.04, 0.66);
  root.add(camLens);

  // Landing skids (left & right rails + 4 struts)
  const railGeo = new THREE.CylinderGeometry(0.035, 0.035, 1.0, 6);
  railGeo.rotateX(Math.PI / 2);
  const strutGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.34, 6);

  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(railGeo, skidMat);
    rail.position.set(side * 0.42, -0.34, 0);
    root.add(rail);

    for (const zOff of [-0.28, 0.28]) {
      const strut = new THREE.Mesh(strutGeo, skidMat);
      strut.position.set(side * 0.34, -0.18, zOff);
      strut.rotation.z = side * 0.35;
      root.add(strut);
    }
  }

  // 4 diagonal arms, motors, LEDs, and propellers
  const armGeo = new THREE.BoxGeometry(0.08, 0.06, 1.18);
  const motorGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.14, 10);
  const bladeGeo = new THREE.BoxGeometry(0.82, 0.02, 0.09);
  const ledGeo = new THREE.SphereGeometry(0.055, 6, 6);

  const propellers = [];
  const armAngles = [Math.PI * 0.25, -Math.PI * 0.25, Math.PI * 0.75, -Math.PI * 0.75];
  const armReach = 0.84;

  armAngles.forEach((angle, idx) => {
    const mx = Math.sin(angle) * armReach;
    const mz = Math.cos(angle) * armReach;

    const arm = new THREE.Mesh(armGeo, armMat);
    arm.position.set(mx * 0.5, 0.02, mz * 0.5);
    arm.rotation.y = angle;
    arm.castShadow = true;
    root.add(arm);

    const motor = new THREE.Mesh(motorGeo, bodyMat);
    motor.position.set(mx, 0.09, mz);
    motor.castShadow = true;
    root.add(motor);

    const isFront = mz > 0;
    const led = new THREE.Mesh(ledGeo, isFront ? frontLedMat : rearLedMat);
    led.position.set(mx, -0.02, mz);
    root.add(led);

    const propGroup = new THREE.Group();
    propGroup.position.set(mx, 0.18, mz);
    const b1 = new THREE.Mesh(bladeGeo, propMat);
    const b2 = new THREE.Mesh(bladeGeo, propMat);
    b2.rotation.y = Math.PI / 2;
    propGroup.add(b1, b2);
    root.add(propGroup);

    propellers.push({ group: propGroup, dir: idx % 2 === 0 ? 1 : -1 });
  });

  return {
    mesh: root,
    boundingRadius: 1.25,
    halfHeight: 0.45,
    setPose(pos, yaw, pitch = 0, roll = 0) {
      root.position.set(pos.x, pos.y, pos.z);
      root.rotation.order = 'YXZ';
      root.rotation.y = yaw;
      root.rotation.x = pitch;
      root.rotation.z = roll;
    },
    updatePropellers(dtSec, throttle = 0) {
      if (throttle <= 0) return;
      const spinSpeed = 38.0 * throttle;
      for (let i = 0; i < propellers.length; i++) {
        propellers[i].group.rotation.y += propellers[i].dir * spinSpeed * dtSec;
      }
    },
  };
}
