import { FLIGHT_STATES } from '../uav/flightController.js';

/**
 * Updates the Live Simulation HUD, Safety Status, and Mission Analytics DOM elements.
 */
export function createSimulationHUD(el) {
  function updateFlight(t, spawned, activeAlgoLabel = '--') {
    el.uavState.textContent = t.state;
    el.uavState.style.color =
      t.state === FLIGHT_STATES.FAILED ? '#ef4444' :
      t.state === FLIGHT_STATES.COMPLETED ? '#4ade80' :
      t.state === FLIGHT_STATES.PAUSED ? '#f59e0b' : '';

    if (el.uavAlgo) el.uavAlgo.textContent = activeAlgoLabel;

    if (!spawned) {
      if (el.uavPos) el.uavPos.textContent = '--';
      el.uavAlt.textContent = '--';
      el.uavSpeed.textContent = '--';
      el.uavDist.textContent = '--';
      el.uavRem.textContent = '--';
      el.uavProg.textContent = '0%';
      if (el.uavWp) el.uavWp.textContent = '--';
      el.btnStartFlight.disabled = true;
      el.btnPauseFlight.disabled = true;
      el.btnResetFlight.disabled = true;
      el.btnPauseFlight.textContent = 'Pause';
      return;
    }

    if (el.uavPos) {
      el.uavPos.textContent = `(${t.position.x.toFixed(1)}, ${t.position.y.toFixed(1)}, ${t.position.z.toFixed(1)})`;
    }
    el.uavAlt.textContent = `${t.altitude.toFixed(1)} u`;
    el.uavSpeed.textContent = `${t.currentSpeed.toFixed(1)} u/s`;
    el.uavDist.textContent = `${t.distanceTravelled.toFixed(1)} u`;
    el.uavRem.textContent = `${t.remainingDistance.toFixed(1)} u`;
    el.uavProg.textContent = `${t.progressPct.toFixed(0)}%`;
    if (el.uavWp) {
      el.uavWp.textContent = `${Math.min(t.currentWaypointIndex + 1, t.totalWaypoints)} / ${t.totalWaypoints}`;
    }

    const isActive =
      t.state === FLIGHT_STATES.TAKING_OFF ||
      t.state === FLIGHT_STATES.FLYING ||
      t.state === FLIGHT_STATES.ARRIVING ||
      t.state === FLIGHT_STATES.LANDING;
    const isPaused = t.state === FLIGHT_STATES.PAUSED;

    el.btnStartFlight.disabled = isActive || isPaused || t.state === FLIGHT_STATES.FAILED;
    el.btnPauseFlight.disabled = !isActive && !isPaused;
    el.btnPauseFlight.textContent = isPaused ? 'Resume' : 'Pause';
    el.btnResetFlight.disabled = t.state === FLIGHT_STATES.IDLE;
  }

  function updateSensors(summary, obstacles) {
    el.senStatus.textContent = summary.hudStatus;
    el.senStatus.style.color =
      summary.hudStatus === 'OBSTACLE DETECTED' ? '#f87171' :
      summary.hudStatus === 'RECENTLY DETECTED' ? '#f59e0b' :
      summary.hudStatus === 'CLEAR' ? '#4ade80' : '';

    el.senActiveObs.textContent = String(obstacles.length);
    el.senDetected.textContent = `${summary.detectedCount} live / ${summary.retainedCount} ret`;

    const det = summary.displayDetection;
    if (!det) {
      el.senClosestType.textContent = '--';
      el.senClosestType.style.color = '';
      el.senClosestDist.textContent = '--';
      el.senRelAlt.textContent = '--';
      el.senClosestSensor.textContent = '--';
    } else {
      const stateTag = det.isLive ? 'live' : 'retained';
      el.senClosestType.textContent = `${det.obstacleId} (${det.obstacleType}, ${stateTag})`;
      el.senClosestType.style.color = det.isLive ? '#f87171' : '#f59e0b';
      el.senClosestDist.textContent = `${det.distance.toFixed(1)} u`;
      el.senRelAlt.textContent = `${det.relativeAltitude >= 0 ? '+' : ''}${det.relativeAltitude.toFixed(1)} u`;
      el.senClosestSensor.textContent = det.sensor;
    }
  }

  function updateSafety(status) {
    if (el.hudSafetyBanner) {
      el.hudSafetyBanner.textContent = `${status.avoidanceState} • ${status.riskLevel}`;
      const cls =
        status.avoidanceState === 'SAFETY_VIOLATION' ||
        status.avoidanceState === 'EMERGENCY_NO_SAFE_PATH' ||
        status.avoidanceState === 'HOLDING'
          ? 'safety-danger'
          : status.avoidanceState === 'EMERGENCY_AVOIDANCE' || status.avoidanceState === 'SLOWDOWN'
            ? 'safety-warn'
            : status.avoidanceState === 'AVOIDING' || status.avoidanceState === 'REPLANNING'
              ? 'safety-avoid'
              : 'safety-normal';
      el.hudSafetyBanner.className = `safety-banner ${cls}`;
    }

    el.avRisk.textContent = status.riskLevel;
    el.avRisk.style.color =
      status.riskLevel === 'HIGH' ? '#f87171' :
      status.riskLevel === 'MEDIUM' ? '#f59e0b' :
      status.riskLevel === 'LOW' ? '#38bdf8' : '#4ade80';

    el.avState.textContent = status.avoidanceState;
    el.avState.style.color =
      status.avoidanceState === 'SAFETY_VIOLATION' ? '#dc2626' :
      status.avoidanceState === 'EMERGENCY_NO_SAFE_PATH' ? '#ef4444' :
      status.avoidanceState === 'EMERGENCY_AVOIDANCE' ? '#fb923c' :
      status.avoidanceState === 'HOLDING' ? '#f87171' :
      status.avoidanceState === 'AVOIDING' || status.avoidanceState === 'REPLANNING' ? '#38bdf8' :
      status.avoidanceState === 'SLOWDOWN' ? '#f59e0b' : '';

    el.avObstacle.textContent = status.responsibleObstacleId
      ? `${status.responsibleObstacleId} (${status.responsibleObstacleType})`
      : '--';
    el.avMinSep.textContent = status.minSeparation !== null
      ? `${status.minSeparation.toFixed(1)} u`
      : '--';
    el.avTcpa.textContent = status.tCPA !== null
      ? `${status.tCPA.toFixed(2)} s`
      : '--';
    el.avRoute.textContent = status.isAlternativeRoute ? 'Alternative (Cyan)' : 'Original';
    el.avReplans.textContent = String(status.replanningCount);
  }

  function updateAnalytics(snap) {
    if (!el.anPlanTime) return;
    el.anPlanTime.textContent = snap.planningTimeMs !== null ? `${snap.planningTimeMs.toFixed(2)} ms` : '--';
    el.anGraphCost.textContent = snap.graphCost !== null ? snap.graphCost.toFixed(2) : '--';
    if (snap.rawPathLength !== null) {
      el.anGeomLen.textContent = snap.smoothedPathLength !== null
        ? `${snap.rawPathLength.toFixed(1)} u (smooth ${snap.smoothedPathLength.toFixed(1)} u)`
        : `${snap.rawPathLength.toFixed(1)} u`;
    } else {
      el.anGeomLen.textContent = '--';
    }
    el.anExplored.textContent = snap.nodesExplored !== null ? snap.nodesExplored.toLocaleString() : '--';
    el.anReplans.textContent = String(snap.replanningCount);
    el.anDuration.textContent = snap.completionStatus === 'IDLE' && snap.missionDurationSec === 0
      ? '--'
      : `${snap.missionDurationSec.toFixed(1)} s`;
    el.anMinSep.textContent = snap.minObservedSeparation !== null
      ? `${snap.minObservedSeparation.toFixed(2)} u`
      : '--';
    el.anViolations.textContent = String(snap.safetyViolations);
    el.anViolations.style.color = snap.safetyViolations > 0 ? '#ef4444' : '#4ade80';

    el.anStatus.textContent = snap.completionStatus;
    el.anStatus.style.color =
      snap.completionStatus.startsWith('FAILED') ? '#ef4444' :
      snap.completionStatus.startsWith('COMPLETED') ? '#4ade80' :
      snap.completionStatus === 'IN_PROGRESS' ? '#38bdf8' : '';
  }

  return {
    updateFlight,
    updateSensors,
    updateSafety,
    updateAnalytics,
  };
}
