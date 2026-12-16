import { FLIGHT_STATES } from '../uav/flightController.js';

/**
 * Tracks real-time and post-mission UAV analytics from actual planner,
 * flight-controller, and safety-controller outputs.
 */
export function createSimulationMetrics() {
  const metrics = {
    algorithm: '--',
    planningTimeMs: null,
    graphCost: null,
    rawPathLength: null,
    smoothedPathLength: null,
    nodesExplored: null,
    replanningCount: 0,
    missionDurationSec: 0,
    minObservedSeparation: null,
    safetyViolations: 0,
    completionStatus: 'IDLE',
  };

  function recordPlan(planOut) {
    if (!planOut || !planOut.success) {
      metrics.algorithm = planOut?.mode ? planOut.mode.toUpperCase() : '--';
      metrics.planningTimeMs = null;
      metrics.graphCost = null;
      metrics.rawPathLength = null;
      metrics.smoothedPathLength = null;
      metrics.nodesExplored = null;
      return getSnapshot();
    }

    const r = planOut.mode === 'compare' ? planOut.astar : planOut.result;
    metrics.algorithm = planOut.mode === 'compare' ? 'COMPARE (A* ACTIVE)' : r.algorithm.toUpperCase();
    metrics.planningTimeMs = r.planningTimeMs;
    metrics.graphCost = r.totalCost;
    metrics.rawPathLength = r.pathLength;
    metrics.smoothedPathLength = r.smoothedPath ? r.smoothedLength : null;
    metrics.nodesExplored = r.nodesExplored;
    return getSnapshot();
  }

  function update({ dtSec = 0, telemetry, safetyStatus }) {
    if (!telemetry) return getSnapshot();

    const active =
      telemetry.state === FLIGHT_STATES.TAKING_OFF ||
      telemetry.state === FLIGHT_STATES.FLYING ||
      telemetry.state === FLIGHT_STATES.ARRIVING ||
      telemetry.state === FLIGHT_STATES.LANDING;

    if (active) {
      metrics.missionDurationSec += Math.min(0.1, Math.max(0, dtSec));
    }

    if (safetyStatus) {
      metrics.replanningCount = safetyStatus.replanningCount || 0;
      metrics.safetyViolations = safetyStatus.safetyViolations || 0;
      if (safetyStatus.minObservedSeparation !== null) {
        metrics.minObservedSeparation = safetyStatus.minObservedSeparation;
      }
    }

    if (telemetry.state === FLIGHT_STATES.FAILED || metrics.safetyViolations > 0) {
      metrics.completionStatus = 'FAILED (SAFETY VIOLATION)';
    } else if (telemetry.state === FLIGHT_STATES.COMPLETED) {
      metrics.completionStatus = 'COMPLETED (SAFE)';
    } else if (active || telemetry.state === FLIGHT_STATES.PAUSED) {
      metrics.completionStatus = 'IN_PROGRESS';
    } else {
      metrics.completionStatus = 'IDLE';
    }

    return getSnapshot();
  }

  function resetMissionMetrics() {
    metrics.replanningCount = 0;
    metrics.missionDurationSec = 0;
    metrics.minObservedSeparation = null;
    metrics.safetyViolations = 0;
    metrics.completionStatus = 'IDLE';
    return getSnapshot();
  }

  function getSnapshot() {
    return { ...metrics };
  }

  return {
    recordPlan,
    update,
    resetMissionMetrics,
    getSnapshot,
  };
}
