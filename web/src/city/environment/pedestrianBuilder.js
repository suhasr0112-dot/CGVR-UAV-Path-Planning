import * as THREE from 'three';

// Builds ~36 instanced low-poly pedestrians walking along verified Concrete (2)
// sidewalks and Vegetation (3) park paths, avoiding roads, buildings, and water.
export function buildPedestrians({ parentGroup, materials, width, height, rng }) {
  const isWalkable = (r, c) =>
    r >= 3 && r < height - 3 && c >= 3 && c < width - 3 &&
    (materials[r * width + c] === 2 || materials[r * width + c] === 3);

  // Find straight walkable segments (length >= 10 cells)
  const agents = [];
  const targetCount = 36;

  for (let attempt = 0; attempt < 900 && agents.length < targetCount; attempt++) {
    const r = 4 + Math.floor(rng() * (height - 8));
    const c = 4 + Math.floor(rng() * (width - 8));
    if (!isWalkable(r, c)) continue;

    const horizontal = rng() > 0.5;
    let span = 0;
    for (let step = 1; step <= 14; step++) {
      const nr = horizontal ? r : r + step;
      const nc = horizontal ? c + step : c;
      if (!isWalkable(nr, nc)) break;
      span = step;
    }
    if (span < 7) continue;

    // Ensure not right on top of another pedestrian's start
    const tooClose = agents.some((a) => Math.hypot(a.baseR - r, a.baseC - c) < 8);
    if (tooClose) continue;

    agents.push({
      baseR: r,
      baseC: c,
      horizontal,
      span: span - 1,
      speed: 0.45 + rng() * 0.45,
      phase: rng() * Math.PI * 2,
      scale: 0.92 + rng() * 0.22,
    });
  }

  const count = agents.length;
  if (count === 0) {
    return { count: 0, update: () => {} };
  }

  // Shared geometries (total height ~1.9 units, clearly visible at isometric view)
  const headGeo = new THREE.SphereGeometry(0.18, 7, 6);
  const torsoGeo = new THREE.BoxGeometry(0.42, 0.62, 0.24);
  const armGeo = new THREE.BoxGeometry(0.14, 0.52, 0.14);
  const legGeo = new THREE.BoxGeometry(0.16, 0.58, 0.16);

  const skinMat = new THREE.MeshStandardMaterial({ roughness: 0.75 });
  const clothMat = new THREE.MeshStandardMaterial({ roughness: 0.8 });
  const legMat = new THREE.MeshStandardMaterial({ roughness: 0.85 });

  const headMesh = new THREE.InstancedMesh(headGeo, skinMat, count);
  const torsoMesh = new THREE.InstancedMesh(torsoGeo, clothMat, count);
  const leftArmMesh = new THREE.InstancedMesh(armGeo, clothMat, count);
  const rightArmMesh = new THREE.InstancedMesh(armGeo, clothMat, count);
  const leftLegMesh = new THREE.InstancedMesh(legGeo, legMat, count);
  const rightLegMesh = new THREE.InstancedMesh(legGeo, legMat, count);

  const skinPalette = [
    new THREE.Color('#f1c27d'),
    new THREE.Color('#e0ac69'),
    new THREE.Color('#c68642'),
    new THREE.Color('#8d5524'),
  ];
  const shirtPalette = [
    new THREE.Color('#e11d48'),
    new THREE.Color('#2563eb'),
    new THREE.Color('#f59e0b'),
    new THREE.Color('#10b981'),
    new THREE.Color('#f8fafc'),
    new THREE.Color('#8b5cf6'),
    new THREE.Color('#06b6d4'),
  ];
  const pantPalette = [
    new THREE.Color('#1e293b'),
    new THREE.Color('#334155'),
    new THREE.Color('#475569'),
    new THREE.Color('#1e3a8a'),
  ];

  agents.forEach((_, i) => {
    const skin = skinPalette[Math.floor(rng() * skinPalette.length)];
    const shirt = shirtPalette[Math.floor(rng() * shirtPalette.length)];
    const pants = pantPalette[Math.floor(rng() * pantPalette.length)];
    headMesh.setColorAt(i, skin);
    torsoMesh.setColorAt(i, shirt);
    leftArmMesh.setColorAt(i, shirt);
    rightArmMesh.setColorAt(i, shirt);
    leftLegMesh.setColorAt(i, pants);
    rightLegMesh.setColorAt(i, pants);
  });

  [headMesh, torsoMesh, leftArmMesh, rightArmMesh, leftLegMesh, rightLegMesh].forEach((m) => {
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    parentGroup.add(m);
  });

  const dummy = new THREE.Object3D();

  function update(timeSec) {
    for (let i = 0; i < count; i++) {
      const a = agents[i];
      const u = 0.5 + 0.5 * Math.sin(timeSec * a.speed + a.phase);
      const dirSign = Math.cos(timeSec * a.speed + a.phase) >= 0 ? 1 : -1;

      const curC = a.baseC + (a.horizontal ? u * a.span : 0);
      const curR = a.baseR + (a.horizontal ? 0 : u * a.span);
      const wx = curC - width * 0.5 + 0.5;
      const wz = curR - height * 0.5 + 0.5;
      const yaw = a.horizontal ? (dirSign > 0 ? Math.PI * 0.5 : -Math.PI * 0.5) : (dirSign > 0 ? 0 : Math.PI);
      const s = a.scale;
      const swing = Math.sin(timeSec * a.speed * 7.5 + a.phase) * 0.45;

      // Torso
      dummy.position.set(wx, 0.92 * s, wz);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      torsoMesh.setMatrixAt(i, dummy.matrix);

      // Head
      dummy.position.set(wx, 1.44 * s, wz);
      dummy.updateMatrix();
      headMesh.setMatrixAt(i, dummy.matrix);

      // Side offset vector perpendicular to facing direction
      const rx = Math.cos(yaw) * 0.29 * s;
      const rz = -Math.sin(yaw) * 0.29 * s;
      const lx = Math.cos(yaw) * 0.11 * s;
      const lz = -Math.sin(yaw) * 0.11 * s;

      // Left & Right Arms
      dummy.position.set(wx - rx, 0.90 * s, wz - rz);
      dummy.rotation.set(swing, yaw, 0);
      dummy.updateMatrix();
      leftArmMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(wx + rx, 0.90 * s, wz + rz);
      dummy.rotation.set(-swing, yaw, 0);
      dummy.updateMatrix();
      rightArmMesh.setMatrixAt(i, dummy.matrix);

      // Left & Right Legs
      dummy.position.set(wx - lx, 0.30 * s, wz - lz);
      dummy.rotation.set(-swing * 0.9, yaw, 0);
      dummy.updateMatrix();
      leftLegMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(wx + lx, 0.30 * s, wz + lz);
      dummy.rotation.set(swing * 0.9, yaw, 0);
      dummy.updateMatrix();
      rightLegMesh.setMatrixAt(i, dummy.matrix);
    }

    headMesh.instanceMatrix.needsUpdate = true;
    torsoMesh.instanceMatrix.needsUpdate = true;
    leftArmMesh.instanceMatrix.needsUpdate = true;
    rightArmMesh.instanceMatrix.needsUpdate = true;
    leftLegMesh.instanceMatrix.needsUpdate = true;
    rightLegMesh.instanceMatrix.needsUpdate = true;
  }

  update(0);
  return { count, update };
}
