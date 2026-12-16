import { isSegmentCollisionFree } from '../planning/pathSmoothing.js';

export const FLIGHT_STATES = {
  IDLE: 'IDLE',
  TAKING_OFF: 'TAKING_OFF',
  FLYING: 'FLYING',
  ARRIVING: 'ARRIVING',
  LANDING: 'LANDING',
  COMPLETED: 'COMPLETED',
  PAUSED: 'PAUSED',
  FAILED: 'FAILED',
};

const GROUND_REST_Y = 0.45;
const WAYPOINT_REACH_EPS = 0.35;
const ARRIVAL_SLOWDOWN_DIST = 6.0;

function normalizeAngle(rad) {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Pure-JS autonomous quadcopter flight controller.
 * Uses delta-time integration and validates routes against static building AABBs.
 */
export function createFlightController({
  speed = 16,
  turnRate = 4.5,
  uavRadius = 1.25,
  uavHalfHeight = 0.45,
} = {}) {
  let state = FLIGHT_STATES.IDLE;
  let prevState = FLIGHT_STATES.IDLE;
  let originalWaypoints = [];
  let waypoints = [];
  let targetIdx = 0;
  let cruiseSpeed = speed;
  let speedScale = 1.0;
  let holding = false;
  let holdTarget = null;
  let currentSpeed = 0;

  const position = { x: 0, y: GROUND_REST_Y, z: 0 };
  const velocity = { vx: 0, vy: 0, vz: 0 };
  let yaw = 0;
  let pitch = 0;
  let roll = 0;

  let totalPathDistance = 0;
  let distanceTravelled = 0;
  let collisionSafe = true;

  function computeTotalPathDistance(wps) {
    if (!wps || wps.length === 0) return 0;
    // Takeoff + route + landing
    let total = Math.max(0, wps[0].y - GROUND_REST_Y);
    for (let i = 1; i < wps.length; i++) {
      total += Math.hypot(
        wps[i].x - wps[i - 1].x,
        wps[i].y - wps[i - 1].y,
        wps[i].z - wps[i - 1].z
      );
    }
    total += Math.max(0, wps[wps.length - 1].y - GROUND_REST_Y);
    return total;
  }

  /**
   * Validate every waypoint and segment against inflated building AABBs.
   */
  function validateRouteSafety(wps, navGrid) {
    if (!wps || wps.length < 2) {
      return { valid: false, reason: 'Route must contain at least 2 waypoints' };
    }
    if (!navGrid) {
      return { valid: false, reason: 'Navigation grid is unavailable' };
    }

    const { horizontalSafetyMargin, verticalSafetyMargin } = navGrid.constraints;
    if (uavRadius > horizontalSafetyMargin || uavHalfHeight > verticalSafetyMargin) {
      return {
        valid: false,
        reason: 'UAV dimensions exceed navigation safety margins',
      };
    }

    const start = wps[0];
    const dest = wps[wps.length - 1];
    if (!start.canTakeoffLand || !dest.canTakeoffLand) {
      return { valid: false, reason: 'Start or destination is not valid for takeoff/landing' };
    }

    const aabbs = navGrid.inflatedBuildingAABBs;
    for (let i = 1; i < wps.length; i++) {
      const a = wps[i - 1];
      const b = wps[i];
      if (!isSegmentCollisionFree(a.x, a.y, a.z, b.x, b.y, b.z, aabbs)) {
        return {
          valid: false,
          reason: `Route segment ${i - 1}→${i} intersects building collision boundary`,
        };
      }
    }

    return { valid: true, reason: 'Route validated collision-free' };
  }

  function loadMission(wps, navGrid) {
    const check = validateRouteSafety(wps, navGrid);
    if (!check.valid) {
      collisionSafe = false;
      return check;
    }

    originalWaypoints = wps.map((w) => ({ x: w.x, y: w.y, z: w.z, layer: w.layer, canTakeoffLand: w.canTakeoffLand }));
    waypoints = originalWaypoints.map((w) => ({ ...w }));
    collisionSafe = true;
    totalPathDistance = computeTotalPathDistance(waypoints);
    reset();
    return check;
  }

  function replaceRemainingRoute(newWps) {
    if (!newWps || newWps.length === 0) return;
    waypoints = [{ x: position.x, y: position.y, z: position.z }, ...newWps.map((w) => ({ x: w.x, y: w.y, z: w.z, layer: w.layer }))];
    targetIdx = 1;
    if (state === FLIGHT_STATES.ARRIVING && waypoints.length > 2) {
      state = FLIGHT_STATES.FLYING;
    }
  }

  function reset() {
    state = FLIGHT_STATES.IDLE;
    prevState = FLIGHT_STATES.IDLE;
    waypoints = originalWaypoints.map((w) => ({ ...w }));
    targetIdx = 1;
    speedScale = 1.0;
    holding = false;
    holdTarget = null;
    currentSpeed = 0;
    velocity.vx = 0;
    velocity.vy = 0;
    velocity.vz = 0;
    distanceTravelled = 0;
    pitch = 0;
    roll = 0;

    if (waypoints.length > 0) {
      position.x = waypoints[0].x;
      position.y = GROUND_REST_Y;
      position.z = waypoints[0].z;
      if (waypoints.length > 1) {
        yaw = Math.atan2(waypoints[1].x - waypoints[0].x, waypoints[1].z - waypoints[0].z);
      } else {
        yaw = 0;
      }
    }
  }

  function start() {
    if (!collisionSafe || waypoints.length < 2) {
      return { ok: false, reason: 'No valid route loaded' };
    }
    if (state !== FLIGHT_STATES.IDLE && state !== FLIGHT_STATES.COMPLETED) {
      return { ok: false, reason: `Mission already active (${state})` };
    }
    reset();
    state = FLIGHT_STATES.TAKING_OFF;
    return { ok: true };
  }

  function pause() {
    if (
      state === FLIGHT_STATES.TAKING_OFF ||
      state === FLIGHT_STATES.FLYING ||
      state === FLIGHT_STATES.ARRIVING ||
      state === FLIGHT_STATES.LANDING
    ) {
      prevState = state;
      state = FLIGHT_STATES.PAUSED;
      return true;
    }
    return false;
  }

  function resume() {
    if (state === FLIGHT_STATES.PAUSED) {
      state = prevState;
      return true;
    }
    return false;
  }

  function setSpeed(newSpeed) {
    cruiseSpeed = Math.max(2, Math.min(40, newSpeed));
  }

  function setSpeedScale(scale) {
    speedScale = Math.max(0, Math.min(1, scale));
  }

  function setHolding(isHolding) {
    holding = Boolean(isHolding);
    if (!holding) holdTarget = null;
  }

  function setHoldTarget(node) {
    holding = true;
    holdTarget = node ? { x: node.x, y: node.y, z: node.z } : null;
  }

  function abortMission() {
    if (state === FLIGHT_STATES.IDLE || state === FLIGHT_STATES.COMPLETED) return;
    state = FLIGHT_STATES.FAILED;
    holding = true;
    holdTarget = null;
    currentSpeed = 0;
    velocity.vx = 0;
    velocity.vy = 0;
    velocity.vz = 0;
    pitch = 0;
    roll = 0;
  }

  function update(rawDtSec) {
    const dt = Math.min(0.1, Math.max(0, rawDtSec));
    if (dt === 0) return getTelemetry();

    if (
      state === FLIGHT_STATES.IDLE ||
      state === FLIGHT_STATES.PAUSED ||
      state === FLIGHT_STATES.COMPLETED ||
      state === FLIGHT_STATES.FAILED
    ) {
      currentSpeed = 0;
      velocity.vx = 0;
      velocity.vy = 0;
      velocity.vz = 0;
      pitch = 0;
      roll = 0;
      return getTelemetry();
    }

    if (state === FLIGHT_STATES.TAKING_OFF) {
      const targetY = waypoints[0].y;
      const climbSpeed = cruiseSpeed * 0.65;
      const dy = targetY - position.y;
      const step = climbSpeed * dt;
      if (Math.abs(dy) <= step) {
        distanceTravelled += Math.abs(dy);
        position.y = targetY;
        targetIdx = 1;
        state = waypoints.length === 2 ? FLIGHT_STATES.ARRIVING : FLIGHT_STATES.FLYING;
        const usedDt = climbSpeed > 0 ? Math.abs(dy) / climbSpeed : dt;
        const remDt = dt - usedDt;
        if (remDt > 1e-6) return update(remDt);
      } else {
        const move = Math.sign(dy) * step;
        position.y += move;
        distanceTravelled += Math.abs(move);
      }
      currentSpeed = climbSpeed;
      return getTelemetry();
    }

    if (state === FLIGHT_STATES.FLYING || state === FLIGHT_STATES.ARRIVING) {
      if (holding || speedScale <= 0) {
        // If a safe holding target is assigned, fly smoothly to it and then hold there
        if (holding && holdTarget) {
          const hdx = holdTarget.x - position.x;
          const hdy = holdTarget.y - position.y;
          const hdz = holdTarget.z - position.z;
          const hdist = Math.hypot(hdx, hdy, hdz);
          if (hdist > 0.35) {
            const moveSpeed = cruiseSpeed;
            const maxAccel = 28.0 * dt;
            currentSpeed = Math.min(moveSpeed, currentSpeed + maxAccel);
            const step = Math.min(hdist, currentSpeed * dt);
            const inv = step / hdist;
            position.x += hdx * inv;
            position.y += hdy * inv;
            position.z += hdz * inv;
            distanceTravelled += step;
            velocity.vx = (hdx / hdist) * currentSpeed;
            velocity.vy = (hdy / hdist) * currentSpeed;
            velocity.vz = (hdz / hdist) * currentSpeed;
            if (Math.hypot(hdx, hdz) > 0.1) {
              yaw = Math.atan2(hdx, hdz);
            }
            return getTelemetry();
          }
          // Arrived at holdTarget -> clear target and decelerate to stationary hold
          holdTarget = null;
        }

        // Controlled deceleration to zero hold without instant teleport/snap
        const decel = 28.0 * dt;
        currentSpeed = Math.max(0, currentSpeed - decel);
        pitch *= 0.85;
        roll *= 0.85;

        if (currentSpeed <= 0.05) {
          currentSpeed = 0;
          velocity.vx = 0;
          velocity.vy = 0;
          velocity.vz = 0;
          return getTelemetry();
        }

        const target = waypoints[targetIdx];
        const dx = target.x - position.x;
        const dy = target.y - position.y;
        const dz = target.z - position.z;
        const dist = Math.hypot(dx, dy, dz);
        const step = Math.min(dist, currentSpeed * dt);
        if (dist > 1e-6) {
          const inv = step / dist;
          position.x += dx * inv;
          position.y += dy * inv;
          position.z += dz * inv;
          distanceTravelled += step;
          velocity.vx = (dx / dist) * currentSpeed;
          velocity.vy = (dy / dist) * currentSpeed;
          velocity.vz = (dz / dist) * currentSpeed;
        }
        return getTelemetry();
      }

      const target = waypoints[targetIdx];
      const dx = target.x - position.x;
      const dy = target.y - position.y;
      const dz = target.z - position.z;
      const dist = Math.hypot(dx, dy, dz);
      const horizDist = Math.hypot(dx, dz);

      // Smooth yaw toward horizontal travel direction
      if (horizDist > 0.1) {
        const desiredYaw = Math.atan2(dx, dz);
        const deltaYaw = normalizeAngle(desiredYaw - yaw);
        const maxTurn = turnRate * dt;
        yaw = normalizeAngle(yaw + Math.max(-maxTurn, Math.min(maxTurn, deltaYaw)));
        roll = Math.max(-0.22, Math.min(0.22, -deltaYaw * 0.35));
      } else {
        roll *= 0.85;
      }

      // Controlled deceleration when approaching the final destination + speedScale
      const isFinalWp = targetIdx === waypoints.length - 1;
      const scaledCruise = cruiseSpeed * speedScale;
      let targetSpeed = scaledCruise;
      if (isFinalWp && dist < ARRIVAL_SLOWDOWN_DIST) {
        state = FLIGHT_STATES.ARRIVING;
        targetSpeed = Math.max(2.5 * speedScale, scaledCruise * (dist / ARRIVAL_SLOWDOWN_DIST));
      }
      // Smooth acceleration/deceleration
      const maxAccel = 24.0 * dt;
      if (currentSpeed < targetSpeed) {
        currentSpeed = Math.min(targetSpeed, currentSpeed + maxAccel);
      } else {
        currentSpeed = Math.max(targetSpeed, currentSpeed - maxAccel);
      }
      pitch = Math.min(0.2, (currentSpeed / 40) * 0.18);

      const step = currentSpeed * dt;
      if (dist > 1e-6) {
        velocity.vx = (dx / dist) * currentSpeed;
        velocity.vy = (dy / dist) * currentSpeed;
        velocity.vz = (dz / dist) * currentSpeed;
      }
      if (dist <= Math.max(WAYPOINT_REACH_EPS, step)) {
        distanceTravelled += dist;
        position.x = target.x;
        position.y = target.y;
        position.z = target.z;

        if (targetIdx < waypoints.length - 1) {
          targetIdx++;
          if (targetIdx === waypoints.length - 1) {
            state = FLIGHT_STATES.ARRIVING;
          }
        } else {
          state = FLIGHT_STATES.LANDING;
        }
        if (step > dist && currentSpeed > 0) {
          const remDt = dt - dist / currentSpeed;
          if (remDt > 1e-6) return update(remDt);
        }
      } else {
        const inv = step / dist;
        position.x += dx * inv;
        position.y += dy * inv;
        position.z += dz * inv;
        distanceTravelled += step;
      }
      return getTelemetry();
    }

    if (state === FLIGHT_STATES.LANDING) {
      pitch = 0;
      roll = 0;
      const descendSpeed = cruiseSpeed * 0.55;
      const dy = position.y - GROUND_REST_Y;
      const step = descendSpeed * dt;
      if (dy <= step) {
        distanceTravelled += Math.max(0, dy);
        position.y = GROUND_REST_Y;
        currentSpeed = 0;
        state = FLIGHT_STATES.COMPLETED;
      } else {
        position.y -= step;
        distanceTravelled += step;
        currentSpeed = descendSpeed;
      }
      return getTelemetry();
    }

    return getTelemetry();
  }

  function getTelemetry() {
    const remainingDistance = Math.max(0, totalPathDistance - distanceTravelled);
    const progressPct = totalPathDistance > 0
      ? Math.min(100, (distanceTravelled / totalPathDistance) * 100)
      : 0;

    return {
      state,
      position: { ...position },
      yaw,
      pitch,
      roll,
      currentSpeed,
      cruiseSpeed,
      altitude: position.y,
      distanceTravelled,
      remainingDistance,
      totalPathDistance,
      progressPct,
      currentWaypointIndex: targetIdx,
      totalWaypoints: waypoints.length,
      collisionSafe,
    };
  }

  return {
    validateRouteSafety,
    loadMission,
    replaceRemainingRoute,
    start,
    pause,
    resume,
    reset,
    setSpeed,
    setSpeedScale,
    setHolding,
    setHoldTarget,
    abortMission,
    isMovingToHold: () => Boolean(holding && holdTarget),
    update,
    getTelemetry,
    getVelocity: () => ({ ...velocity }),
    getWaypoints: () => waypoints,
  };
}
