import {
  RISK_LEVELS,
  DEFAULT_AVOIDANCE_CONFIG,
  predictDynamicCollisions,
  checkRouteDynamicSafety,
  isPointSafeOverHorizon,
  findSafeHoldingPosition,
} from './dynamicAvoidance.js';
import { replanAvoidancePath } from './pathReplanner.js';
import { isSegmentCollisionFree } from '../planning/pathSmoothing.js';
import { FLIGHT_STATES } from '../uav/flightController.js';

export const AVOIDANCE_STATES = {
  NORMAL_FLIGHT: 'NORMAL_FLIGHT',
  SLOWDOWN: 'SLOWDOWN',
  AVOIDING: 'AVOIDING',
  HOLDING: 'HOLDING',
  REPLANNING: 'REPLANNING',
  RESUMING: 'RESUMING',
  EMERGENCY_AVOIDANCE: 'EMERGENCY_AVOIDANCE',
  EMERGENCY_NO_SAFE_PATH: 'EMERGENCY_NO_SAFE_PATH',
  SAFETY_VIOLATION: 'SAFETY_VIOLATION',
};

/**
 * Coordinates raw sensor detections, 3D CPA collision prediction, risk hysteresis,
 * safe holding-position relocation, emergency states, and violation abort handling.
 */
