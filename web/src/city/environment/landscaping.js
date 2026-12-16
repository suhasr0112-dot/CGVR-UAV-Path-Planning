import * as THREE from 'three';

// Adds distributed urban greenery throughout the built-up city:
// - Roadside boulevard trees along Concrete (2) sidewalks
// - Park & roadside shrubs/hedges
// - Rectangular flower beds & decorative planters
// - Decorative park fountain
export function buildLandscaping({ parentGroup, materials, width, height, rng }) {
  const isMat = (r, c, m) =>
    r >= 0 && r < height && c >= 0 && c < width && materials[r * width + c] === m;

  const isSidewalkEdge = (r, c) =>
    isMat(r, c, 2) && (isMat(r - 1, c, 0) || isMat(r + 1, c, 0) || isMat(r, c - 1, 0) || isMat(r, c + 1, 0));

  const roadTreeSpots = [];
  const planterSpots = [];
  const hedgeSpots = [];
  const shrubCells = [];
  const flowerCells = [];

  // 1. Distributed roadside boulevard trees along major Concrete (2) sidewalk corridors
  const sidewalkRows = [22, 28, 72, 78, 122, 128, 172, 178, 222, 228];
  const sidewalkCols = [22, 28, 122, 128, 172, 178, 222, 228];

  for (const r of sidewalkRows) {
    for (let c = 10; c < width - 10; c += 12) {
      if (isSidewalkEdge(r, c) && rng() > 0.25) {
        roadTreeSpots.push({ r, c });
      }
    }
  }
  for (const c of sidewalkCols) {
    for (let r = 10; r < height - 10; r += 14) {
      if (isSidewalkEdge(r, c) && !roadTreeSpots.some((t) => Math.hypot(t.r - r, t.c - c) < 5) && rng() > 0.35) {
        roadTreeSpots.push({ r, c });
      }
    }
  }

  // 2. Park boundary hedges & roadside planters
  for (let r = 4; r < height - 4; r += 2) {
    for (let c = 4; c < width - 4; c += 2) {
      const m = materials[r * width + c];
      if (m === 3) {
        const onParkEdge = isMat(r - 1, c, 2) || isMat(r + 1, c, 2) || isMat(r, c - 1, 2) || isMat(r, c + 1, 2);
        if (onParkEdge && rng() > 0.45 && hedgeSpots.length < 95) {
          hedgeSpots.push({ r, c });
        } else if (rng() > 0.74) {
          shrubCells.push({ r, c });
        } else if (rng() > 0.89 && flowerCells.length < 70) {
          flowerCells.push({ r, c });
        }
      } else if (isSidewalkEdge(r, c) && (r % 8 === 0 || c % 8 === 0) && planterSpots.length < 36) {
        if (!roadTreeSpots.some((t) => Math.hypot(t.r - r, t.c - c) < 3) && rng() > 0.45) {
          planterSpots.push({ r, c });
        }
      }
    }
  }

  const dummy = new THREE.Object3D();

  // A. Roadside Trees (distinct trunks + canopies)
  if (roadTreeSpots.length > 0) {
    const tGeo = new THREE.CylinderGeometry(0.16, 0.24, 1.8, 6);
    const tMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.9 });
    const cGeo = new THREE.DodecahedronGeometry(1.15, 0);
    const cMat = new THREE.MeshStandardMaterial({ roughness: 0.82 });

    const rTrunkMesh = new THREE.InstancedMesh(tGeo, tMat, roadTreeSpots.length);
    const rCrownMesh = new THREE.InstancedMesh(cGeo, cMat, roadTreeSpots.length);
    const shades = [new THREE.Color('#2f855a'), new THREE.Color('#38a169'), new THREE.Color('#48bb78')];

    roadTreeSpots.forEach((rt, i) => {
      const s = 0.85 + rng() * 0.45;
      const wx = rt.c - width * 0.5 + 0.5;
      const wz = rt.r - height * 0.5 + 0.5;
      dummy.position.set(wx, 0.9 * s, wz);
      dummy.scale.set(s, s, s);
      dummy.rotation.set(0, rng() * Math.PI, 0);
      dummy.updateMatrix();
      rTrunkMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(wx, 2.35 * s, wz);
      dummy.scale.set(s * 1.05, s * 1.1, s * 1.05);
      dummy.updateMatrix();
      rCrownMesh.setMatrixAt(i, dummy.matrix);
      rCrownMesh.setColorAt(i, shades[Math.floor(rng() * shades.length)]);
    });
    rTrunkMesh.instanceMatrix.needsUpdate = true;
    rCrownMesh.instanceMatrix.needsUpdate = true;
    if (rCrownMesh.instanceColor) rCrownMesh.instanceColor.needsUpdate = true;
    parentGroup.add(rTrunkMesh, rCrownMesh);
  }

  // B. Park Hedges
  if (hedgeSpots.length > 0) {
    const hGeo = new THREE.BoxGeometry(1.5, 0.75, 1.0);
    const hMat = new THREE.MeshStandardMaterial({ color: 0x276749, roughness: 0.9 });
    const hMesh = new THREE.InstancedMesh(hGeo, hMat, hedgeSpots.length);
    hedgeSpots.forEach((hs, i) => {
      dummy.position.set(hs.c - width * 0.5 + 0.5, 0.38, hs.r - height * 0.5 + 0.5);
      dummy.scale.set(1, 1, 1);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      hMesh.setMatrixAt(i, dummy.matrix);
    });
    hMesh.instanceMatrix.needsUpdate = true;
    parentGroup.add(hMesh);
  }

  // C. Shrubs
  if (shrubCells.length > 0) {
    const shrubGeo = new THREE.DodecahedronGeometry(0.48, 0);
    const shrubMat = new THREE.MeshStandardMaterial({ roughness: 0.9 });
    const shrubMesh = new THREE.InstancedMesh(shrubGeo, shrubMat, shrubCells.length);
    const shrubShades = [new THREE.Color('#2f855a'), new THREE.Color('#276749'), new THREE.Color('#38a169')];
    shrubCells.forEach((sc, i) => {
      const s = 0.75 + rng() * 0.65;
      dummy.position.set(sc.c - width * 0.5 + 0.5, 0.34 * s, sc.r - height * 0.5 + 0.5);
      dummy.scale.set(s * 1.2, s * 0.8, s * 1.2);
      dummy.rotation.set(0, rng() * Math.PI, 0);
      dummy.updateMatrix();
      shrubMesh.setMatrixAt(i, dummy.matrix);
      shrubMesh.setColorAt(i, shrubShades[Math.floor(rng() * shrubShades.length)]);
    });
    shrubMesh.instanceMatrix.needsUpdate = true;
    if (shrubMesh.instanceColor) shrubMesh.instanceColor.needsUpdate = true;
    parentGroup.add(shrubMesh);
  }

  // D. Rectangular Flower Beds
  if (flowerCells.length > 0) {
    const flowerGeo = new THREE.BoxGeometry(1.3, 0.28, 1.1);
    const flowerMat = new THREE.MeshStandardMaterial({ roughness: 0.75 });
    const flowerMesh = new THREE.InstancedMesh(flowerGeo, flowerMat, flowerCells.length);
    const flowerPalette = [
      new THREE.Color('#f43f5e'),
      new THREE.Color('#facc15'),
      new THREE.Color('#ec4899'),
      new THREE.Color('#a855f7'),
    ];
    flowerCells.forEach((fc, i) => {
      dummy.position.set(fc.c - width * 0.5 + 0.5, 0.14, fc.r - height * 0.5 + 0.5);
      dummy.scale.set(1, 1, 1);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      flowerMesh.setMatrixAt(i, dummy.matrix);
      flowerMesh.setColorAt(i, flowerPalette[Math.floor(rng() * flowerPalette.length)]);
    });
    flowerMesh.instanceMatrix.needsUpdate = true;
    if (flowerMesh.instanceColor) flowerMesh.instanceColor.needsUpdate = true;
    parentGroup.add(flowerMesh);
  }

  // E. Decorative Concrete Planters along sidewalks
  if (planterSpots.length > 0) {
    const boxGeo = new THREE.BoxGeometry(0.95, 0.48, 0.95);
    const boxMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.85 });
    const bushGeo = new THREE.SphereGeometry(0.45, 6, 5);
    const bushMat = new THREE.MeshStandardMaterial({ color: 0x2e8b57, roughness: 0.85 });

    const pBoxMesh = new THREE.InstancedMesh(boxGeo, boxMat, planterSpots.length);
    const pTopMesh = new THREE.InstancedMesh(bushGeo, bushMat, planterSpots.length);
    planterSpots.forEach((pc, i) => {
      const wx = pc.c - width * 0.5 + 0.5;
      const wz = pc.r - height * 0.5 + 0.5;
      dummy.position.set(wx, 0.24, wz);
      dummy.scale.set(1, 1, 1);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      pBoxMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(wx, 0.62, wz);
      dummy.updateMatrix();
      pTopMesh.setMatrixAt(i, dummy.matrix);
    });
    pBoxMesh.instanceMatrix.needsUpdate = true;
    pTopMesh.instanceMatrix.needsUpdate = true;
    parentGroup.add(pBoxMesh, pTopMesh);
  }

  // F. Decorative Park Fountain
  let fR = -1, fC = -1;
  for (let r = 40; r < 90 && fR < 0; r++) {
    for (let c = 40; c < 90; c++) {
      if (isMat(r, c, 3) && isMat(r - 2, c, 3) && isMat(r + 2, c, 3) && isMat(r, c - 2, 3) && isMat(r, c + 2, 3)) {
        fR = r; fC = c; break;
      }
    }
  }
  if (fR >= 0) {
    const wx = fC - width * 0.5 + 0.5;
    const wz = fR - height * 0.5 + 0.5;
    const basin = new THREE.Mesh(
      new THREE.CylinderGeometry(2.6, 2.8, 0.55, 16),
      new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.7 })
    );
    basin.position.set(wx, 0.28, wz);
    const pool = new THREE.Mesh(
      new THREE.CylinderGeometry(2.2, 2.2, 0.12, 16),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.15, metalness: 0.35 })
    );
    pool.position.set(wx, 0.54, wz);
    const spire = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.45, 1.5, 10),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.6 })
    );
    spire.position.set(wx, 0.9, wz);
    parentGroup.add(basin, pool, spire);
  }

  return {
    roadsideTrees: roadTreeSpots.length,
    hedges: hedgeSpots.length,
    shrubCount: shrubCells.length,
    flowerCount: flowerCells.length,
    planterCount: planterSpots.length,
  };
}
