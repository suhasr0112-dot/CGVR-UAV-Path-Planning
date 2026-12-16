import * as THREE from 'three';

// Scans all 100 city blocks for unused internal Concrete (2) courtyards, plaza aprons,
// and open concrete slabs, transforming them into landscaped courtyards, seating plazas,
// visitor parking bays, ornamental trees, flower strips, notice boards, and water stations.
export function buildUrbanPlazas({ parentGroup, materials, width, height, rng }) {
  const isPureConcreteRect = (r0, c0, r1, c1) => {
    if (r0 < 2 || r1 >= height - 2 || c0 < 2 || c1 >= width - 2) return false;
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        if (materials[r * width + c] !== 2) return false;
      }
    }
    return true;
  };

  const toWorld = (r, c) => ({
    x: c - width * 0.5 + 0.5,
    z: r - height * 0.5 + 0.5,
  });

  const courtyards = [];   // { r0, c0, r1, c1, w, h }
  const greenStrips = [];  // { r, c, w, h }
  const parkingZones = []; // { r, c, horizontal, slots }
  const infoBoards = [];   // { r, c }
  const waterStations = [];

  const centers = [0, 25, 50, 75, 100, 125, 150, 175, 200, 225];

  for (let ri = 0; ri < centers.length; ri++) {
    for (let ci = 0; ci < centers.length; ci++) {
      const br = centers[ri];
      const bc = centers[ci];
      const r0 = br + 4;
      const r1 = br + 21;
      const c0 = bc + 4;
      const c1 = bc + 21;

      // 1. Check for large open concrete plazas (>= 8x8) -> create central courtyard plaza
      if (isPureConcreteRect(br + 6, bc + 6, br + 18, bc + 18)) {
        courtyards.push({ r0: br + 8, c0: bc + 8, r1: br + 16, c1: bc + 16, w: 7, h: 7 });
        parkingZones.push({ r: br + 5, c: bc + 7, horizontal: true, slots: 4 });
        infoBoards.push({ r: br + 19, c: bc + 12 });
        continue;
      }

      // 2. Check bottom-left / bottom-right / middle open courtyard pockets inside blocks
      const candidatePockets = [
        { pr0: br + 13, pc0: bc + 5,  pr1: br + 19, pc1: bc + 11 }, // SW quadrant open
        { pr0: br + 13, pc0: bc + 13, pr1: br + 19, pc1: bc + 19 }, // SE quadrant open
        { pr0: br + 5,  pc0: bc + 13, pr1: br + 11, pc1: bc + 19 }, // NE quadrant open
        { pr0: br + 11, pc0: bc + 5,  pr1: br + 14, pc1: bc + 17 }, // Central horizontal courtyard
      ];

      let addedCourtyard = false;
      for (const pk of candidatePockets) {
        if (isPureConcreteRect(pk.pr0, pk.pc0, pk.pr1, pk.pc1)) {
          const pw = pk.pc1 - pk.pc0 - 1;
          const ph = pk.pr1 - pk.pr0 - 1;
          if (pw >= 3 && ph >= 3) {
            courtyards.push({
              r0: pk.pr0 + 1, c0: pk.pc0 + 1,
              r1: pk.pr1 - 1, c1: pk.pc1 - 1,
              w: Math.min(7, pw), h: Math.min(5, ph),
            });
            addedCourtyard = true;
            break;
          }
        }
      }

      // 3. Check the 3-cell East concrete apron inside blocks (cols bc+19..bc+21)
      if (isPureConcreteRect(br + 5, bc + 19, br + 19, bc + 21)) {
        if ((ri + ci) % 3 === 0 && parkingZones.length < 18) {
          parkingZones.push({ r: br + 8, c: bc + 20, horizontal: false, slots: 4 });
        } else {
          greenStrips.push({ r: br + 8, c: bc + 20, w: 1.4, h: 5.5 });
          greenStrips.push({ r: br + 16, c: bc + 20, w: 1.4, h: 4.5 });
        }
      }

      // 4. Add public notice board & drinking water station at select plazas
      if (addedCourtyard && (ri + ci) % 4 === 0 && infoBoards.length < 12) {
        if (isPureConcreteRect(br + 3, bc + 18, br + 4, bc + 19)) {
          infoBoards.push({ r: br + 4, c: bc + 18 });
        }
      }
      if (!addedCourtyard && (ri * 3 + ci) % 7 === 0 && waterStations.length < 8) {
        if (isPureConcreteRect(br + 19, bc + 5, br + 20, bc + 6)) {
          waterStations.push({ r: br + 19, c: bc + 6 });
        }
      }
    }
  }

  const dummy = new THREE.Object3D();

  // =========================================================================
  // RENDER A: LANDSCAPED COURTYARDS (KERB + GRASS + ORNAMENTAL TREES + FLOWERS + BENCHES)
  // =========================================================================
  const totalGreen = courtyards.length + greenStrips.length;
  if (totalGreen > 0) {
    const kerbGeo = new THREE.BoxGeometry(1, 0.16, 1);
    const grassGeo = new THREE.BoxGeometry(1, 0.2, 1);
    const kerbMat = new THREE.MeshStandardMaterial({ color: 0x9a5b3c, roughness: 0.8 });
    const grassMat = new THREE.MeshStandardMaterial({ color: 0x2e8b57, roughness: 0.9 });

    const kerbMesh = new THREE.InstancedMesh(kerbGeo, kerbMat, totalGreen);
    const grassMesh = new THREE.InstancedMesh(grassGeo, grassMat, totalGreen);

    let idx = 0;
    const courtyardCenters = [];
    courtyards.forEach((cy) => {
      const midR = (cy.r0 + cy.r1) * 0.5;
      const midC = (cy.c0 + cy.c1) * 0.5;
      const wp = toWorld(midR, midC);
      courtyardCenters.push({ wp, w: cy.w, h: cy.h });

      dummy.position.set(wp.x, 0.08, wp.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(cy.w + 0.5, 1, cy.h + 0.5);
      dummy.updateMatrix();
      kerbMesh.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(wp.x, 0.11, wp.z);
      dummy.scale.set(cy.w, 1, cy.h);
      dummy.updateMatrix();
      grassMesh.setMatrixAt(idx, dummy.matrix);
      idx++;
    });

    greenStrips.forEach((gs) => {
      const wp = toWorld(gs.r, gs.c);
      dummy.position.set(wp.x, 0.08, wp.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(gs.w + 0.35, 1, gs.h + 0.35);
      dummy.updateMatrix();
      kerbMesh.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(wp.x, 0.11, wp.z);
      dummy.scale.set(gs.w, 1, gs.h);
      dummy.updateMatrix();
      grassMesh.setMatrixAt(idx, dummy.matrix);
      idx++;
    });

    kerbMesh.instanceMatrix.needsUpdate = true;
    grassMesh.instanceMatrix.needsUpdate = true;
    parentGroup.add(kerbMesh, grassMesh);

    // Ornamental courtyard trees + colorful flower strips + courtyard benches
    if (courtyardCenters.length > 0) {
      const tMesh = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(0.14, 0.2, 1.5, 6),
        new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.9 }),
        courtyardCenters.length
      );
      const cMesh = new THREE.InstancedMesh(
        new THREE.DodecahedronGeometry(1.05, 0),
        new THREE.MeshStandardMaterial({ color: 0x38a169, roughness: 0.82 }),
        courtyardCenters.length
      );
      const flMesh = new THREE.InstancedMesh(
        new THREE.BoxGeometry(1.4, 0.28, 0.8),
        new THREE.MeshStandardMaterial({ roughness: 0.75 }),
        courtyardCenters.length * 2
      );
      const bMesh = new THREE.InstancedMesh(
        new THREE.BoxGeometry(1.7, 0.32, 0.55),
        new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.75 }),
        courtyardCenters.length * 2
      );

      const flColors = [new THREE.Color('#f43f5e'), new THREE.Color('#facc15'), new THREE.Color('#a855f7')];

      courtyardCenters.forEach((cc, i) => {
        const s = 0.85 + rng() * 0.35;
        dummy.rotation.set(0, rng() * Math.PI, 0);
        dummy.scale.set(s, s, s);
        dummy.position.set(cc.wp.x, 0.75 * s, cc.wp.z);
        dummy.updateMatrix();
        tMesh.setMatrixAt(i, dummy.matrix);

        dummy.position.set(cc.wp.x, 2.0 * s, cc.wp.z);
        dummy.updateMatrix();
        cMesh.setMatrixAt(i, dummy.matrix);

        // 2 flower beds flanking tree
        for (let k = 0; k < 2; k++) {
          const ox = k === 0 ? -1.3 : 1.3;
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.position.set(cc.wp.x + ox, 0.24, cc.wp.z);
          dummy.updateMatrix();
          flMesh.setMatrixAt(i * 2 + k, dummy.matrix);
          flMesh.setColorAt(i * 2 + k, flColors[(i + k) % flColors.length]);

          // 2 courtyard benches facing inward
          const oz = k === 0 ? -1.45 : 1.45;
          dummy.position.set(cc.wp.x, 0.32, cc.wp.z + oz);
          dummy.updateMatrix();
          bMesh.setMatrixAt(i * 2 + k, dummy.matrix);
        }
      });

      tMesh.instanceMatrix.needsUpdate = true;
      cMesh.instanceMatrix.needsUpdate = true;
      flMesh.instanceMatrix.needsUpdate = true;
      if (flMesh.instanceColor) flMesh.instanceColor.needsUpdate = true;
      bMesh.instanceMatrix.needsUpdate = true;
      parentGroup.add(tMesh, cMesh, flMesh, bMesh);
    }
  }

  // =========================================================================
  // RENDER B: VISITOR PARKING BAYS (PAINTED STALL LINES + VISITOR CARS)
  // =========================================================================
  if (parkingZones.length > 0) {
    const lineCount = parkingZones.reduce((acc, pz) => acc + pz.slots + 1, 0);
    const lineGeo = new THREE.PlaneGeometry(2.2, 0.18);
    lineGeo.rotateX(-Math.PI / 2);
    const lineMesh = new THREE.InstancedMesh(lineGeo, new THREE.MeshBasicMaterial({ color: 0xf1f5f9 }), lineCount);

    const carGeo = new THREE.BoxGeometry(1.05, 0.65, 1.9);
    const carMat = new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.45 });
    const carMesh = new THREE.InstancedMesh(carGeo, carMat, parkingZones.length * 2);
    const carCols = [new THREE.Color('#2563eb'), new THREE.Color('#dc2626'), new THREE.Color('#e2e8f0'), new THREE.Color('#0d9488')];

    let lIdx = 0;
    let cIdx = 0;
    parkingZones.forEach((pz, pIdx) => {
      for (let s = 0; s <= pz.slots; s++) {
        const rr = pz.horizontal ? pz.r : pz.r + s * 2.2;
        const cc = pz.horizontal ? pz.c + s * 2.2 : pz.c;
        const wp = toWorld(rr, cc);
        dummy.position.set(wp.x, 0.06, wp.z);
        dummy.rotation.set(0, pz.horizontal ? Math.PI * 0.5 : 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        lineMesh.setMatrixAt(lIdx++, dummy.matrix);
      }
      // Place 2 parked visitor cars inside bays
      for (let v = 0; v < 2; v++) {
        const slot = v * 2 + 0.5;
        const rr = pz.horizontal ? pz.r : pz.r + slot * 2.2;
        const cc = pz.horizontal ? pz.c + slot * 2.2 : pz.c;
        const wp = toWorld(rr, cc);
        dummy.position.set(wp.x, 0.42, wp.z);
        dummy.rotation.set(0, pz.horizontal ? 0 : Math.PI * 0.5, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        carMesh.setMatrixAt(cIdx, dummy.matrix);
        carMesh.setColorAt(cIdx, carCols[(pIdx + v) % carCols.length]);
        cIdx++;
      }
    });

    lineMesh.instanceMatrix.needsUpdate = true;
    carMesh.instanceMatrix.needsUpdate = true;
    if (carMesh.instanceColor) carMesh.instanceColor.needsUpdate = true;
    parentGroup.add(lineMesh, carMesh);
  }

  // =========================================================================
  // RENDER C: PUBLIC NOTICE BOARDS & DRINKING WATER STATIONS
  // =========================================================================
  if (infoBoards.length > 0) {
    const bPole = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.07, 0.07, 2.0, 6),
      new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6 }),
      infoBoards.length
    );
    const bPanel = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1.7, 1.0, 0.14),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.45 }),
      infoBoards.length
    );
    infoBoards.forEach((ib, i) => {
      const wp = toWorld(ib.r, ib.c);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.position.set(wp.x, 1.0, wp.z);
      dummy.updateMatrix();
      bPole.setMatrixAt(i, dummy.matrix);

      dummy.position.set(wp.x, 1.85, wp.z);
      dummy.updateMatrix();
      bPanel.setMatrixAt(i, dummy.matrix);
    });
    bPole.instanceMatrix.needsUpdate = true;
    bPanel.instanceMatrix.needsUpdate = true;
    parentGroup.add(bPole, bPanel);
  }

  if (waterStations.length > 0) {
    const wMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.9, 1.35, 0.9),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.35, metalness: 0.3 }),
      waterStations.length
    );
    waterStations.forEach((ws, i) => {
      const wp = toWorld(ws.r, ws.c);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.position.set(wp.x, 0.68, wp.z);
      dummy.updateMatrix();
      wMesh.setMatrixAt(i, dummy.matrix);
    });
    wMesh.instanceMatrix.needsUpdate = true;
    parentGroup.add(wMesh);
  }

  return {
    courtyardCount: courtyards.length,
    greenStripCount: greenStrips.length,
    parkingZoneCount: parkingZones.length,
    infoBoardCount: infoBoards.length,
    waterStationCount: waterStations.length,
  };
}
