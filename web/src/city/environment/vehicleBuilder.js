import * as THREE from 'three';

// Builds ~22 low-poly instanced vehicles (compact cars, sedans, SUVs, two-wheelers, buses)
// placed on verified Asphalt (0) roads and parking bays, with slow path animation for moving cars.
export function buildVehicles({ parentGroup, materials, width, height, rng }) {
  const isRoad = (r, c) =>
    r >= 3 && r < height - 3 && c >= 3 && c < width - 3 && materials[r * width + c] === 0;

  const VEHICLE_SPECS = {
    compact: { len: 1.9, wid: 1.0, h: 0.65, cabLen: 1.0, cabH: 0.45 },
    sedan:   { len: 2.3, wid: 1.08, h: 0.68, cabLen: 1.2, cabH: 0.48 },
    suv:     { len: 2.5, wid: 1.18, h: 0.82, cabLen: 1.55, cabH: 0.56 },
    bike:    { len: 1.25, wid: 0.42, h: 0.55, cabLen: 0.5, cabH: 0.32 },
    bus:     { len: 4.2, wid: 1.32, h: 1.45, cabLen: 3.8, cabH: 0.52 },
  };

  const vehicles = [];
  const laneOffsets = [24, 26, 49, 51, 74, 76, 174, 176, 199, 201, 224, 226];

  // 1. Add 12 moving vehicles on clear horizontal & vertical asphalt lanes
  for (let i = 0; i < laneOffsets.length && vehicles.length < 12; i++) {
    const horizontal = i % 2 === 0;
    const fixedCoord = laneOffsets[i];
    const dir = (fixedCoord % 2 === 0) ? -1 : 1; // separate opposing lanes

    // Find a continuous unobstructed asphalt stretch >= 36 cells
    let bestStart = -1;
    let bestLen = 0;
    let curStart = -1;
    let curLen = 0;

    for (let k = 8; k < (horizontal ? width : height) - 8; k++) {
      const ok = horizontal ? isRoad(fixedCoord, k) : isRoad(k, fixedCoord);
      if (ok) {
        if (curStart < 0) curStart = k;
        curLen++;
        if (curLen > bestLen) {
          bestLen = curLen;
          bestStart = curStart;
        }
      } else {
        curStart = -1;
        curLen = 0;
      }
    }

    if (bestLen >= 30) {
      const types = ['compact', 'sedan', 'suv', 'bike', 'bus'];
      const type = (i === 1 || i === 8) ? 'bus' : (i === 3 || i === 10 ? 'bike' : types[i % 3]);
      vehicles.push({
        type,
        moving: true,
        horizontal,
        fixedCoord,
        start: bestStart + 2,
        span: bestLen - 4,
        dir,
        speed: type === 'bus' ? 2.6 : (3.4 + rng() * 2.0),
        offset: rng() * (bestLen - 4),
      });
    }
  }

  // 2. Add 10 parked vehicles along road edges bordering Concrete (2)
  for (let attempt = 0; attempt < 500 && vehicles.length < 22; attempt++) {
    const r = 6 + Math.floor(rng() * (height - 12));
    const c = 6 + Math.floor(rng() * (width - 12));
    if (!isRoad(r, c)) continue;

    const nearConcreteH = materials[(r - 1) * width + c] === 2 || materials[(r + 1) * width + c] === 2;
    const nearConcreteV = materials[r * width + (c - 1)] === 2 || materials[r * width + (c + 1)] === 2;
    if (!nearConcreteH && !nearConcreteV) continue;

    const horizontal = nearConcreteH;
    const clearSpace = horizontal
      ? (isRoad(r, c - 1) && isRoad(r, c + 1))
      : (isRoad(r - 1, c) && isRoad(r + 1, c));
    if (!clearSpace) continue;

    const tooClose = vehicles.some((v) => !v.moving && Math.hypot(v.r - r, v.c - c) < 8);
    if (tooClose) continue;

    const types = ['compact', 'sedan', 'suv', 'bike'];
    vehicles.push({
      type: types[Math.floor(rng() * types.length)],
      moving: false,
      horizontal,
      r,
      c,
      dir: rng() > 0.5 ? 1 : -1,
    });
  }

  const count = vehicles.length;
  if (count === 0) return { count: 0, update: () => {} };

  const bodyGeo = new THREE.BoxGeometry(1, 1, 1);
  const cabinGeo = new THREE.BoxGeometry(1, 1, 1);
  const wheelGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.16, 8);
  wheelGeo.rotateZ(Math.PI / 2);
  const lightGeo = new THREE.BoxGeometry(0.18, 0.14, 0.12);

  const bodyMat = new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.45 });
  const cabinMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.2, metalness: 0.7 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.9 });
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });

  const bodyMesh = new THREE.InstancedMesh(bodyGeo, bodyMat, count);
  const cabinMesh = new THREE.InstancedMesh(cabinGeo, cabinMat, count);
  const wheelMesh = new THREE.InstancedMesh(wheelGeo, wheelMat, count * 4);
  const headMesh = new THREE.InstancedMesh(lightGeo, headMat, count * 2);
  const tailMesh = new THREE.InstancedMesh(lightGeo, tailMat, count * 2);

  const carPalette = [
    new THREE.Color('#dc2626'),
    new THREE.Color('#2563eb'),
    new THREE.Color('#e2e8f0'),
    new THREE.Color('#475569'),
    new THREE.Color('#0d9488'),
    new THREE.Color('#f59e0b'),
    new THREE.Color('#1f2937'),
  ];
  const busColor = new THREE.Color('#eab308');

  vehicles.forEach((v, i) => {
    bodyMesh.setColorAt(i, v.type === 'bus' ? busColor : carPalette[Math.floor(rng() * carPalette.length)]);
  });
  if (bodyMesh.instanceColor) bodyMesh.instanceColor.needsUpdate = true;

  [bodyMesh, cabinMesh, wheelMesh, headMesh, tailMesh].forEach((m) => parentGroup.add(m));

  const dummy = new THREE.Object3D();

  function placeVehicle(i, v, curR, curC) {
    const spec = VEHICLE_SPECS[v.type];
    const wx = curC - width * 0.5 + 0.5;
    const wz = curR - height * 0.5 + 0.5;
    const yaw = v.horizontal ? (v.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5) : (v.dir > 0 ? 0 : Math.PI);

    // Body
    dummy.position.set(wx, 0.22 + spec.h * 0.5, wz);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(spec.wid, spec.h, spec.len);
    dummy.updateMatrix();
    bodyMesh.setMatrixAt(i, dummy.matrix);

    // Cabin / Windows
    dummy.position.set(wx, 0.22 + spec.h + spec.cabH * 0.45, wz);
    dummy.scale.set(spec.wid * 0.88, spec.cabH, spec.cabLen);
    dummy.updateMatrix();
    cabinMesh.setMatrixAt(i, dummy.matrix);

    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);
    const toWorld = (lx, ly, lz) => [
      wx + lx * cosY + lz * sinY,
      ly,
      wz - lx * sinY + lz * cosY,
    ];

    // 4 wheels (centered for bike)
    const wOffX = v.type === 'bike' ? 0 : spec.wid * 0.46;
    const wOffZ = spec.len * 0.32;
    const wheelOffsets = [
      [-wOffX, 0.24, wOffZ],
      [wOffX, 0.24, wOffZ],
      [-wOffX, 0.24, -wOffZ],
      [wOffX, 0.24, -wOffZ],
    ];
    for (let w = 0; w < 4; w++) {
      const [px, py, pz] = toWorld(...wheelOffsets[w]);
      dummy.position.set(px, py, pz);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      wheelMesh.setMatrixAt(i * 4 + w, dummy.matrix);
    }

    // 2 headlights & 2 taillights
    const lOffX = spec.wid * 0.3;
    const lOffZ = spec.len * 0.5;
    for (let side = 0; side < 2; side++) {
      const sx = side === 0 ? -lOffX : lOffX;
      const [hx, hy, hz] = toWorld(sx, 0.36, lOffZ);
      dummy.position.set(hx, hy, hz);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      headMesh.setMatrixAt(i * 2 + side, dummy.matrix);

      const [tx, ty, tz] = toWorld(sx, 0.36, -lOffZ);
      dummy.position.set(tx, ty, tz);
      dummy.updateMatrix();
      tailMesh.setMatrixAt(i * 2 + side, dummy.matrix);
    }
  }

  // Place static parked vehicles once
  vehicles.forEach((v, i) => {
    if (!v.moving) placeVehicle(i, v, v.r, v.c);
  });

  function update(timeSec) {
    for (let i = 0; i < count; i++) {
      const v = vehicles[i];
      if (!v.moving) continue;
      const dist = ((v.offset + timeSec * v.speed) % v.span + v.span) % v.span;
      const posAlong = v.dir > 0 ? (v.start + dist) : (v.start + v.span - dist);
      const curR = v.horizontal ? v.fixedCoord : posAlong;
      const curC = v.horizontal ? posAlong : v.fixedCoord;
      placeVehicle(i, v, curR, curC);
    }
    bodyMesh.instanceMatrix.needsUpdate = true;
    cabinMesh.instanceMatrix.needsUpdate = true;
    wheelMesh.instanceMatrix.needsUpdate = true;
    headMesh.instanceMatrix.needsUpdate = true;
    tailMesh.instanceMatrix.needsUpdate = true;
  }

  update(0);
  return { count, update };
}