export function createSafetyController({
  config = DEFAULT_AVOIDANCE_CONFIG,
  replanCooldownSec = 1.5,
  minAvoidanceSec = 1.0,
  clearHysteresisSec = 0.4,
  maxReplanAttempts = 5,
} = {}) {
  let enabled = true;
  let avoidanceState = AVOIDANCE_STATES.NORMAL_FLIGHT;
  let riskLevel = RISK_LEVELS.CLEAR;
  let speedScale = 1.0;

  let replanningCount = 0;
  let consecutiveReplans = 0;
  let holdingMoveCount = 0;
  let safetyViolations = 0;
  let minObservedSeparation = Infinity;
  let noSafeHoldAvailable = false;

  let cooldownTimer = 0;
  let holdMoveCooldown = 0;
  let avoidanceCommitTimer = 0;
  let clearTimer = 0;
  let predictionAccum = config.predictionIntervalSec;
  let isAlternativeRoute = false;

  const transitionLog = [];

  let lastPrediction = {
    highestRisk: RISK_LEVELS.CLEAR,
    primaryThreat: null,
    predictions: [],
  };

  function setAvoidanceState(nextState, reason = '') {
    if (avoidanceState !== nextState) {
      transitionLog.push({ from: avoidanceState, to: nextState, risk: riskLevel, reason });
      if (transitionLog.length > 30) transitionLog.shift();
      avoidanceState = nextState;
    }
  }

  function reset() {
    avoidanceState = AVOIDANCE_STATES.NORMAL_FLIGHT;
    riskLevel = RISK_LEVELS.CLEAR;
    speedScale = 1.0;
    replanningCount = 0;
    consecutiveReplans = 0;
    holdingMoveCount = 0;
    safetyViolations = 0;
    minObservedSeparation = Infinity;
    noSafeHoldAvailable = false;
    cooldownTimer = 0;
    holdMoveCooldown = 0;
    avoidanceCommitTimer = 0;
    clearTimer = 0;
    predictionAccum = config.predictionIntervalSec;
    isAlternativeRoute = false;
    transitionLog.length = 0;
    lastPrediction = { highestRisk: RISK_LEVELS.CLEAR, primaryThreat: null, predictions: [] };
  }

  let activeFlightController = null;
  function enforceSafeHold(tel, navGraph, destNode, obstacles) {
    const fc = activeFlightController;
    if (!fc) return;

    if (fc.isMovingToHold()) {
      return;
    }

    const holdCheck = isPointSafeOverHorizon(tel.position, obstacles, config.horizonSec, config);
    if (!holdCheck.safe && holdMoveCooldown <= 0 && navGraph) {
      // 1. Standard safe holding search (within 20u)
      const safeHold = findSafeHoldingPosition({
        currentPos: tel.position,
        cruiseSpeed: tel.cruiseSpeed,
        navGrid: navGraph.navGrid,
        obstacles,
        isSegmentStaticFree: isSegmentCollisionFree,
        config,
        maxSearchRadius: 20,
      });
      if (safeHold.found) {
        noSafeHoldAvailable = false;
        holdingMoveCount++;
        holdMoveCooldown = 0.5;
        setAvoidanceState(AVOIDANCE_STATES.HOLDING, 'Relocating to safe holding node');
        speedScale = 0.0;
        fc.setHoldTarget(safeHold.node);
        return;
      }

      // 2. Emergency escape search (wider 45u radius / vertical escape)
      const emergencyHold = findSafeHoldingPosition({
        currentPos: tel.position,
        cruiseSpeed: tel.cruiseSpeed,
        navGrid: navGraph.navGrid,
        obstacles,
        isSegmentStaticFree: isSegmentCollisionFree,
        config,
        maxSearchRadius: 45,
      });
      if (emergencyHold.found) {
        noSafeHoldAvailable = false;
        holdingMoveCount++;
        holdMoveCooldown = 0.5;
        setAvoidanceState(AVOIDANCE_STATES.EMERGENCY_AVOIDANCE, 'Executing emergency escape maneuver');
        speedScale = 1.0;
        fc.setHoldTarget(emergencyHold.node);
        return;
      }

      // 3. No safe hold and no safe escape maneuver -> EMERGENCY_NO_SAFE_PATH
      noSafeHoldAvailable = true;
      setAvoidanceState(AVOIDANCE_STATES.EMERGENCY_NO_SAFE_PATH, 'No safe hold or escape maneuver available');
      speedScale = 0.0;
      fc.setHolding(true);
      fc.setSpeedScale(0.0);
      return;
    }

    if (holdCheck.safe) {
      noSafeHoldAvailable = false;
      setAvoidanceState(AVOIDANCE_STATES.HOLDING, 'Holding at safe position');
    } else if (noSafeHoldAvailable) {
      setAvoidanceState(AVOIDANCE_STATES.EMERGENCY_NO_SAFE_PATH, 'No safe hold or escape maneuver available');
    } else {
      setAvoidanceState(AVOIDANCE_STATES.HOLDING, 'Holding position');
    }

    speedScale = 0.0;
    fc.setHolding(true);
    fc.setSpeedScale(0.0);
  }

  function update({
    dtSec,
    flightController,
    navGraph,
    destNode,
    obstacles = [],
    sensorSummary = null,
  }) {
    activeFlightController = flightController;
    const dt = Math.min(0.1, Math.max(0, dtSec));
    const tel = flightController.getTelemetry();

    // Once a safety-radius violation occurs, stay in SAFETY_VIOLATION and prevent completion
    if (safetyViolations > 0) {
      setAvoidanceState(AVOIDANCE_STATES.SAFETY_VIOLATION, 'Safety-radius violation recorded');
      speedScale = 0.0;
      flightController.abortMission();
      return getStatus();
    }

    if (
      !enabled ||
      (tel.state !== FLIGHT_STATES.FLYING && tel.state !== FLIGHT_STATES.ARRIVING)
    ) {
      if (tel.state === FLIGHT_STATES.IDLE || tel.state === FLIGHT_STATES.COMPLETED) {
        setAvoidanceState(AVOIDANCE_STATES.NORMAL_FLIGHT, `flight=${tel.state}`);
        riskLevel = RISK_LEVELS.CLEAR;
        speedScale = 1.0;
      }
      flightController.setSpeedScale(1.0);
      flightController.setHolding(false);
      return getStatus();
    }

    // Track real 3D separation & safety violations on every active tick
    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i];
      if (!obs.active) continue;
      const d = Math.hypot(
        tel.position.x - obs.position.x,
        tel.position.y - obs.position.y,
        tel.position.z - obs.position.z
      );
      if (d < minObservedSeparation) minObservedSeparation = d;
      const reqRadius = config.uavRadius + (obs.boundingRadius || 1.2) + config.safetyMargin;
      if (d < reqRadius) {
        safetyViolations++;
      }
    }

    if (safetyViolations > 0) {
      riskLevel = RISK_LEVELS.HIGH;
      setAvoidanceState(AVOIDANCE_STATES.SAFETY_VIOLATION, 'Actual safety-radius violation detected');
      speedScale = 0.0;
      flightController.abortMission();
      return getStatus();
    }

    if (cooldownTimer > 0) cooldownTimer = Math.max(0, cooldownTimer - dt);
    if (holdMoveCooldown > 0) holdMoveCooldown = Math.max(0, holdMoveCooldown - dt);
    if (avoidanceCommitTimer > 0) avoidanceCommitTimer = Math.max(0, avoidanceCommitTimer - dt);

    predictionAccum += dt;
    if (predictionAccum >= config.predictionIntervalSec) {
      predictionAccum = 0;
      const uavVel = flightController.getVelocity();
      lastPrediction = predictDynamicCollisions({
        uavPos: tel.position,
        uavVel,
        currentSpeed: tel.currentSpeed,
        waypoints: flightController.getWaypoints(),
        currentWaypointIndex: tel.currentWaypointIndex,
        cruiseSpeed: tel.cruiseSpeed,
        obstacles,
        sensorDetections: sensorSummary ? sensorSummary.detections : [],
        config,
      });
    }

    const rawRisk = lastPrediction.highestRisk;

    // Risk hysteresis
    if (rawRisk === RISK_LEVELS.HIGH || rawRisk === RISK_LEVELS.MEDIUM) {
      riskLevel = rawRisk;
      clearTimer = 0;
    } else if (riskLevel === RISK_LEVELS.HIGH || riskLevel === RISK_LEVELS.MEDIUM) {
      clearTimer += dt;
      if (clearTimer >= clearHysteresisSec) {
        riskLevel = rawRisk;
      }
    } else {
      riskLevel = rawRisk;
    }

    // Enforceable response hierarchy
    if (riskLevel === RISK_LEVELS.HIGH) {
      const currentRouteSafe = checkRouteDynamicSafety({
        uavPos: tel.position,
        waypoints: flightController.getWaypoints(),
        startIndex: tel.currentWaypointIndex,
        currentSpeed: tel.currentSpeed,
        cruiseSpeed: tel.cruiseSpeed,
        obstacles,
        config,
      }).safe;

      if (!currentRouteSafe && !flightController.isMovingToHold()) {
        speedScale = 0.25;
        flightController.setSpeedScale(0.25);
        if (cooldownTimer <= 0 && consecutiveReplans < maxReplanAttempts && navGraph && destNode) {
          setAvoidanceState(AVOIDANCE_STATES.REPLANNING, 'HIGH risk on current route');
          const replanRes = replanAvoidancePath({
            currentPos: tel.position,
            destNode,
            navGraph,
            obstacles,
            cruiseSpeed: tel.cruiseSpeed,
            config,
          });
          cooldownTimer = replanCooldownSec;

          if (replanRes.success) {
            flightController.replaceRemainingRoute(replanRes.path);
            replanningCount++;
            consecutiveReplans++;
            isAlternativeRoute = true;
            setAvoidanceState(AVOIDANCE_STATES.AVOIDING, 'Validated alternative route');
            avoidanceCommitTimer = minAvoidanceSec;
            speedScale = 1.0;
            flightController.setHolding(false);
            flightController.setSpeedScale(1.0);
          } else {
            enforceSafeHold(tel, navGraph, destNode, obstacles);
          }
        } else {
          enforceSafeHold(tel, navGraph, destNode, obstacles);
        }
      } else if (flightController.isMovingToHold()) {
        enforceSafeHold(tel, navGraph, destNode, obstacles);
      } else {
        if (
          lastPrediction.primaryThreat &&
          lastPrediction.primaryThreat.currentDistance <= lastPrediction.primaryThreat.combinedRadius
        ) {
          enforceSafeHold(tel, navGraph, destNode, obstacles);
        } else {
          setAvoidanceState(AVOIDANCE_STATES.SLOWDOWN, 'HIGH proximity deceleration');
          flightController.setHolding(false);
        }
      }
    } else if (riskLevel === RISK_LEVELS.MEDIUM) {
      const routeCheck = checkRouteDynamicSafety({
        uavPos: tel.position,
        waypoints: flightController.getWaypoints(),
        startIndex: tel.currentWaypointIndex,
        currentSpeed: tel.currentSpeed,
        cruiseSpeed: tel.cruiseSpeed,
        obstacles,
        config,
      });

      if (
        avoidanceState === AVOIDANCE_STATES.HOLDING ||
        avoidanceState === AVOIDANCE_STATES.EMERGENCY_NO_SAFE_PATH ||
        avoidanceState === AVOIDANCE_STATES.EMERGENCY_AVOIDANCE
      ) {
        const holdSafe = isPointSafeOverHorizon(tel.position, obstacles, config.horizonSec, config).safe;
        if (!holdSafe) {
          enforceSafeHold(tel, navGraph, destNode, obstacles);
        } else if (routeCheck.safe && !flightController.isMovingToHold()) {
          setAvoidanceState(AVOIDANCE_STATES.RESUMING, 'Route cleared from hold/emergency');
          speedScale = 0.65;
          flightController.setHolding(false);
          flightController.setSpeedScale(0.65);
        }
      } else {
        setAvoidanceState(AVOIDANCE_STATES.SLOWDOWN, 'MEDIUM risk slowdown');
        speedScale = 0.55;
        flightController.setHolding(false);
        flightController.setSpeedScale(0.55);
      }
    } else {
      // CLEAR or LOW
      consecutiveReplans = 0;
      noSafeHoldAvailable = false;
      flightController.setHolding(false);
      if (
        avoidanceState === AVOIDANCE_STATES.HOLDING ||
        avoidanceState === AVOIDANCE_STATES.EMERGENCY_NO_SAFE_PATH ||
        avoidanceState === AVOIDANCE_STATES.EMERGENCY_AVOIDANCE ||
        avoidanceState === AVOIDANCE_STATES.SLOWDOWN ||
        avoidanceState === AVOIDANCE_STATES.AVOIDING
      ) {
        if (avoidanceCommitTimer <= 0) {
          setAvoidanceState(AVOIDANCE_STATES.RESUMING, 'Risk cleared');
          speedScale = 1.0;
          flightController.setSpeedScale(1.0);
        }
      } else {
        setAvoidanceState(AVOIDANCE_STATES.NORMAL_FLIGHT, 'Normal flight');
        speedScale = 1.0;
        flightController.setSpeedScale(1.0);
      }
    }

    return getStatus();
  }

  function getStatus() {
    const t = lastPrediction.primaryThreat;
    return {
      enabled,
      riskLevel,
      avoidanceState,
      speedScale,
      replanningCount,
      holdingMoveCount,
      safetyViolations,
      hasSafetyViolation: safetyViolations > 0,
      minObservedSeparation: Number.isFinite(minObservedSeparation) ? minObservedSeparation : null,
      noSafeHoldAvailable,
      isAlternativeRoute,
      responsibleObstacleId: t ? t.obstacleId : null,
      responsibleObstacleType: t ? t.obstacleType : null,
      minSeparation: t ? t.minSeparation : null,
      tCPA: t ? t.tCPA : null,
      predictions: lastPrediction.predictions,
      transitionLog: [...transitionLog],
    };
  }

  return {
    setEnabled(v) {
      enabled = Boolean(v);
      if (!enabled) {
        avoidanceState = AVOIDANCE_STATES.NORMAL_FLIGHT;
        riskLevel = RISK_LEVELS.CLEAR;
        speedScale = 1.0;
      }
    },
    isEnabled: () => enabled,
    reset,
    update,
    getStatus,
  };
}
