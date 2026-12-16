import * as THREE from 'three';

/**
 * Efficient Three.js visualizer for the 2.5D navigation grid, collision AABBs,
 * start/destination markers, Dijkstra/A* paths, and explored nodes.
 */
export function createNavigationVisualizer(scene) {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'NavigationVisualizerGroup';
  scene.add(rootGroup);

  const gridGroup = new THREE.Group();
  gridGroup.name = 'NavigationGridGroup';
  rootGroup.add(gridGroup);

  const pathGroup = new THREE.Group();
  pathGroup.name = 'NavigationPathGroup';
  rootGroup.add(pathGroup);

  const validMat = new THREE.PointsMaterial({
    color: 0x38bdf8,
    size: 0.75,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });

  const blockedMat = new THREE.PointsMaterial({
    color: 0xef4444,
    size: 1.05,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });

  const exploredMat = new THREE.PointsMaterial({
    color: 0xf472b6,
    size: 1.15,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
  });

  const boundsMat = new THREE.LineBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0.65,
  });

  const pathMaterials = {
    dijkstra: new THREE.LineBasicMaterial({ color: 0xc084fc }),
    astar: new THREE.LineBasicMaterial({ color: 0xfacc15 }),
    smoothed: new THREE.LineBasicMaterial({ color: 0x4ade80 }),
    alternative: new THREE.LineBasicMaterial({ color: 0x38bdf8 }),
  };

  let validPoints = null;
  let blockedPoints = null;
  let exploredPoints = null;
  let boundsLines = null;
  let dijkstraLine = null;
  let astarLine = null;
  let smoothedLine = null;
  let alternativeLine = null;
  let currentNavGrid = null;

  const safetyGroup = new THREE.Group();
  safetyGroup.name = 'SafetyZonesGroup';
  rootGroup.add(safetyGroup);
  const safetyZoneGeo = new THREE.SphereGeometry(1, 10, 8);
  const safetyZonePool = [];

  const state = {
    showGrid: true,
    showValid: true,
    showBlocked: true,
    showBounds: false,
    showExplored: false,
    showAltRoute: true,
    showSafetyZones: true,
    layerFilter: 0,
  };

  function createEndpointMarker(colorHex) {
    const group = new THREE.Group();
    group.visible = false;

    const ringGeo = new THREE.RingGeometry(1.1, 1.7, 24);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.18;

    const pillarGeo = new THREE.CylinderGeometry(0.18, 0.18, 1, 10);
    const pillarMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.65,
    });
    const pillar = new THREE.Mesh(pillarGeo, pillarMat);

    const orbGeo = new THREE.SphereGeometry(0.95, 16, 12);
    const orbMat = new THREE.MeshStandardMaterial({
      color: colorHex,
      emissive: colorHex,
      emissiveIntensity: 0.45,
      roughness: 0.3,
    });
    const orb = new THREE.Mesh(orbGeo, orbMat);

    group.add(ring, pillar, orb);
    rootGroup.add(group);

    return {
      group,
      setPosition(node) {
        if (!node) {
          group.visible = false;
          return;
        }
        group.visible = true;
        group.position.set(node.x, 0, node.z);
        pillar.scale.set(1, node.y, 1);
        pillar.position.y = node.y * 0.5;
        orb.position.y = node.y;
      },
    };
  }

  const startMarker = createEndpointMarker(0x22c55e);
  const destMarker = createEndpointMarker(0xf97316);

  const hoverGeo = new THREE.RingGeometry(1.0, 1.55, 24);
  hoverGeo.rotateX(-Math.PI / 2);
  const hoverMat = new THREE.MeshBasicMaterial({
    color: 0x22c55e,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.85,
  });
  const hoverRing = new THREE.Mesh(hoverGeo, hoverMat);
  hoverRing.visible = false;
  rootGroup.add(hoverRing);

  function disposeObj(parent, obj) {
    if (!obj) return null;
    parent.remove(obj);
    if (obj.geometry) obj.geometry.dispose();
    return null;
  }

  function rebuildPointClouds() {
    if (!currentNavGrid) return;

    validPoints = disposeObj(gridGroup, validPoints);
    blockedPoints = disposeObj(gridGroup, blockedPoints);

    const { nodes } = currentNavGrid;
    const validPositions = [];
    const blockedPositions = [];
    const filter = state.layerFilter;

    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (filter !== -1 && n.layer !== filter) continue;
      if (n.valid) {
        validPositions.push(n.x, n.y, n.z);
      } else {
        blockedPositions.push(n.x, n.y, n.z);
      }
    }

    if (validPositions.length > 0) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(validPositions, 3));
      validPoints = new THREE.Points(geo, validMat);
      gridGroup.add(validPoints);
    }

    if (blockedPositions.length > 0) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(blockedPositions, 3));
      blockedPoints = new THREE.Points(geo, blockedMat);
      gridGroup.add(blockedPoints);
    }
    applyVisibility();
  }

  function rebuildCollisionBounds() {
    if (!currentNavGrid) return;
    boundsLines = disposeObj(gridGroup, boundsLines);

    const boxes = currentNavGrid.inflatedBuildingAABBs;
    const verts = new Float32Array(boxes.length * 24 * 3);
    let ptr = 0;

    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      const x0 = b.minX, x1 = b.maxX;
      const y0 = 0.05, y1 = b.maxY;
      const z0 = b.minZ, z1 = b.maxZ;

      const edges = [
        x0, y0, z0, x1, y0, z0,  x1, y0, z0, x1, y0, z1,
        x1, y0, z1, x0, y0, z1,  x0, y0, z1, x0, y0, z0,
        x0, y1, z0, x1, y1, z0,  x1, y1, z0, x1, y1, z1,
        x1, y1, z1, x0, y1, z1,  x0, y1, z1, x0, y1, z0,
        x0, y0, z0, x0, y1, z0,  x1, y0, z0, x1, y1, z0,
        x1, y0, z1, x1, y1, z1,  x0, y0, z1, x0, y1, z1,
      ];
      verts.set(edges, ptr);
      ptr += edges.length;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    boundsLines = new THREE.LineSegments(geo, boundsMat);
    gridGroup.add(boundsLines);
    applyVisibility();
  }

  function buildPathLine(pathNodes, material, yOffset = 0) {
    if (!pathNodes || pathNodes.length < 2) return null;
    const pts = new Float32Array(pathNodes.length * 3);
    for (let i = 0; i < pathNodes.length; i++) {
      pts[i * 3] = pathNodes[i].x;
      pts[i * 3 + 1] = pathNodes[i].y + yOffset;
      pts[i * 3 + 2] = pathNodes[i].z;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    const line = new THREE.Line(geo, material);
    pathGroup.add(line);
    return line;
  }

  function applyVisibility() {
    if (validPoints) validPoints.visible = state.showGrid && state.showValid;
    if (blockedPoints) blockedPoints.visible = state.showGrid && state.showBlocked;
    if (boundsLines) boundsLines.visible = state.showBounds;
    if (exploredPoints) exploredPoints.visible = state.showExplored;
  }

  function clearPaths() {
    dijkstraLine = disposeObj(pathGroup, dijkstraLine);
    astarLine = disposeObj(pathGroup, astarLine);
    smoothedLine = disposeObj(pathGroup, smoothedLine);
    alternativeLine = disposeObj(pathGroup, alternativeLine);
    exploredPoints = disposeObj(pathGroup, exploredPoints);
  }

  function setAlternativePath(pathNodes) {
    alternativeLine = disposeObj(pathGroup, alternativeLine);
    if (pathNodes && pathNodes.length >= 2) {
      alternativeLine = buildPathLine(pathNodes, pathMaterials.alternative, 0.55);
      if (alternativeLine) alternativeLine.visible = state.showAltRoute;
    }
  }

  function updateSafetyZones(obstacles, predictions = []) {
    if (!state.showSafetyZones || !obstacles || obstacles.length === 0) {
      safetyGroup.visible = false;
      return;
    }
    safetyGroup.visible = true;

    const predById = new Map();
    for (let i = 0; i < predictions.length; i++) {
      predById.set(predictions[i].obstacleId, predictions[i]);
    }

    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i];
      let mesh = safetyZonePool[i];
      if (!mesh) {
        const mat = new THREE.MeshBasicMaterial({
          color: 0x64748b,
          wireframe: true,
          transparent: true,
          opacity: 0.22,
        });
        mesh = new THREE.Mesh(safetyZoneGeo, mat);
        safetyZonePool.push(mesh);
        safetyGroup.add(mesh);
      }

      if (!obs.active) {
        mesh.visible = false;
        continue;
      }

      mesh.visible = true;
      mesh.position.set(obs.position.x, obs.position.y, obs.position.z);
      const pred = predById.get(obs.id);
      const r = pred ? pred.combinedRadius : (1.25 + (obs.boundingRadius || 1.2) + 1.5);
      mesh.scale.set(r, r, r);

      const risk = pred ? pred.risk : 'CLEAR';
      if (risk === 'HIGH') {
        mesh.material.color.setHex(0xef4444);
        mesh.material.opacity = 0.55;
      } else if (risk === 'MEDIUM') {
        mesh.material.color.setHex(0xf59e0b);
        mesh.material.opacity = 0.4;
      } else if (risk === 'LOW') {
        mesh.material.color.setHex(0x38bdf8);
        mesh.material.opacity = 0.24;
      } else {
        mesh.material.color.setHex(0x64748b);
        mesh.material.opacity = 0.14;
      }
    }

    for (let i = obstacles.length; i < safetyZonePool.length; i++) {
      safetyZonePool[i].visible = false;
    }
  }

  return {
    setNavigationGrid(navGrid) {
      currentNavGrid = navGrid;
      clearPaths();
      rebuildPointClouds();
      rebuildCollisionBounds();
    },
    setPaths({ dijkstraPath = null, astarPath = null, smoothedPath = null, exploredIndices = null }) {
      clearPaths();
      if (dijkstraPath) {
        dijkstraLine = buildPathLine(dijkstraPath, pathMaterials.dijkstra, 0.25);
      }
      if (astarPath) {
        astarLine = buildPathLine(astarPath, pathMaterials.astar, 0.05);
      }
      if (smoothedPath) {
        smoothedLine = buildPathLine(smoothedPath, pathMaterials.smoothed, 0.45);
      }
      if (exploredIndices && exploredIndices.length > 0 && currentNavGrid) {
        const pts = new Float32Array(exploredIndices.length * 3);
        const { nodes } = currentNavGrid;
        for (let i = 0; i < exploredIndices.length; i++) {
          const n = nodes[exploredIndices[i]];
          pts[i * 3] = n.x;
          pts[i * 3 + 1] = n.y;
          pts[i * 3 + 2] = n.z;
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
        exploredPoints = new THREE.Points(geo, exploredMat);
        exploredPoints.visible = state.showExplored;
        pathGroup.add(exploredPoints);
      }
    },
    clearPaths,
    setAlternativePath,
    updateSafetyZones,
    setShowAltRoute(v) {
      state.showAltRoute = Boolean(v);
      if (alternativeLine) alternativeLine.visible = state.showAltRoute;
    },
    setShowSafetyZones(v) {
      state.showSafetyZones = Boolean(v);
      if (!state.showSafetyZones) safetyGroup.visible = false;
    },
    setShowGrid(v) { state.showGrid = v; applyVisibility(); },
    setShowValid(v) { state.showValid = v; applyVisibility(); },
    setShowBlocked(v) { state.showBlocked = v; applyVisibility(); },
    setShowBounds(v) { state.showBounds = v; applyVisibility(); },
    setShowExplored(v) { state.showExplored = v; applyVisibility(); },
    setLayerFilter(layerIdxOrAll) {
      state.layerFilter = layerIdxOrAll;
      rebuildPointClouds();
    },
    setStartMarker(node) { startMarker.setPosition(node); },
    setDestinationMarker(node) { destMarker.setPosition(node); },
    setHoverResult(validationResult, altitudeY) {
      if (!validationResult || !validationResult.node) {
        hoverRing.visible = false;
        return;
      }
      hoverRing.visible = true;
      hoverRing.position.set(validationResult.node.x, altitudeY, validationResult.node.z);
      hoverMat.color.setHex(validationResult.valid ? 0x22c55e : 0xef4444);
    },
    clearHover() { hoverRing.visible = false; },
  };
}
