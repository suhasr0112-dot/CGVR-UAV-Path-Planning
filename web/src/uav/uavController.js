import { createUAVModel } from './uavModel.js';
import { createFlightController, FLIGHT_STATES } from './flightController.js';

/**
 * Coordinates the 3D UAV model with the pure-JS autonomous flight controller.
 */
export function createUAVController(scene) {
  const model = createUAVModel();
  model.mesh.visible = false;
  scene.add(model.mesh);

  const flight = createFlightController({
    uavRadius: model.boundingRadius,
    uavHalfHeight: model.halfHeight,
  });

  let spawned = false;

  function spawnAtRoute(waypoints, navGrid) {
    const check = flight.loadMission(waypoints, navGrid);
    if (!check.valid) {
      return check;
    }
    spawned = true;
    model.mesh.visible = true;
    const t = flight.getTelemetry();
    model.setPose(t.position, t.yaw, t.pitch, t.roll);
    return check;
  }

  function despawn() {
    spawned = false;
    model.mesh.visible = false;
    flight.reset();
  }

  function update(dtSec) {
    if (!spawned) return flight.getTelemetry();
    const telemetry = flight.update(dtSec);
    model.setPose(telemetry.position, telemetry.yaw, telemetry.pitch, telemetry.roll);

    let throttle = 0;
    if (
      telemetry.state === FLIGHT_STATES.TAKING_OFF ||
      telemetry.state === FLIGHT_STATES.FLYING ||
      telemetry.state === FLIGHT_STATES.ARRIVING
    ) {
      throttle = 1.0;
    } else if (telemetry.state === FLIGHT_STATES.LANDING) {
      throttle = 0.6;
    }
    model.updatePropellers(dtSec, throttle);
    return telemetry;
  }

  return {
    model,
    flight,
    isSpawned: () => spawned,
    spawnAtRoute,
    despawn,
    start: () => flight.start(),
    pause: () => flight.pause(),
    resume: () => flight.resume(),
    reset: () => {
      flight.reset();
      if (spawned) {
        const t = flight.getTelemetry();
        model.setPose(t.position, t.yaw, t.pitch, t.roll);
      }
    },
    setSpeed: (s) => flight.setSpeed(s),
    update,
    getTelemetry: () => flight.getTelemetry(),
  };
}
