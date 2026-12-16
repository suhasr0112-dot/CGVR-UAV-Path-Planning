// Shared exact grid <-> world coordinate conversions
// Matches PlaneGeometry(width, height) rotated -PI/2 around X with DataTexture(flipY=true)
export function gridToWorld(gx, gy, width, height) {
  return {
    x: gx - width * 0.5 + 0.5,
    z: gy - height * 0.5 + 0.5,
  };
}

export function worldToGrid(wx, wz, width, height) {
  return {
    x: Math.min(width - 1, Math.max(0, Math.floor(wx + width * 0.5))),
    y: Math.min(height - 1, Math.max(0, Math.floor(wz + height * 0.5))),
  };
}

/**
 * Extract clean static collision & coordinate metadata from the built city,
 * decoupled from Three.js visual meshes. Ready for Milestone 2 navigation grid.
 */
export function extractCityCollisionData(buildings, width, height) {
  const buildingAABBs = buildings.map((b) => {
    // Podium is 1.04x body width/depth at ground level; roof parapet is 1.02x
    const halfW = (b.bw * 1.04) * 0.5;
    const halfD = (b.bd * 1.04) * 0.5;
    return {
      id: b.id,
      centerX: b.centerX,
      centerZ: b.centerZ,
      minX: b.centerX - halfW,
      maxX: b.centerX + halfW,
      minZ: b.centerZ - halfD,
      maxZ: b.centerZ + halfD,
      minY: 0,
      roofTopY: b.roofTopY,
      maxY: b.maxStructureY,
      area: b.area,
      hasPenthouse: b.hasPenthouse,
      hasSolar: b.hasSolar,
      cells: b.cells,
    };
  });

  let maxBuildingHeight = 0;
  for (const b of buildingAABBs) {
    if (b.maxY > maxBuildingHeight) maxBuildingHeight = b.maxY;
  }

  return {
    width,
    height,
    worldBounds: {
      minX: -width * 0.5,
      maxX: width * 0.5,
      minZ: -height * 0.5,
      maxZ: height * 0.5,
    },
    buildingCount: buildingAABBs.length,
    maxBuildingHeight,
    buildings: buildingAABBs,
    gridToWorld: (gx, gy) => gridToWorld(gx, gy, width, height),
    worldToGrid: (wx, wz) => worldToGrid(wx, wz, width, height),
  };
}
