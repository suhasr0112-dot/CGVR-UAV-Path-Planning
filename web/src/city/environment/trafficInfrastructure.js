import * as THREE from 'three';

// Builds recognizable 3-light traffic signals with overhead mast arms at major intersections,
// plus stop lines, lane arrows, manhole covers, and roadside signs.
export function buildTrafficInfrastructure({ parentGroup, materials, width, height }) {
  const isMat = (r, c, m) =>
    r >= 0 && r < height && c >= 0 && c < width && materials[r * width + c] === m;

  // 10 major verified 4-way Asphalt (0) intersections across the whole city
  const intersectionCenters = [
    { r: 25, c: 25 },
    { r: 25, c: 125 },
    { r: 25, c: 200 },
    { r: 50, c: 150 },
    { r: 75, c: 200 },
    { r: 125, c: 200 },
    { r: 175, c: 50 },
    { r: 175, c: 150 },
    { r: 200, c: 200 },
    { r: 225, c: 125 },
  ].filter((pt) => isMat(pt.r, pt.c, 0) && isMat(pt.r + 3, pt.c + 3, 2));

  const count = intersectionCenters.length;
  const dummy = new THREE.Object3D();

  let redMesh = null, amberMesh = null, greenMesh = null;

  if (count > 0) {
    const poleGeo = new THREE.CylinderGeometry(0.16, 0.2, 5.2, 6);
    const armGeo = new THREE.BoxGeometry(3.2, 0.18, 0.18);
    const headGeo = new THREE.BoxGeometry(0.65, 1.75, 0.55);
    const lensGeo = new THREE.SphereGeometry(0.22, 8, 8);

    const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.65, roughness: 0.35 });
    const headMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5 });

    const poleMesh = new THREE.InstancedMesh(poleGeo, poleMat, count);
    const armMesh = new THREE.InstancedMesh(armGeo, poleMat, count);
    const headMesh = new THREE.InstancedMesh(headGeo, headMat, count);

    redMesh = new THREE.InstancedMesh(lensGeo, new THREE.MeshBasicMaterial(), count);
    amberMesh = new THREE.InstancedMesh(lensGeo, new THREE.MeshBasicMaterial(), count);
    greenMesh = new THREE.InstancedMesh(lensGeo, new THREE.MeshBasicMaterial(), count);

    intersectionCenters.forEach((pt, i) => {
      const wx = (pt.c + 3) - width * 0.5 + 0.5;
      const wz = (pt.r + 3) - height * 0.5 + 0.5;

      dummy.position.set(wx, 2.6, wz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poleMesh.setMatrixAt(i, dummy.matrix);

      // Overhead arm extending into intersection
      dummy.position.set(wx - 1.5, 4.95, wz);
      dummy.updateMatrix();
      armMesh.setMatrixAt(i, dummy.matrix);

      // Signal housing on arm
      const hx = wx - 2.6;
      dummy.position.set(hx, 4.4, wz);
      dummy.updateMatrix();
      headMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(hx, 4.95, wz + 0.22);
      dummy.updateMatrix();
      redMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(hx, 4.4, wz + 0.22);
      dummy.updateMatrix();
      amberMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(hx, 3.85, wz + 0.22);
      dummy.updateMatrix();
      greenMesh.setMatrixAt(i, dummy.matrix);
    });

    [poleMesh, armMesh, headMesh, redMesh, amberMesh, greenMesh].forEach((m) => {
      m.instanceMatrix.needsUpdate = true;
      parentGroup.add(m);
    });
  }

  // Stop lines at signalized intersections + lane arrows along avenues
  const stopLines = [];
  const laneArrows = [];
  intersectionCenters.forEach((pt) => {
    stopLines.push({ r: pt.r + 4, c: pt.c + 1, rot: 0 });
    stopLines.push({ r: pt.r - 4, c: pt.c - 1, rot: 0 });
    stopLines.push({ r: pt.r + 1, c: pt.c - 4, rot: Math.PI * 0.5 });
    stopLines.push({ r: pt.r - 1, c: pt.c + 4, rot: Math.PI * 0.5 });
  });

  for (let c = 15; c < width - 15; c += 25) {
    if (isMat(26, c, 0)) laneArrows.push({ r: 26, c, rot: 0 });
    if (isMat(176, c, 0)) laneArrows.push({ r: 176, c, rot: 0 });
  }

  const lineMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0 });
  if (stopLines.length > 0) {
    const slGeo = new THREE.PlaneGeometry(2.2, 0.32);
    slGeo.rotateX(-Math.PI / 2);
    const slMesh = new THREE.InstancedMesh(slGeo, lineMat, stopLines.length);
    stopLines.forEach((sl, i) => {
      dummy.position.set(sl.c - width * 0.5 + 0.5, 0.06, sl.r - height * 0.5 + 0.5);
      dummy.rotation.set(0, sl.rot, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      slMesh.setMatrixAt(i, dummy.matrix);
    });
    slMesh.instanceMatrix.needsUpdate = true;
    parentGroup.add(slMesh);
  }

  if (laneArrows.length > 0) {
    const arrGeo = new THREE.PlaneGeometry(1.4, 0.42);
    arrGeo.rotateX(-Math.PI / 2);
    const arrMesh = new THREE.InstancedMesh(arrGeo, lineMat, laneArrows.length);
    laneArrows.forEach((la, i) => {
      dummy.position.set(la.c - width * 0.5 + 0.5, 0.06, la.r - height * 0.5 + 0.5);
      dummy.rotation.set(0, la.rot, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      arrMesh.setMatrixAt(i, dummy.matrix);
    });
    arrMesh.instanceMatrix.needsUpdate = true;
    parentGroup.add(arrMesh);
  }

  // Manhole covers & drain grates along major avenues
  const manholes = [];
  const drains = [];
  for (let c = 18; c < width - 18; c += 20) {
    if (isMat(25, c, 0)) manholes.push({ r: 25, c });
    if (isMat(75, c, 0)) manholes.push({ r: 75, c });
    if (isMat(175, c, 0)) manholes.push({ r: 175, c });
    if (isMat(225, c, 0)) manholes.push({ r: 225, c });
    if (isMat(27, c, 0)) drains.push({ r: 27, c });
    if (isMat(177, c, 0)) drains.push({ r: 177, c });
  }
  if (manholes.length > 0) {
    const mhGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.05, 10);
    const mhMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, metalness: 0.7, roughness: 0.4 });
    const mhMesh = new THREE.InstancedMesh(mhGeo, mhMat, manholes.length);
    manholes.forEach((mh, i) => {
      dummy.position.set(mh.c - width * 0.5 + 0.5, 0.04, mh.r - height * 0.5 + 0.5);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      mhMesh.setMatrixAt(i, dummy.matrix);
    });
    mhMesh.instanceMatrix.needsUpdate = true;
    parentGroup.add(mhMesh);
  }
  if (drains.length > 0) {
    const drGeo = new THREE.BoxGeometry(0.75, 0.05, 0.45);
    const drMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.5 });
    const drMesh = new THREE.InstancedMesh(drGeo, drMat, drains.length);
    drains.forEach((dr, i) => {
      dummy.position.set(dr.c - width * 0.5 + 0.5, 0.04, dr.r - height * 0.5 + 0.5);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      drMesh.setMatrixAt(i, dummy.matrix);
    });
    drMesh.instanceMatrix.needsUpdate = true;
    parentGroup.add(drMesh);
  }

  // City-wide labeled road signs (Speed Limit 40, No-Parking, Crossing, Parking P, Avenue names)
  const signDefs = [
    { r: 22, c: 40, label: '40', bg: '#f8fafc', fg: '#dc2626' },
    { r: 28, c: 140, label: 'NO P', bg: '#dc2626', fg: '#ffffff' },
    { r: 47, c: 140, label: 'XING', bg: '#facc15', fg: '#111827' },
    { r: 72, c: 88, label: '40', bg: '#f8fafc', fg: '#dc2626' },
    { r: 78, c: 182, label: 'P', bg: '#2563eb', fg: '#ffffff' },
    { r: 122, c: 170, label: 'NO P', bg: '#dc2626', fg: '#ffffff' },
    { r: 172, c: 80, label: '40', bg: '#f8fafc', fg: '#dc2626' },
    { r: 178, c: 162, label: 'XING', bg: '#facc15', fg: '#111827' },
    { r: 197, c: 210, label: 'P', bg: '#2563eb', fg: '#ffffff' },
    { r: 222, c: 112, label: 'AVE 9', bg: '#15803d', fg: '#ffffff' },
    { r: 110, c: 22, label: 'AVE 2', bg: '#15803d', fg: '#ffffff' },
    { r: 160, c: 172, label: 'XING', bg: '#facc15', fg: '#111827' },
  ].filter((sp) => isMat(sp.r, sp.c, 2));

  if (signDefs.length > 0) {
    const sPoleMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.5 });
    const sPoleMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.08, 0.09, 2.5, 5), sPoleMat, signDefs.length);
    const sBoardGeo = new THREE.BoxGeometry(0.95, 0.72, 0.12);

    signDefs.forEach((sp, i) => {
      const wx = sp.c - width * 0.5 + 0.5;
      const wz = sp.r - height * 0.5 + 0.5;
      dummy.position.set(wx, 1.25, wz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      sPoleMesh.setMatrixAt(i, dummy.matrix);

      const cv = document.createElement('canvas');
      cv.width = 64; cv.height = 48;
      const ctx = cv.getContext('2d');
      ctx.fillStyle = sp.bg; ctx.fillRect(0, 0, 64, 48);
      ctx.strokeStyle = '#111827'; ctx.lineWidth = 3; ctx.strokeRect(2, 2, 60, 44);
      ctx.fillStyle = sp.fg; ctx.font = 'bold 20px Arial';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(sp.label, 32, 24);
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      const board = new THREE.Mesh(sBoardGeo, new THREE.MeshBasicMaterial({ map: tex }));
      board.position.set(wx, 2.5, wz);
      parentGroup.add(board);
    });
    sPoleMesh.instanceMatrix.needsUpdate = true;
    parentGroup.add(sPoleMesh);
  }

  const ON_RED = new THREE.Color(0xff2e2e);
  const ON_AMBER = new THREE.Color(0xfbbf24);
  const ON_GREEN = new THREE.Color(0x22c55e);
  const OFF = new THREE.Color(0x1f2937);

  let lastBucket = -1;
  function update(timeSec) {
    if (count === 0) return;
    const bucket = Math.floor(timeSec * 2) % 16;
    if (bucket === lastBucket) return;
    lastBucket = bucket;

    for (let i = 0; i < count; i++) {
      const phase = (bucket + (i % 2) * 8) % 16;
      const isGreen = phase < 7;
      const isAmber = phase === 7;
      const isRed = phase >= 8;

      redMesh.setColorAt(i, isRed ? ON_RED : OFF);
      amberMesh.setColorAt(i, isAmber ? ON_AMBER : OFF);
      greenMesh.setColorAt(i, isGreen ? ON_GREEN : OFF);
    }
    if (redMesh.instanceColor) redMesh.instanceColor.needsUpdate = true;
    if (amberMesh.instanceColor) amberMesh.instanceColor.needsUpdate = true;
    if (greenMesh.instanceColor) greenMesh.instanceColor.needsUpdate = true;
  }

  update(0);
  return {
    signalCount: count,
    stopLineCount: stopLines.length,
    laneArrowCount: laneArrows.length,
    manholeCount: manholes.length,
    drainCount: drains.length,
    signCount: signDefs.length,
    update,
  };
}
