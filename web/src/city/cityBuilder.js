import * as THREE from 'three';

// Deterministic PRNG (Mulberry32) so visual details are 100% reproducible
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Extract 4-neighbor connected components of MaterialType::Rooftops (1)
export function extractBuildingFootprints(materials, width, height) {
  const visited = new Uint8Array(width * height);
  const buildings = [];
  const queue = new Int32Array(width * height);

  for (let r = 0; r < height; r++) {
    for (let c = 0; c < width; c++) {
      const startIdx = r * width + c;
      if (materials[startIdx] !== 1 || visited[startIdx]) continue;

      let head = 0;
      let tail = 0;
      queue[tail++] = startIdx;
      visited[startIdx] = 1;

      const cells = [];
      let minR = r, maxR = r, minC = c, maxC = c;

      while (head < tail) {
        const idx = queue[head++];
        const cr = Math.floor(idx / width);
        const cc = idx % width;
        cells.push(idx);
        if (cr < minR) minR = cr;
        if (cr > maxR) maxR = cr;
        if (cc < minC) minC = cc;
        if (cc > maxC) maxC = cc;

        if (cr > 0) {
          const n = idx - width;
          if (materials[n] === 1 && !visited[n]) { visited[n] = 1; queue[tail++] = n; }
        }
        if (cr < height - 1) {
          const n = idx + width;
          if (materials[n] === 1 && !visited[n]) { visited[n] = 1; queue[tail++] = n; }
        }
        if (cc > 0) {
          const n = idx - 1;
          if (materials[n] === 1 && !visited[n]) { visited[n] = 1; queue[tail++] = n; }
        }
        if (cc < width - 1) {
          const n = idx + 1;
          if (materials[n] === 1 && !visited[n]) { visited[n] = 1; queue[tail++] = n; }
        }
      }

      const spanW = maxC - minC + 1;
      const spanD = maxR - minR + 1;
      const centerX = (minC + maxC + 1) * 0.5 - width * 0.5;
      const centerZ = (minR + maxR + 1) * 0.5 - height * 0.5;

      buildings.push({
        id: buildings.length + 1,
        cells,
        minR, maxR, minC, maxC,
        spanW,
        spanD,
        centerX,
        centerZ,
        area: cells.length,
        height: 4, // populated deterministically below
      });
    }
  }
  return buildings;
}

// Create a crisp procedural architectural window-grid facade texture (256x512)
function createFacadeTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  // Base masonry/cladding
  ctx.fillStyle = '#dde3ec';
  ctx.fillRect(0, 0, 256, 512);

  // Subtle vertical pilaster columns
  ctx.fillStyle = '#cfd7e3';
  for (let x = 0; x < 256; x += 64) {
    ctx.fillRect(x, 0, 8, 512);
  }

  // Floor bands, recessed spandrels, and reflective window panes
  for (let y = 12; y < 480; y += 24) {
    ctx.fillStyle = '#b4c0d0';
    ctx.fillRect(0, y + 17, 256, 4);

    for (let x = 14; x < 246; x += 24) {
      // Window frame
      ctx.fillStyle = '#64748b';
      ctx.fillRect(x - 1, y - 1, 16, 15);
      // Glass pane with subtle sky reflection variation
      ctx.fillStyle = ((x + y) % 48 === 0) ? '#263b59' : '#38547a';
      ctx.fillRect(x, y, 14, 13);
      // Upper sky glint
      ctx.fillStyle = 'rgba(186, 230, 253, 0.22)';
      ctx.fillRect(x + 1, y + 1, 12, 4);
    }
  }

  // Ground-floor lobby / podium band
  ctx.fillStyle = '#475569';
  ctx.fillRect(0, 484, 256, 28);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Build a 4x-resolution (1024x1024) realistic city ground texture from materials.csv
