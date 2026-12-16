import * as THREE from 'three';

function createSignTexture(title, subtitle, bgHex = '#1e1b18', accentHex = '#f59e0b') {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 256, 64);

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 252, 60);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 19px Segoe UI, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 128, subtitle ? 23 : 32);

  if (subtitle) {
    ctx.fillStyle = accentHex;
    ctx.font = 'bold 11.5px Segoe UI, Arial, sans-serif';
    ctx.fillText(subtitle, 128, 46);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Builds compound fencing around ~36-42 complete multi-building complexes across the city
// (covering >50% of suitable concrete blocks + irregular partial blocks) using high-contrast
// brown brick, terracotta, dark brown metal, charcoal security, and mixed architectural styles.
export function buildCompoundFencing({ parentGroup, materials, width, height }) {
  const isMat = (r, c, m) =>
    r >= 0 && r < height && c >= 0 && c < width && materials[Math.round(r) * width + Math.round(c)] === m;

  const toWorld = (r, c) => ({
    x: c - width * 0.5 + 0.5,
    z: r - height * 0.5 + 0.5,
  });

  // Named flagship complexes across city quadrants
  const NAMED_BLOCKS = {
    '25,150':  { name: 'GREENWOOD RESIDENCY', sub: 'RESIDENTIAL COMPLEX', style: 'brick_railing', accent: '#4ade80' },
    '50,175':  { name: 'TECH PARK',           sub: 'INNOVATION CAMPUS',   style: 'charcoal_security', accent: '#38bdf8' },
    '75,100':  { name: 'CITY SQUARE',         sub: 'COMMERCIAL HUB',      style: 'sandstone_wall', accent: '#fbbf24' },
    '100,200': { name: 'CENTRAL PLAZA',       sub: 'MIXED-USE DISTRICT',  style: 'alternating_wall_rail', accent: '#f472b6' },
    '175,25':  { name: 'COMMUNITY CENTRE',    sub: 'PUBLIC & CIVIC',      style: 'charcoal_security', accent: '#a78bfa' },
    '175,200': { name: 'METRO TOWERS',        sub: 'OFFICE & CORPORATE',  style: 'sandstone_wall', accent: '#fb923c' },
    '0,50':    { name: 'OAKWOOD HEIGHTS',     sub: 'RESIDENTIAL ENCLAVE', style: 'brick_railing', accent: '#86efac' },
    '50,125':  { name: 'CIVIC ENCLAVE',       sub: 'INSTITUTIONAL',       style: 'alternating_wall_rail', accent: '#93c5fd' },
    '100,0':   { name: 'RIVERVIEW CAMPUS',    sub: 'OFFICE PARK',         style: 'charcoal_security', accent: '#67e8f9' },
    '150,200': { name: 'SUNRISE APARTMENTS',  sub: 'RESIDENTIAL BLOCK',   style: 'brick_railing', accent: '#fda4af' },
    '200,75':  { name: 'EASTGATE BUSINESS',   sub: 'COMMERCIAL COMPLEX',  style: 'sandstone_wall', accent: '#fcd34d' },
    '200,150': { name: 'HARBOUR COURT',       sub: 'MIXED RESIDENCY',     style: 'alternating_wall_rail', accent: '#c4b5fd' },
  };

  const STYLES = ['brick_railing', 'sandstone_wall', 'charcoal_security', 'alternating_wall_rail'];
  const centers = [0, 25, 50, 75, 100, 125, 150, 175, 200, 225];

  const complexes = [];
  const irregularSegs = [];

  for (let ri = 0; ri < centers.length; ri++) {
    for (let ci = 0; ci < centers.length; ci++) {
      const br = centers[ri];
      const bc = centers[ci];
      const key = `${br},${bc}`;
      const r0 = br + 3;
      const r1 = br + 22;
      const c0 = bc + 3;
      const c1 = bc + 22;

      // Count materials inside this 20x20 city block
      let roofCount = 0;
      let vegOrWater = 0;
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          const m = materials[r * width + c];
          if (m === 1) roofCount++;
          else if (m === 3 || m === 4) vegOrWater++;
        }
      }

      if (roofCount < 35) continue;

      const perimConcrete =
        Array.from({ length: 20 }, (_, k) => materials[r0 * width + (c0 + k)] === 2).every(Boolean) &&
        Array.from({ length: 20 }, (_, k) => materials[r1 * width + (c0 + k)] === 2).every(Boolean) &&
        Array.from({ length: 20 }, (_, k) => materials[(r0 + k) * width + c0] === 2).every(Boolean) &&
        Array.from({ length: 20 }, (_, k) => materials[(r0 + k) * width + c1] === 2).every(Boolean);

      if (perimConcrete && vegOrWater === 0) {
        // Select ~58% of pure building blocks deterministically (always include all 12 named ones)
        const named = NAMED_BLOCKS[key];
        const selectBlock = named || ((ri * 3 + ci * 5) % 5 !== 0 && (ri + ci) % 2 === 0 || (ri * 7 + ci) % 3 === 0);
        if (!selectBlock) continue;

        const style = named ? named.style : STYLES[(ri + ci) % STYLES.length];
        const gateSide = (ri % 2 === 0) ? 'south' : 'north';
        const pedGateSide = ((ri + ci) % 3 === 0) ? ((ci % 2 === 0) ? 'west' : 'east') : null;

        complexes.push({
          key,
          name: named ? named.name : null,
          sub: named ? named.sub : null,
          accent: named ? named.accent : '#f59e0b',
          hasBooth: Boolean(named && (key === '25,150' || key === '50,175' || key === '175,200' || key === '75,100' || key === '100,0')),
          r0: r0 + 0.3,
          r1: r1 - 0.3,
          c0: c0 + 0.3,
          c1: c1 - 0.3,
          style,
          gateSide,
          pedGateSide,
        });
      } else if (vegOrWater > 0 && roofCount >= 60) {
        // Irregular partial block bordering park or lake: trace actual Concrete boundary segments
        const style = STYLES[(ri + ci) % STYLES.length];
        for (let r = r0; r <= r1; r += 2) {
          for (let c = c0; c <= c1; c += 2) {
            if (!isMat(r, c, 2)) continue;
            const onEdgeN = isMat(r - 1, c, 0) || isMat(r - 1, c, 3);
            const onEdgeS = isMat(r + 1, c, 0) || isMat(r + 1, c, 3);
            const onEdgeW = isMat(r, c - 1, 0) || isMat(r, c - 1, 3);
            const onEdgeE = isMat(r, c + 1, 0) || isMat(r, c + 1, 3);
            if (!onEdgeN && !onEdgeS && !onEdgeW && !onEdgeE) continue;
            // Leave middle entrance gaps
            if (Math.abs(c - (c0 + c1) * 0.5) < 2.2 || Math.abs(r - (r0 + r1) * 0.5) < 2.2) continue;

            const rot = (onEdgeN || onEdgeS) ? 0 : Math.PI * 0.5;
            const wp = toWorld(r, c);
            irregularSegs.push({ wx: wp.x, wz: wp.z, rot, len: 2.0, style });
          }
        }
      }
    }
  }

  const wallSegs = [];   // { wx, wz, rot, len, height, color }
  const metalSegs = [];  // { wx, wz, rot, len, baseY, color }
  const pillars = [];    // { wx, wz, rot, height, color }
  const gates = [];      // { wx, wz, rot, halfW, isMain }
  const booths = [];     // { wx, wz }
  const signs = [];      // { wx, wz, rot, title, sub, accent }

  const PAL = {
    brickWall:    new THREE.Color('#9a4630'),
    sandstone:    new THREE.Color('#a86444'),
    concreteWall: new THREE.Color('#cbd5e1'),
    darkBrown:    new THREE.Color('#2d1810'),
    charcoal:     new THREE.Color('#141820'),
    brownPillar:  new THREE.Color('#7c3f2c'),
    sandPillar:   new THREE.Color('#b8875e'),
    darkPillar:   new THREE.Color('#3b2314'),
  };

  function emitSegment(wx, wz, rot, len, style, segIdx) {
    if (style === 'brick_railing') {
      wallSegs.push({ wx, wz, rot, len, h: 0.58, color: PAL.brickWall });
      metalSegs.push({ wx, wz, rot, len, baseY: 0.58, color: PAL.darkBrown });
      if (segIdx % 2 === 0) pillars.push({ wx, wz, rot, h: 1.52, color: PAL.sandPillar });
    } else if (style === 'sandstone_wall') {
      wallSegs.push({ wx, wz, rot, len, h: 1.18, color: PAL.sandstone });
      if (segIdx % 2 === 0) pillars.push({ wx, wz, rot, h: 1.54, color: PAL.darkPillar });
    } else if (style === 'charcoal_security') {
      metalSegs.push({ wx, wz, rot, len, baseY: 0.12, color: PAL.charcoal });
      if (segIdx % 2 === 0) pillars.push({ wx, wz, rot, h: 1.52, color: PAL.brownPillar });
    } else {
      // alternating_wall_rail
      if (segIdx % 2 === 0) {
        wallSegs.push({ wx, wz, rot, len, h: 1.05, color: PAL.concreteWall });
      } else {
        wallSegs.push({ wx, wz, rot, len, h: 0.38, color: PAL.brickWall });
        metalSegs.push({ wx, wz, rot, len, baseY: 0.38, color: PAL.darkBrown });
      }
      if (segIdx % 2 === 0) pillars.push({ wx, wz, rot, h: 1.48, color: PAL.brickWall });
    }
  }

  const addCompoundEdge = (rA, cA, rB, cB, style, openingHalfWidth = 0) => {
    const dr = rB - rA;
    const dc = cB - cA;
    const totalLen = Math.hypot(dr, dc);
    const segLen = 2.0;
    const steps = Math.floor(totalLen / segLen);
    const midDist = totalLen * 0.5;
    const rot = Math.atan2(-dr, dc);

    for (let i = 0; i < steps; i++) {
      const dist = (i + 0.5) * segLen;
      if (openingHalfWidth > 0 && Math.abs(dist - midDist) < openingHalfWidth) {
        continue;
      }
      const t = dist / totalLen;
      const r = rA + dr * t;
      const c = cA + dc * t;
      if (isMat(r, c, 1) || isMat(r, c, 0) || isMat(r, c, 4)) continue;
      const wp = toWorld(r, c);
      emitSegment(wp.x, wp.z, rot, segLen, style, i);
    }
  };

  complexes.forEach((cx) => {
    const midR = (cx.r0 + cx.r1) * 0.5;
    const midC = (cx.c0 + cx.c1) * 0.5;

    addCompoundEdge(cx.r0, cx.c0, cx.r0, cx.c1, cx.style, cx.gateSide === 'north' ? 2.4 : (cx.pedGateSide === 'north' ? 1.4 : 0));
    addCompoundEdge(cx.r1, cx.c0, cx.r1, cx.c1, cx.style, cx.gateSide === 'south' ? 2.4 : (cx.pedGateSide === 'south' ? 1.4 : 0));
    addCompoundEdge(cx.r0, cx.c0, cx.r1, cx.c0, cx.style, cx.gateSide === 'west' ? 2.4 : (cx.pedGateSide === 'west' ? 1.4 : 0));
    addCompoundEdge(cx.r0, cx.c1, cx.r1, cx.c1, cx.style, cx.gateSide === 'east' ? 2.4 : (cx.pedGateSide === 'east' ? 1.4 : 0));

    // Add 4 corner pillars explicitly for crisp corner connections
    const cornerPillarCol = (cx.style === 'charcoal_security') ? PAL.brownPillar : PAL.darkPillar;
    [[cx.r0, cx.c0], [cx.r0, cx.c1], [cx.r1, cx.c0], [cx.r1, cx.c1]].forEach(([cr, cc]) => {
      const wp = toWorld(cr, cc);
      pillars.push({ wx: wp.x, wz: wp.z, rot: 0, h: 1.62, color: cornerPillarCol });
    });

    // Main gate
    const gR = cx.gateSide === 'north' ? cx.r0 : cx.r1;
    const gWp = toWorld(gR, midC);
    gates.push({ wx: gWp.x, wz: gWp.z, rot: 0, halfW: 2.35, isMain: true });

    if (cx.name) {
      signs.push({
        wx: gWp.x + 3.9,
        wz: gWp.z + (cx.gateSide === 'north' ? -0.35 : 0.35),
        rot: cx.gateSide === 'north' ? Math.PI : 0,
        title: cx.name,
        sub: cx.sub,
        accent: cx.accent,
      });
    }

    if (cx.hasBooth) {
      booths.push({
        wx: gWp.x - 3.7,
        wz: gWp.z + (cx.gateSide === 'north' ? 0.9 : -0.9),
      });
    }

    if (cx.pedGateSide) {
      const pC = cx.pedGateSide === 'west' ? cx.c0 : cx.c1;
      const pWp = toWorld(midR, pC);
      gates.push({ wx: pWp.x, wz: pWp.z, rot: Math.PI * 0.5, halfW: 1.4, isMain: false });
    }
  });

  // Add irregular partial-block segments
  irregularSegs.forEach((seg, idx) => {
    emitSegment(seg.wx, seg.wz, seg.rot, seg.len, seg.style, idx);
  });

  const dummy = new THREE.Object3D();

  // 1. Instanced Wall Segments (brown brick, sandstone, concrete)
  if (wallSegs.length > 0) {
    const wGeo = new THREE.BoxGeometry(1.0, 1.0, 0.32);
    const wMat = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.05 });
    const wMesh = new THREE.InstancedMesh(wGeo, wMat, wallSegs.length);
    wallSegs.forEach((w, i) => {
      dummy.position.set(w.wx, w.h * 0.5, w.wz);
      dummy.rotation.set(0, w.rot, 0);
      dummy.scale.set(w.len, w.h, 1);
      dummy.updateMatrix();
      wMesh.setMatrixAt(i, dummy.matrix);
      wMesh.setColorAt(i, w.color);
    });
    wMesh.instanceMatrix.needsUpdate = true;
    if (wMesh.instanceColor) wMesh.instanceColor.needsUpdate = true;
    parentGroup.add(wMesh);
  }

  // 2. Instanced Metal Security Railings & Vertical Picket Bars
  if (metalSegs.length > 0) {
    const rGeo = new THREE.BoxGeometry(1.0, 0.09, 0.09);
    const pGeo = new THREE.BoxGeometry(0.07, 0.78, 0.07);
    const mMat = new THREE.MeshStandardMaterial({ metalness: 0.6, roughness: 0.38 });

    const topMesh = new THREE.InstancedMesh(rGeo, mMat, metalSegs.length);
    const botMesh = new THREE.InstancedMesh(rGeo, mMat, metalSegs.length);
    const picketMesh = new THREE.InstancedMesh(pGeo, mMat, metalSegs.length * 3);

    metalSegs.forEach((m, i) => {
      const cosY = Math.cos(m.rot);
      const sinY = Math.sin(m.rot);

      dummy.rotation.set(0, m.rot, 0);
      dummy.scale.set(m.len, 1, 1);
      dummy.position.set(m.wx, m.baseY + 0.76, m.wz);
      dummy.updateMatrix();
      topMesh.setMatrixAt(i, dummy.matrix);
      topMesh.setColorAt(i, m.color);

      dummy.position.set(m.wx, m.baseY + 0.08, m.wz);
      dummy.updateMatrix();
      botMesh.setMatrixAt(i, dummy.matrix);
      botMesh.setColorAt(i, m.color);

      dummy.scale.set(1, 1, 1);
      const offs = [-0.55, 0.0, 0.55];
      for (let k = 0; k < 3; k++) {
        dummy.position.set(m.wx + cosY * offs[k], m.baseY + 0.41, m.wz - sinY * offs[k]);
        dummy.updateMatrix();
        picketMesh.setMatrixAt(i * 3 + k, dummy.matrix);
        picketMesh.setColorAt(i * 3 + k, m.color);
      }
    });
    [topMesh, botMesh, picketMesh].forEach((mesh) => {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      parentGroup.add(mesh);
    });
  }

  // 3. Instanced Pillars
  if (pillars.length > 0) {
    const pilGeo = new THREE.BoxGeometry(0.38, 1.0, 0.38);
    const pilMat = new THREE.MeshStandardMaterial({ roughness: 0.75 });
    const pilMesh = new THREE.InstancedMesh(pilGeo, pilMat, pillars.length);
    pillars.forEach((p, i) => {
      dummy.position.set(p.wx, p.h * 0.5, p.wz);
      dummy.rotation.set(0, p.rot, 0);
      dummy.scale.set(1, p.h, 1);
      dummy.updateMatrix();
      pilMesh.setMatrixAt(i, dummy.matrix);
      pilMesh.setColorAt(i, p.color);
    });
    pilMesh.instanceMatrix.needsUpdate = true;
    if (pilMesh.instanceColor) pilMesh.instanceColor.needsUpdate = true;
    parentGroup.add(pilMesh);
  }

  // 4. Instanced Gate Pillars & Open Swing Gates
  if (gates.length > 0) {
    const gPillarMat = new THREE.MeshStandardMaterial({ color: 0x8b452e, roughness: 0.7 });
    const gLeafMat = new THREE.MeshStandardMaterial({ color: 0x1e1b18, metalness: 0.65, roughness: 0.35 });
    const stripeMat = new THREE.MeshBasicMaterial({ color: 0xf1f5f9 });

    const gpMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.58, 2.25, 0.58), gPillarMat, gates.length * 2);
    const mainGates = gates.filter((g) => g.isMain);
    const glMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1.65, 1.32, 0.12), gLeafMat, Math.max(1, mainGates.length * 2));
    const stMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(3.5, 0.3), stripeMat, Math.max(1, mainGates.length));

    let mIdx = 0;
    gates.forEach((g, i) => {
      const cosY = Math.cos(g.rot);
      const sinY = Math.sin(g.rot);
      const hScale = g.isMain ? 1.0 : 0.75;

      dummy.rotation.set(0, g.rot, 0);
      dummy.scale.set(hScale, hScale, hScale);
      dummy.position.set(g.wx - cosY * g.halfW, 1.12 * hScale, g.wz + sinY * g.halfW);
      dummy.updateMatrix();
      gpMesh.setMatrixAt(i * 2, dummy.matrix);

      dummy.position.set(g.wx + cosY * g.halfW, 1.12 * hScale, g.wz - sinY * g.halfW);
      dummy.updateMatrix();
      gpMesh.setMatrixAt(i * 2 + 1, dummy.matrix);

      if (g.isMain) {
        dummy.scale.set(1, 1, 1);
        dummy.position.set(g.wx - g.halfW + 0.4, 0.72, g.wz + 0.75);
        dummy.rotation.set(0, 1.15, 0);
        dummy.updateMatrix();
        glMesh.setMatrixAt(mIdx * 2, dummy.matrix);

        dummy.position.set(g.wx + g.halfW - 0.4, 0.72, g.wz + 0.75);
        dummy.rotation.set(0, -1.15, 0);
        dummy.updateMatrix();
        glMesh.setMatrixAt(mIdx * 2 + 1, dummy.matrix);

        dummy.position.set(g.wx, 0.06, g.wz);
        dummy.rotation.set(-Math.PI / 2, 0, 0);
        dummy.updateMatrix();
        stMesh.setMatrixAt(mIdx, dummy.matrix);
        mIdx++;
      }
    });

    gpMesh.instanceMatrix.needsUpdate = true;
    glMesh.instanceMatrix.needsUpdate = true;
    stMesh.instanceMatrix.needsUpdate = true;
    parentGroup.add(gpMesh);
    if (mainGates.length > 0) parentGroup.add(glMesh, stMesh);
  }

  // 5. Security Booths (instanced parts!)
  if (booths.length > 0) {
    const bWallMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1.55, 1.7, 1.45), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.7 }), booths.length);
    const bWinMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1.62, 0.55, 1.52), new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.2, metalness: 0.5 }), booths.length);
    const bRoofMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1.95, 0.2, 1.85), new THREE.MeshStandardMaterial({ color: 0x7c3f2c, roughness: 0.55 }), booths.length);
    booths.forEach((b, i) => {
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.position.set(b.wx, 0.85, b.wz);
      dummy.updateMatrix();
      bWallMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(b.wx, 1.22, b.wz);
      dummy.updateMatrix();
      bWinMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(b.wx, 1.8, b.wz);
      dummy.updateMatrix();
      bRoofMesh.setMatrixAt(i, dummy.matrix);
    });
    [bWallMesh, bWinMesh, bRoofMesh].forEach((m) => { m.instanceMatrix.needsUpdate = true; parentGroup.add(m); });
  }

  // 6. Readable Complex Nameboards (12 flagship complexes)
  const postMat = new THREE.MeshStandardMaterial({ color: 0x3b2314, metalness: 0.4 });
  signs.forEach((s) => {
    const grp = new THREE.Group();
    const tex = createSignTexture(s.title, s.sub, '#1e1b18', s.accent);
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(4.0, 1.05, 0.16),
      new THREE.MeshBasicMaterial({ map: tex })
    );
    board.position.set(0, 2.4, 0);
    const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.1, 6), postMat);
    p1.position.set(-1.35, 1.05, 0);
    const p2 = p1.clone();
    p2.position.set(1.35, 1.05, 0);
    grp.add(board, p1, p2);
    grp.position.set(s.wx, 0, s.wz);
    grp.rotation.y = s.rot;
    parentGroup.add(grp);
  });

  return {
    complexCount: complexes.length,
    irregularSegments: irregularSegs.length,
    wallSegments: wallSegs.length,
    metalSegments: metalSegs.length,
    pillarCount: pillars.length,
    gateCount: gates.length,
    boothCount: booths.length,
    signCount: signs.length,
  };
}
