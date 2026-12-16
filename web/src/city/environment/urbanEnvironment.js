import * as THREE from 'three';
import { buildPedestrians } from './pedestrianBuilder.js';
import { buildVehicles } from './vehicleBuilder.js';
import { buildLandscaping } from './landscaping.js';
import { buildStreetFurniture } from './streetFurniture.js';
import { buildTrafficInfrastructure } from './trafficInfrastructure.js';
import { buildCompoundFencing } from './compoundFencing.js';
import { buildUrbanPlazas } from './plazaBuilder.js';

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

// Central orchestrator for street-level realism (pedestrians, vehicles, furniture,
// traffic signals, and landscaping). Shown in Realistic mode; hidden in thermal modes
// so ground/rooftop heatmaps remain completely unobstructed.
export function buildUrbanEnvironment({ scene, materials, width, height, seed = 42 }) {
  const rng = mulberry32(seed + 777);
  const envGroup = new THREE.Group();
  envGroup.name = 'UrbanEnvironmentGroup';

  const pedestrians = buildPedestrians({ parentGroup: envGroup, materials, width, height, rng });
  const vehicles = buildVehicles({ parentGroup: envGroup, materials, width, height, rng });
  const landscaping = buildLandscaping({ parentGroup: envGroup, materials, width, height, rng });
  const furniture = buildStreetFurniture({ parentGroup: envGroup, materials, width, height, rng });
  const traffic = buildTrafficInfrastructure({ parentGroup: envGroup, materials, width, height });
  const compounds = buildCompoundFencing({ parentGroup: envGroup, materials, width, height });
  const plazas = buildUrbanPlazas({ parentGroup: envGroup, materials, width, height, rng });

  scene.add(envGroup);

  return {
    envGroup,
    stats: {
      pedestrians: pedestrians.count,
      vehicles: vehicles.count,
      ...landscaping,
      ...furniture,
      ...traffic,
      compounds: compounds.complexCount,
      compoundGates: compounds.gateCount,
      compoundBooths: compounds.boothCount,
      compoundSigns: compounds.signCount,
      ...plazas,
    },
    setVisible(visible) {
      envGroup.visible = visible;
    },
    update(timeSec) {
      if (!envGroup.visible) return;
      pedestrians.update(timeSec);
      vehicles.update(timeSec);
      traffic.update(timeSec);
    },
  };
}