// Includes asphalt roads, dashed centerlines, crosswalks, curbs, park paths, and shoreline.
function createRealisticGroundTexture(materials, width, height, rng) {
  const scale = 4;
  const tw = width * scale;
  const th = height * scale;
  const data = new Uint8Array(tw * th * 4);

  const isMat = (r, c, m) =>
    r >= 0 && r < height && c >= 0 && c < width && materials[r * width + c] === m;

  for (let r = 0; r < height; r++) {
    for (let c = 0; c < width; c++) {
      const m = materials[r * width + c];
      const noise = Math.round((rng() - 0.5) * 9);

      const nearRoad = isMat(r - 1, c, 0) || isMat(r + 1, c, 0) || isMat(r, c - 1, 0) || isMat(r, c + 1, 0);
      const nearWater = isMat(r - 1, c, 4) || isMat(r + 1, c, 4) || isMat(r, c - 1, 4) || isMat(r, c + 1, 4);

      let baseRgb;
      if (m === 0) {
        baseRgb = [38 + noise, 41 + noise, 48 + noise];
      } else if (m === 1) {
        baseRgb = [52, 56, 65];
      } else if (m === 2) {
        // Differentiate outer sidewalks vs interior courtyards/plazas with subtle paving variation
        const isPlazaTile = ((Math.floor(r / 2) + Math.floor(c / 2)) % 2 === 0);
        if (nearRoad) {
          baseRgb = [174 + noise, 178 + noise, 184 + noise];
        } else {
          const tint = isPlazaTile ? 6 : -4;
          baseRgb = [148 + noise + tint, 144 + noise + tint, 138 + noise + tint];
        }
      } else if (m === 3) {
        if (nearWater) {
          baseRgb = [122 + noise, 118 + noise, 94 + noise]; // subtle shoreline rim
        } else {
          // Subtle walking path cross inside large parks
          const isParkPath = ((r % 32 === 16) || (c % 32 === 16)) && isMat(r - 2, c, 3) && isMat(r + 2, c, 3);
          baseRgb = isParkPath
            ? [148 + noise, 144 + noise, 132 + noise]
            : [44 + noise, 114 + noise, 64 + noise];
        }
      } else {
        baseRgb = [20, 84, 152];
      }

      const roadH = m === 0 && isMat(r - 1, c, 0) && isMat(r + 1, c, 0);
      const roadV = m === 0 && isMat(r, c - 1, 0) && isMat(r, c + 1, 0);
      const isCenterRow = m === 0 && isMat(r - 2, c, 0) && isMat(r + 2, c, 0) && !isMat(r - 3, c, 0);
      const isCenterCol = m === 0 && isMat(r, c - 2, 0) && isMat(r, c + 2, 0) && !isMat(r, c - 3, 0);
      const isCrosswalk = m === 0 && ((roadH && !roadV && (isMat(r, c - 4, 0) !== isMat(r, c + 4, 0))) ||
                                      (roadV && !roadH && (isMat(r - 4, c, 0) !== isMat(r + 4, c, 0))));

      for (let sr = 0; sr < scale; sr++) {
        for (let sc = 0; sc < scale; sc++) {
          let rgb = [...baseRgb];

          if (m === 0) {
            if (isCenterRow && !roadV && sr === 1 && (c % 5 < 3)) {
              rgb = [220, 188, 84]; // dashed road centerline
            } else if (isCenterCol && !roadH && sc === 1 && (r % 5 < 3)) {
              rgb = [220, 188, 84];
            } else if (isCrosswalk && ((roadH && sr % 2 === 0) || (roadV && sc % 2 === 0))) {
              rgb = [226, 232, 240]; // pedestrian zebra crossing
            }
          } else if (m === 2 && nearRoad) {
            // Crisp curb edge where sidewalk meets asphalt
            if ((isMat(r - 1, c, 0) && sr === 0) || (isMat(r + 1, c, 0) && sr === scale - 1) ||
                (isMat(r, c - 1, 0) && sc === 0) || (isMat(r, c + 1, 0) && sc === scale - 1)) {
              rgb = [206, 214, 224];
            }
          } else if (m === 2 && !nearRoad) {
            // Subtle architectural paving expansion joints every 2 cells in concrete compounds
            if ((r % 2 === 0 && sr === 0) || (c % 2 === 0 && sc === 0)) {
              rgb = [rgb[0] - 14, rgb[1] - 14, rgb[2] - 12];
            }
          }

          const py = r * scale + sr;
          const px = c * scale + sc;
          const p = (py * tw + px) * 4;
          data[p] = Math.min(255, Math.max(0, rgb[0]));
          data[p + 1] = Math.min(255, Math.max(0, rgb[1]));
          data[p + 2] = Math.min(255, Math.max(0, rgb[2]));
          data[p + 3] = 255;
        }
      }
    }
  }

  const tex = new THREE.DataTexture(data, tw, th, THREE.RGBAFormat);
  tex.flipY = true;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function buildUrbanCity({ scene, materials, width, height, seed = 42 }) {
  const rng = mulberry32(seed + 101);
  const cityGroup = new THREE.Group();
  cityGroup.name = 'UrbanCityGroup';

  // 1. Realistic ground texture
  const realisticGroundTexture = createRealisticGroundTexture(materials, width, height, rng);

  // 2. Extract 139 connected rooftop footprints into distinct buildings
  const buildings = extractBuildingFootprints(materials, width, height);

  const facadePalette = [
    new THREE.Color('#c7ced8'),
    new THREE.Color('#9aa6b8'),
    new THREE.Color('#b89f8d'),
    new THREE.Color('#7f94ad'),
    new THREE.Color('#d2c7b8'),
  ];
  const roofPalette = [
    new THREE.Color('#9c4a42'),
    new THREE.Color('#7a4b47'),
    new THREE.Color('#5a6270'),
    new THREE.Color('#8c5a3c'),
  ];

  const facadeTex = createFacadeTexture();
  const bodyGeo = new THREE.BoxGeometry(1, 1, 1);
  const bodyMat = new THREE.MeshStandardMaterial({
    map: facadeTex,
    roughness: 0.72,
    metalness: 0.15,
  });

  const roofGeo = new THREE.BoxGeometry(1, 1, 1);
  const roofMat = new THREE.MeshStandardMaterial({
    roughness: 0.65,
    metalness: 0.1,
  });

  const detailGeo = new THREE.BoxGeometry(1, 1, 1);
  const detailMat = new THREE.MeshStandardMaterial({
    color: 0x4b5563,
    roughness: 0.8,
    metalness: 0.2,
  });

  const podiumGeo = new THREE.BoxGeometry(1, 1, 1);
  const podiumMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.85,
    metalness: 0.1,
  });

  const solarGeo = new THREE.BoxGeometry(1, 0.14, 1);
  const solarMat = new THREE.MeshStandardMaterial({
    color: 0x1e3a8a,
    roughness: 0.25,
    metalness: 0.65,
  });

  const count = buildings.length;
  const bodyMesh = new THREE.InstancedMesh(bodyGeo, bodyMat, count);
  const roofMesh = new THREE.InstancedMesh(roofGeo, roofMat, count);
  const detailMesh = new THREE.InstancedMesh(detailGeo, detailMat, count);
  const podiumMesh = new THREE.InstancedMesh(podiumGeo, podiumMat, count);
  const solarMesh = new THREE.InstancedMesh(solarGeo, solarMat, count);

  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  roofMesh.castShadow = true;
  roofMesh.receiveShadow = true;
  detailMesh.castShadow = false;
  detailMesh.receiveShadow = true;
  podiumMesh.castShadow = false;
  podiumMesh.receiveShadow = true;
  solarMesh.castShadow = false;
  solarMesh.receiveShadow = true;

  const dummy = new THREE.Object3D();

  buildings.forEach((b, i) => {
    // Height scales with footprint area + city-core proximity + deterministic variation
    const distFromCenter = Math.hypot(b.centerX, b.centerZ) / (width * 0.5);
    const coreBoost = Math.max(0, 1.0 - distFromCenter) * 10.0;
    const sizeFactor = Math.min(1.0, b.area / 220.0);
    const h = 4.0 + sizeFactor * 11.0 + coreBoost * (0.4 + rng() * 0.6) + rng() * 4.5;
    b.height = h;

    const bw = Math.max(1.0, b.spanW * 0.92);
    const bd = Math.max(1.0, b.spanD * 0.92);

    // Ground-floor architectural podium
    const podH = Math.min(1.1, h * 0.18);
    dummy.position.set(b.centerX, podH * 0.5, b.centerZ);
    dummy.scale.set(bw * 1.04, podH, bd * 1.04);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    podiumMesh.setMatrixAt(i, dummy.matrix);

    // Building body
    dummy.position.set(b.centerX, h * 0.5, b.centerZ);
    dummy.scale.set(bw, h, bd);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    bodyMesh.setMatrixAt(i, dummy.matrix);
    bodyMesh.setColorAt(i, facadePalette[Math.floor(rng() * facadePalette.length)]);

    // Roof cap (slightly wider parapet / slab, ready for Milestone 3 thermal coloring)
    const roofH = 0.55;
    let maxStructureY = h + roofH;
    let hasPenthouse = false;
    let hasSolar = false;
    dummy.position.set(b.centerX, h + roofH * 0.5, b.centerZ);
    dummy.scale.set(bw * 1.02, roofH, bd * 1.02);
    dummy.updateMatrix();
    roofMesh.setMatrixAt(i, dummy.matrix);
    roofMesh.setColorAt(i, roofPalette[Math.floor(rng() * roofPalette.length)]);

    // Rooftop mechanical penthouse / detail on medium & tall buildings
    if (b.area >= 40 && rng() > 0.35) {
      const dh = 1.0 + rng() * 1.6;
      hasPenthouse = true;
      maxStructureY = Math.max(maxStructureY, h + roofH + dh);
      dummy.position.set(
        b.centerX + (rng() - 0.5) * bw * 0.25,
        h + roofH + dh * 0.5,
        b.centerZ + (rng() - 0.5) * bd * 0.25
      );
      dummy.scale.set(bw * 0.32, dh, bd * 0.32);
    } else {
      dummy.position.set(0, -50, 0);
      dummy.scale.set(0.001, 0.001, 0.001);
    }
    dummy.updateMatrix();
    detailMesh.setMatrixAt(i, dummy.matrix);

    // Tilted rooftop solar panel array on ~40% of medium/large buildings
    if (b.area >= 60 && rng() > 0.55) {
      hasSolar = true;
      maxStructureY = Math.max(maxStructureY, h + roofH + 0.55);
      dummy.position.set(
        b.centerX - bw * 0.16,
        h + roofH + 0.32,
        b.centerZ + bd * 0.16
      );
      dummy.scale.set(bw * 0.36, 1.0, bd * 0.28);
      dummy.rotation.set(0.28, 0, 0);
    } else {
      dummy.position.set(0, -50, 0);
      dummy.scale.set(0.001, 0.001, 0.001);
      dummy.rotation.set(0, 0, 0);
    }
    dummy.updateMatrix();
    solarMesh.setMatrixAt(i, dummy.matrix);

    // Record exact structural bounds for downstream navigation/collision modules
    b.bw = bw;
    b.bd = bd;
    b.roofTopY = h + roofH;
    b.maxStructureY = maxStructureY;
    b.hasPenthouse = hasPenthouse;
    b.hasSolar = hasSolar;
  });

  bodyMesh.instanceMatrix.needsUpdate = true;
  if (bodyMesh.instanceColor) bodyMesh.instanceColor.needsUpdate = true;
  roofMesh.instanceMatrix.needsUpdate = true;
  if (roofMesh.instanceColor) roofMesh.instanceColor.needsUpdate = true;
  detailMesh.instanceMatrix.needsUpdate = true;
  podiumMesh.instanceMatrix.needsUpdate = true;
  solarMesh.instanceMatrix.needsUpdate = true;

  cityGroup.add(podiumMesh, bodyMesh, roofMesh, detailMesh, solarMesh);

  // 3. Instanced Procedural Trees on Vegetation (3) cells
  const treeCandidates = [];
  for (let r = 2; r < height - 2; r += 2) {
    for (let c = 2; c < width - 2; c += 2) {
      const idx = r * width + c;
      if (materials[idx] !== 3) continue;
      // Keep immediate water shoreline clear
      const nearWater =
        materials[(r - 1) * width + c] === 4 ||
        materials[(r + 1) * width + c] === 4 ||
        materials[r * width + (c - 1)] === 4 ||
        materials[r * width + (c + 1)] === 4;
      if (!nearWater && rng() > 0.42) {
        treeCandidates.push({ r, c });
      }
    }
  }

  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.25, 1.4, 6);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.9 });
  const crownGeo = new THREE.DodecahedronGeometry(1.0, 0);
  const crownMat = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.02 });
  const pineGeo = new THREE.ConeGeometry(0.9, 2.5, 6);

  const treeCount = treeCandidates.length;
  const trunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const crownMesh = new THREE.InstancedMesh(crownGeo, crownMat, treeCount);
  const pineMesh = new THREE.InstancedMesh(pineGeo, crownMat, treeCount);
  crownMesh.castShadow = true;
  crownMesh.receiveShadow = true;
  pineMesh.castShadow = true;
  pineMesh.receiveShadow = true;

  const foliageShades = [
    new THREE.Color('#2d7a47'),
    new THREE.Color('#388e52'),
    new THREE.Color('#236339'),
    new THREE.Color('#479b5c'),
  ];

  treeCandidates.forEach((tc, i) => {
    const wx = tc.c - width * 0.5 + 0.5 + (rng() - 0.5) * 0.6;
    const wz = tc.r - height * 0.5 + 0.5 + (rng() - 0.5) * 0.6;
    const s = 0.75 + rng() * 0.85;
    const isPine = rng() > 0.65;
    const shade = foliageShades[Math.floor(rng() * foliageShades.length)];

    dummy.position.set(wx, 0.7 * s, wz);
    dummy.scale.set(s, s, s);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    dummy.updateMatrix();
    trunkMesh.setMatrixAt(i, dummy.matrix);

    if (isPine) {
      dummy.position.set(wx, 2.15 * s, wz);
      dummy.scale.set(s * 0.95, s * 1.1, s * 0.95);
      dummy.updateMatrix();
      pineMesh.setMatrixAt(i, dummy.matrix);
      pineMesh.setColorAt(i, shade);

      dummy.position.set(0, -50, 0);
      dummy.scale.set(0.001, 0.001, 0.001);
      dummy.updateMatrix();
      crownMesh.setMatrixAt(i, dummy.matrix);
      crownMesh.setColorAt(i, shade);
    } else {
      dummy.position.set(wx, 1.9 * s, wz);
      dummy.scale.set(s * 1.05, s * 1.15, s * 1.05);
      dummy.updateMatrix();
      crownMesh.setMatrixAt(i, dummy.matrix);
      crownMesh.setColorAt(i, shade);

      dummy.position.set(0, -50, 0);
      dummy.scale.set(0.001, 0.001, 0.001);
      dummy.updateMatrix();
      pineMesh.setMatrixAt(i, dummy.matrix);
      pineMesh.setColorAt(i, shade);
    }
  });

  trunkMesh.instanceMatrix.needsUpdate = true;
  crownMesh.instanceMatrix.needsUpdate = true;
  pineMesh.instanceMatrix.needsUpdate = true;
  if (crownMesh.instanceColor) crownMesh.instanceColor.needsUpdate = true;
  if (pineMesh.instanceColor) pineMesh.instanceColor.needsUpdate = true;
  cityGroup.add(trunkMesh, crownMesh, pineMesh);

  // 4. Instanced Streetlights along Asphalt (0) edges next to Concrete (2)
  const lightPositions = [];
  for (let r = 4; r < height - 4; r += 10) {
    for (let c = 4; c < width - 4; c += 10) {
      const idx = r * width + c;
      if (materials[idx] === 0) {
        const nearConcrete =
          materials[(r - 1) * width + c] === 2 ||
          materials[(r + 1) * width + c] === 2 ||
          materials[r * width + (c - 1)] === 2 ||
          materials[r * width + (c + 1)] === 2;
        if (nearConcrete) {
          lightPositions.push({ r, c });
        }
      }
    }
  }

  const poleGeo = new THREE.CylinderGeometry(0.1, 0.12, 3.0, 5);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x374151, metalness: 0.6, roughness: 0.4 });
  const bulbGeo = new THREE.SphereGeometry(0.24, 6, 6);
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfde68a });

  const poleMesh = new THREE.InstancedMesh(poleGeo, poleMat, lightPositions.length);
  const bulbMesh = new THREE.InstancedMesh(bulbGeo, bulbMat, lightPositions.length);

  lightPositions.forEach((lp, i) => {
    const wx = lp.c - width * 0.5 + 0.5;
    const wz = lp.r - height * 0.5 + 0.5;

    dummy.position.set(wx, 1.5, wz);
    dummy.scale.set(1, 1, 1);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    poleMesh.setMatrixAt(i, dummy.matrix);

    dummy.position.set(wx, 3.05, wz);
    dummy.updateMatrix();
    bulbMesh.setMatrixAt(i, dummy.matrix);
  });

  poleMesh.instanceMatrix.needsUpdate = true;
  bulbMesh.instanceMatrix.needsUpdate = true;
  cityGroup.add(poleMesh, bulbMesh);

  // 5. Animated Water Surface Layer covering Water (4) cells
  const waterCells = [];
  for (let r = 0; r < height; r++) {
    for (let c = 0; c < width; c++) {
      if (materials[r * width + c] === 4) {
        waterCells.push({ r, c });
      }
    }
  }

  const waterTileGeo = new THREE.PlaneGeometry(1.02, 1.02);
  waterTileGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x1e88e5,
    roughness: 0.18,
    metalness: 0.35,
    transparent: true,
    opacity: 0.82,
  });
  const waterMesh = new THREE.InstancedMesh(waterTileGeo, waterMat, waterCells.length);
  waterMesh.receiveShadow = true;

  waterCells.forEach((wc, i) => {
    dummy.position.set(wc.c - width * 0.5 + 0.5, 0.12, wc.r - height * 0.5 + 0.5);
    dummy.scale.set(1, 1, 1);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    waterMesh.setMatrixAt(i, dummy.matrix);
  });
  waterMesh.instanceMatrix.needsUpdate = true;
  cityGroup.add(waterMesh);

  scene.add(cityGroup);

  return {
    cityGroup,
    buildings,
    bodyMesh,
    roofMesh,
    detailMesh,
    podiumMesh,
    solarMesh,
    trunkMesh,
    crownMesh,
    pineMesh,
    poleMesh,
    bulbMesh,
    waterMesh,
    waterMat,
    realisticGroundTexture,
    roofPalette,
    stats: {
      buildingCount: buildings.length,
      treeCount,
      streetlightCount: lightPositions.length,
      waterTileCount: waterCells.length,
    },
    setVisible(visible) {
      cityGroup.visible = visible;
    },
    updateWater(timeSec) {
      if (!cityGroup.visible || !waterMesh.visible) return;
      waterMat.opacity = 0.78 + Math.sin(timeSec * 2.0) * 0.05;
      waterMesh.position.y = Math.sin(timeSec * 1.6) * 0.03;
    },
  };
}
