import * as THREE from 'three';

// Builds intentionally placed urban public infrastructure:
// - 18 multi-slat benches (Park 1, Park 2, Lake promenade, wide sidewalks) + 3 bus-stop benches
// - Continuous architectural fencing with vertical picket bars, rails, support posts, and park gates
// - Continuous curved lake safety railing with access openings
// - Selective roadside pedestrian guardrails, waste bins, bollards, kiosks, and utility cabinets
export function buildStreetFurniture({ parentGroup, materials, width, height, rng }) {
  const isMat = (r, c, m) =>
    r >= 0 && r < height && c >= 0 && c < width && materials[Math.round(r) * width + Math.round(c)] === m;

  const isSidewalkEdge = (r, c) =>
    isMat(r, c, 2) && (isMat(r - 1, c, 0) || isMat(r + 1, c, 0) || isMat(r, c - 1, 0) || isMat(r, c + 1, 0));

  const toWorld = (r, c) => ({
    x: c - width * 0.5 + 0.5,
    z: r - height * 0.5 + 0.5,
  });

  // =========================================================================
  // 1. INTENTIONAL BENCH PLACEMENT (18 standalone benches, zero random scatter)
  // =========================================================================
  const benches = [];
  const bins = [];

  const tryAddBench = (r, c, rot, validMats = [2, 3], addBin = false) => {
    const rr = Math.round(r);
    const cc = Math.round(c);
    if (rr < 2 || rr >= height - 2 || cc < 2 || cc >= width - 2) return false;
    if (!validMats.includes(materials[rr * width + cc])) return false;
    benches.push({ r, c, rot });
    if (addBin) {
      const binC = cc + 2 < width - 2 && validMats.includes(materials[rr * width + cc + 2]) ? cc + 2 : cc - 2;
      if (validMats.includes(materials[rr * width + binC])) {
        bins.push({ r: rr, c: binC });
      }
    }
    return true;
  };

  // A. Park 1 seating (rows 46..82, cols 43..79) — facing inward toward park center (61, 64)
  tryAddBench(49, 55, 0, [3], true);
  tryAddBench(49, 67, 0, [3], false);
  tryAddBench(79, 55, Math.PI, [3], true);
  tryAddBench(79, 67, Math.PI, [3], false);
  tryAddBench(64, 46, Math.PI * 0.5, [3], false);

  // B. Park 2 seating (rows 168..204, cols 151..187) — facing inward toward park center (169, 186)
  tryAddBench(171, 163, 0, [3], true);
  tryAddBench(171, 175, 0, [3], false);
  tryAddBench(201, 169, Math.PI, [3], true);
  tryAddBench(186, 154, Math.PI * 0.5, [3], false);

  // C. Lake promenade seating (5 benches around Water [113..168, 56..126], facing the lake)
  const lakeCenter = toWorld(140.3, 91.1);
  const lakeBenchSpots = [
    { r: 109, c: 78, bin: true },
    { r: 109, c: 104, bin: false },
    { r: 172, c: 80, bin: true },
    { r: 172, c: 102, bin: false },
    { r: 140, c: 131, bin: true },
  ];
  for (const lb of lakeBenchSpots) {
    if (isMat(lb.r, lb.c, 3)) {
      const wp = toWorld(lb.r, lb.c);
      const rot = Math.atan2(lakeCenter.x - wp.x, lakeCenter.z - wp.z);
      tryAddBench(lb.r, lb.c, rot, [3], lb.bin);
    }
  }

  // D. Wide sidewalk seating (4 benches parallel to major avenues)
  tryAddBench(28, 42, 0, [2], true);
  tryAddBench(72, 112, Math.PI, [2], true);
  tryAddBench(178, 138, 0, [2], true);
  tryAddBench(222, 68, Math.PI, [2], true);

  // =========================================================================
  // 2. CONTINUOUS ARCHITECTURAL FENCING & PARK GATES
  // =========================================================================
  const fenceSegs = []; // { wx, wz, rot, len }
  const gates = [];     // { wx, wz, rot }

  const addLineFence = (r0, c0, r1, c1, gateCenterOffset = -1, gateHalfWidth = 3.0) => {
    const dr = r1 - r0;
    const dc = c1 - c0;
    const totalLen = Math.hypot(dr, dc);
    const segLen = 2.0;
    const steps = Math.floor(totalLen / segLen);
    const rot = Math.atan2(-dr, dc); // 0 along +col, PI/2 along +row

    for (let i = 0; i < steps; i++) {
      const dist = (i + 0.5) * segLen;
      if (gateCenterOffset >= 0 && Math.abs(dist - gateCenterOffset) < gateHalfWidth) {
        continue; // deliberate pedestrian entrance opening
      }
      const t = dist / totalLen;
      const r = r0 + dr * t;
      const c = c0 + dc * t;
      if (isMat(r, c, 4) || isMat(r, c, 1)) continue; // never in water or buildings
      const wp = toWorld(r, c);
      fenceSegs.push({ wx: wp.x, wz: wp.z, rot, len: segLen });
    }
  };

  // A. Park 1 continuous perimeter fencing (rows 46..82, cols 43..79) + North/South gates
  addLineFence(46, 43, 46, 79, 18.0, 3.0); // North edge (gate at c=61)
  addLineFence(82, 43, 82, 79, 18.0, 3.0); // South edge (gate at c=61)
  addLineFence(46, 43, 82, 43, 18.0, 3.0); // West edge (opening at r=64)
  addLineFence(46, 79, 82, 79, 18.0, 3.0); // East edge (opening at r=64)
  gates.push({ ...toWorld(46, 61), rot: 0 });
  gates.push({ ...toWorld(82, 61), rot: 0 });

  // B. Park 2 continuous perimeter fencing (rows 168..204, cols 151..187) + North/West gates
  addLineFence(168, 151, 168, 187, 18.0, 3.0); // North edge (gate at c=169)
  addLineFence(204, 151, 204, 187, 18.0, 3.0); // South edge (opening at c=169)
  addLineFence(168, 151, 204, 151, 18.0, 3.0); // West edge (gate at r=186)
  addLineFence(168, 187, 204, 187, 18.0, 3.0); // East edge (opening at r=186)
  gates.push({ ...toWorld(168, 169), rot: 0 });
  gates.push({ ...toWorld(186, 151), rot: Math.PI * 0.5 });

  // C. Lake continuous curved safety railing along shoreline (radius ~31.5 x 38.5)
  const radR = 30.5;
  const radC = 37.5;
  const lakeSegCount = 96;
  for (let i = 0; i < lakeSegCount; i++) {
    const theta = (i / lakeSegCount) * Math.PI * 2;
    // Leave 4 deliberate shoreline access openings (at 0, PI/2, PI, 3PI/2)
    const modQuarter = Math.abs(Math.sin(theta * 2));
    if (modQuarter < 0.16) continue;

    const r = 140.3 + Math.sin(theta) * radR;
    const c = 91.1 + Math.cos(theta) * radC;
    if (!isMat(r, c, 3)) continue; // stay strictly on Vegetation promenade

    const dr = Math.cos(theta) * radR;
    const dc = -Math.sin(theta) * radC;
    const rot = Math.atan2(-dr, dc);
    const wp = toWorld(r, c);
    fenceSegs.push({ wx: wp.x, wz: wp.z, rot, len: 2.15 });
  }

  // D. Selective roadside pedestrian guardrails along busy concrete avenues
  addLineFence(28, 48, 28, 62, -1, 0);
  addLineFence(172, 156, 172, 170, -1, 0);

  // =========================================================================
  // 3. BINS, BOLLARDS & UTILITY CABINETS
  // =========================================================================
  const bollards = [];
  const cabinets = [];
  for (let r = 6; r < height - 6; r += 4) {
    for (let c = 6; c < width - 6; c += 4) {
      if (!isSidewalkEdge(r, c)) continue;
      if ((c % 25 === 22 || r % 25 === 22) && bollards.length < 28 && rng() > 0.45) {
        bollards.push({ r, c });
      } else if (bins.length < 18 && rng() > 0.88) {
        bins.push({ r, c });
      } else if (cabinets.length < 6 && rng() > 0.96) {
        cabinets.push({ r, c });
      }
    }
  }

  const dummy = new THREE.Object3D();

  // =========================================================================
  // RENDER A: MULTI-SLAT ARCHITECTURAL BENCHES
  // =========================================================================
  if (benches.length > 0) {
    const slatGeo = new THREE.BoxGeometry(2.2, 0.08, 0.21);
    const backSlatGeo = new THREE.BoxGeometry(2.2, 0.17, 0.08);
    const legGeo = new THREE.BoxGeometry(0.14, 0.58, 0.72);
    const woodMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.72 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.65, roughness: 0.35 });

    const seatMesh = new THREE.InstancedMesh(slatGeo, woodMat, benches.length * 3);
    const backMesh = new THREE.InstancedMesh(backSlatGeo, woodMat, benches.length * 2);
    const legMesh = new THREE.InstancedMesh(legGeo, metalMat, benches.length * 2);

    benches.forEach((b, i) => {
      const wp = toWorld(b.r, b.c);
      const cosY = Math.cos(b.rot);
      const sinY = Math.sin(b.rot);

      // 3 wooden seat slats
      const seatOffsets = [-0.22, 0.0, 0.22];
      for (let s = 0; s < 3; s++) {
        const oz = seatOffsets[s];
        dummy.position.set(wp.x + sinY * oz, 0.48, wp.z + cosY * oz);
        dummy.rotation.set(0, b.rot, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        seatMesh.setMatrixAt(i * 3 + s, dummy.matrix);
      }

      // 2 wooden backrest slats
      const backHeights = [0.68, 0.89];
      for (let k = 0; k < 2; k++) {
        dummy.position.set(wp.x - sinY * 0.32, backHeights[k], wp.z - cosY * 0.32);
        dummy.rotation.set(-0.14, b.rot, 0);
        dummy.updateMatrix();
        backMesh.setMatrixAt(i * 2 + k, dummy.matrix);
      }

      // 2 dark metal legs
      for (let side = 0; side < 2; side++) {
        const lx = side === 0 ? -0.88 : 0.88;
        dummy.position.set(wp.x + lx * cosY, 0.29, wp.z - lx * sinY);
        dummy.rotation.set(0, b.rot, 0);
        dummy.updateMatrix();
        legMesh.setMatrixAt(i * 2 + side, dummy.matrix);
      }
    });

    seatMesh.instanceMatrix.needsUpdate = true;
    backMesh.instanceMatrix.needsUpdate = true;
    legMesh.instanceMatrix.needsUpdate = true;
    parentGroup.add(seatMesh, backMesh, legMesh);
  }

  // =========================================================================
  // RENDER B: CONTINUOUS FENCING (TOP/BOT RAILS, POSTS, 3 VERTICAL PICKET BARS)
  // =========================================================================
  if (fenceSegs.length > 0) {
    const railGeo = new THREE.BoxGeometry(1.0, 0.09, 0.09);
    const postGeo = new THREE.BoxGeometry(0.16, 1.12, 0.16);
    const picketGeo = new THREE.BoxGeometry(0.06, 0.84, 0.06);
    const fenceMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.65, roughness: 0.38 });
    const railAccentMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.6, roughness: 0.35 });

    const topRailMesh = new THREE.InstancedMesh(railGeo, railAccentMat, fenceSegs.length);
    const botRailMesh = new THREE.InstancedMesh(railGeo, fenceMat, fenceSegs.length);
    const postMesh = new THREE.InstancedMesh(postGeo, fenceMat, fenceSegs.length);
    const picketMesh = new THREE.InstancedMesh(picketGeo, fenceMat, fenceSegs.length * 3);

    fenceSegs.forEach((f, i) => {
      const cosY = Math.cos(f.rot);
      const sinY = Math.sin(f.rot);

      dummy.rotation.set(0, f.rot, 0);
      dummy.scale.set(f.len, 1, 1);
      dummy.position.set(f.wx, 1.04, f.wz);
      dummy.updateMatrix();
      topRailMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(f.wx, 0.24, f.wz);
      dummy.updateMatrix();
      botRailMesh.setMatrixAt(i, dummy.matrix);

      dummy.scale.set(1, 1, 1);
      dummy.position.set(f.wx - cosY * (f.len * 0.48), 0.56, f.wz + sinY * (f.len * 0.48));
      dummy.updateMatrix();
      postMesh.setMatrixAt(i, dummy.matrix);

      const barOffsets = [-0.55, 0.0, 0.55];
      for (let b = 0; b < 3; b++) {
        const ox = barOffsets[b];
        dummy.position.set(f.wx + cosY * ox, 0.64, f.wz - sinY * ox);
        dummy.updateMatrix();
        picketMesh.setMatrixAt(i * 3 + b, dummy.matrix);
      }
    });

    topRailMesh.instanceMatrix.needsUpdate = true;
    botRailMesh.instanceMatrix.needsUpdate = true;
    postMesh.instanceMatrix.needsUpdate = true;
    picketMesh.instanceMatrix.needsUpdate = true;
    parentGroup.add(topRailMesh, botRailMesh, postMesh, picketMesh);
  }

  // Park Entrance Gate Structures (pillars + overhead lintel arch)
  const gateStoneMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.7 });
  const gateArchMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.6, roughness: 0.35 });
  gates.forEach((g) => {
    const grp = new THREE.Group();
    const pLeft = new THREE.Mesh(new THREE.BoxGeometry(0.55, 2.3, 0.55), gateStoneMat);
    pLeft.position.set(-2.9, 1.15, 0);
    const pRight = new THREE.Mesh(new THREE.BoxGeometry(0.55, 2.3, 0.55), gateStoneMat);
    pRight.position.set(2.9, 1.15, 0);
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.32, 0.45), gateArchMat);
    lintel.position.set(0, 2.35, 0);
    grp.add(pLeft, pRight, lintel);
    grp.position.set(g.wx, 0, g.wz);
    grp.rotation.y = g.rot;
    parentGroup.add(grp);
  });

  // =========================================================================
  // RENDER C: BINS, BOLLARDS, CABINETS, BUS STOPS & KIOSKS
  // =========================================================================
  if (bins.length > 0) {
    const binMesh = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.24, 0.2, 0.78, 8),
      new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.6 }),
      bins.length
    );
    bins.forEach((b, i) => {
      const wp = toWorld(b.r, b.c);
      dummy.position.set(wp.x, 0.39, wp.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      binMesh.setMatrixAt(i, dummy.matrix);
    });
    binMesh.instanceMatrix.needsUpdate = true;
    parentGroup.add(binMesh);
  }

  if (bollards.length > 0) {
    const bolMesh = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.14, 0.16, 0.85, 6),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.4, roughness: 0.45 }),
      bollards.length
    );
    bollards.forEach((b, i) => {
      const wp = toWorld(b.r, b.c);
      dummy.position.set(wp.x, 0.42, wp.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bolMesh.setMatrixAt(i, dummy.matrix);
    });
    bolMesh.instanceMatrix.needsUpdate = true;
    parentGroup.add(bolMesh);
  }

  if (cabinets.length > 0) {
    const cabMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.95, 1.35, 0.7),
      new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.35, roughness: 0.55 }),
      cabinets.length
    );
    cabinets.forEach((c, i) => {
      const wp = toWorld(c.r, c.c);
      dummy.position.set(wp.x, 0.68, wp.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      cabMesh.setMatrixAt(i, dummy.matrix);
    });
    cabMesh.instanceMatrix.needsUpdate = true;
    parentGroup.add(cabMesh);
  }

  // C2. Fire Hydrants & Bicycle Racks along developed Concrete avenues
  const hydrants = [];
  for (let r = 22; r < height - 20; r += 50) {
    for (let c = 28; c < width - 20; c += 50) {
      if (isSidewalkEdge(r, c) && hydrants.length < 14) {
        hydrants.push({ r, c });
      }
    }
  }
  if (hydrants.length > 0) {
    const hydMesh = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.16, 0.2, 0.72, 8),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 }),
      hydrants.length
    );
    hydrants.forEach((h, i) => {
      const wp = toWorld(h.r, h.c);
      dummy.position.set(wp.x, 0.36, wp.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      hydMesh.setMatrixAt(i, dummy.matrix);
    });
    hydMesh.instanceMatrix.needsUpdate = true;
    parentGroup.add(hydMesh);
  }

  // Paired Dry (blue) + Wet (green) waste bins near parks & avenues
  const dryBins = bins.slice(0, Math.min(10, bins.length));
  if (dryBins.length > 0) {
    const dryBinMesh = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.24, 0.2, 0.78, 8),
      new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.55 }),
      dryBins.length
    );
    dryBins.forEach((b, i) => {
      const wp = toWorld(b.r, b.c);
      dummy.position.set(wp.x + 0.65, 0.39, wp.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      dryBinMesh.setMatrixAt(i, dummy.matrix);
    });
    dryBinMesh.instanceMatrix.needsUpdate = true;
    parentGroup.add(dryBinMesh);
  }

  // Bicycle parking racks near 4 complexes
  const bikeRackSpots = [
    { r: 28, c: 168 }, { r: 72, c: 184 }, { r: 78, c: 118 }, { r: 178, c: 42 },
  ].filter((br) => isMat(br.r, br.c, 2));
  if (bikeRackSpots.length > 0) {
    const rackMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.7, roughness: 0.3 });
    const rackMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1.8, 0.55, 0.5), rackMat, bikeRackSpots.length);
    bikeRackSpots.forEach((br, i) => {
      const wp = toWorld(br.r, br.c);
      dummy.position.set(wp.x, 0.28, wp.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      rackMesh.setMatrixAt(i, dummy.matrix);
    });
    rackMesh.instanceMatrix.needsUpdate = true;
    parentGroup.add(rackMesh);
  }

  // 6 Bus-Stop Shelters distributed across North, Central, South, East, West avenues
  const busCandidates = [
    { r: 28, c: 60, rot: 0, bayR: 27 },
    { r: 72, c: 160, rot: Math.PI, bayR: 73 },
    { r: 122, c: 192, rot: Math.PI, bayR: 123 },
    { r: 178, c: 90, rot: 0, bayR: 177 },
    { r: 178, c: 215, rot: 0, bayR: 177 },
    { r: 222, c: 140, rot: Math.PI, bayR: 223 },
  ];
  let busStopCount = 0;
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.35 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.2, transparent: true, opacity: 0.72 });
  const signMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.4 });
  const bayMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });

  busCandidates.forEach((bc) => {
    if (!isMat(bc.r, bc.c, 2)) return;
    busStopCount++;
    const g = new THREE.Group();
    const wp = toWorld(bc.r, bc.c);

    const canopy = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.18, 1.7), glassMat);
    canopy.position.set(0, 2.35, 0);
    const back = new THREE.Mesh(new THREE.BoxGeometry(3.6, 2.2, 0.12), glassMat);
    back.position.set(0, 1.15, -0.75);
    const bench = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.25, 0.55), new THREE.MeshStandardMaterial({ color: 0xb45309 }));
    bench.position.set(0, 0.48, -0.35);

    const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.35, 6), frameMat);
    p1.position.set(-1.7, 1.18, -0.7);
    const p2 = p1.clone();
    p2.position.set(1.7, 1.18, -0.7);

    const signPole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.9, 6), frameMat);
    signPole.position.set(2.2, 1.45, 0.3);
    const signBoard = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.7, 0.1), signMat);
    signBoard.position.set(2.2, 2.7, 0.3);

    g.add(canopy, back, bench, p1, p2, signPole, signBoard);
    g.position.set(wp.x, 0, wp.z);
    g.rotation.y = bc.rot;
    parentGroup.add(g);

    if (isMat(bc.bayR, bc.c, 0)) {
      const bay = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 0.32), bayMat);
      bay.rotation.x = -Math.PI / 2;
      bay.position.set(wp.x, 0.06, bc.bayR - height * 0.5 + 0.5);
      parentGroup.add(bay);
    }
  });

  // 2 Small Street-Side Kiosks
  const kioskCandidates = [{ r: 103, c: 140 }, { r: 147, c: 190 }];
  let kioskCount = 0;
  kioskCandidates.forEach((kc) => {
    if (!isMat(kc.r, kc.c, 2)) return;
    kioskCount++;
    const wp = toWorld(kc.r, kc.c);
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.9, 2.0), new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.6 }));
    base.position.set(wp.x, 0.95, wp.z);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.28, 2.4), frameMat);
    cap.position.set(wp.x, 2.04, wp.z);
    parentGroup.add(base, cap);
  });

  return {
    benchCount: benches.length,
    binCount: bins.length + dryBins.length,
    bollardCount: bollards.length,
    fenceCount: fenceSegs.length,
    gateCount: gates.length,
    cabinetCount: cabinets.length,
    hydrantCount: hydrants.length,
    bikeRackCount: bikeRackSpots.length,
    busStopCount,
    kioskCount,
  };
}
