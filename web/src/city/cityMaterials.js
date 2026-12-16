export const MATERIAL_TYPES = {
  ASPHALT: 0,
  ROOFTOPS: 1,
  CONCRETE: 2,
  VEGETATION: 3,
  WATER: 4,
};

export const MATERIAL_NAMES = {
  0: 'Asphalt',
  1: 'Rooftops',
  2: 'Concrete',
  3: 'Vegetation',
  4: 'Water',
};

/**
 * Parse a 2D integer material grid CSV (no thermal dependencies).
 */
export function parseMaterialGrid(text, expectedWidth, expectedHeight) {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length !== expectedHeight) {
    throw new Error(`Expected ${expectedHeight} rows in materials.csv, got ${lines.length}`);
  }

  const arr = new Uint8Array(expectedWidth * expectedHeight);
  for (let r = 0; r < expectedHeight; r++) {
    const cols = lines[r].split(',');
    if (cols.length !== expectedWidth) {
      throw new Error(`Row ${r}: expected ${expectedWidth} cols, got ${cols.length}`);
    }
    const base = r * expectedWidth;
    for (let c = 0; c < expectedWidth; c++) {
      const val = parseInt(cols[c], 10);
      if (!Number.isFinite(val)) {
        throw new Error(`Non-finite material value at (${c}, ${r})`);
      }
      arr[base + c] = val;
    }
  }
  return arr;
}
