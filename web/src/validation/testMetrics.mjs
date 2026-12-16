import assert from 'node:assert/strict';
import { createSimulationMetrics } from './simulationMetrics.js';
import { FLIGHT_STATES } from '../uav/flightController.js';

const m = createSimulationMetrics();

// 1. Record plan with separate graphCost vs smoothedPathLength
m.recordPlan({
  mode: 'astar',
  success: true,
  result: {
    algorithm: 'astar',
    planningTimeMs: 12.5,
    totalCost: 138.64,
    pathLength: 137.1,
    smoothedPath: [{}, {}, {}],
    smoothedLength: 132.7,
    nodesExplored: 356,
  },
});
let snap = m.getSnapshot();
assert.equal(snap.algorithm, 'ASTAR');
assert.equal(snap.graphCost, 138.64);
assert.equal(snap.rawPathLength, 137.1);
assert.equal(snap.smoothedPathLength, 132.7);
assert.equal(snap.nodesExplored, 356);

// 2. Accumulate mission duration only while active
m.update({ dtSec: 0.05, telemetry: { state: FLIGHT_STATES.IDLE }, safetyStatus: { replanningCount: 0, safetyViolations: 0, minObservedSeparation: null } });
assert.equal(m.getSnapshot().missionDurationSec, 0);

m.update({ dtSec: 0.05, telemetry: { state: FLIGHT_STATES.FLYING }, safetyStatus: { replanningCount: 1, safetyViolations: 0, minObservedSeparation: 6.4 } });
assert.ok(Math.abs(m.getSnapshot().missionDurationSec - 0.05) < 1e-6);
assert.equal(m.getSnapshot().completionStatus, 'IN_PROGRESS');

// 3. Safe completion
m.update({ dtSec: 0, telemetry: { state: FLIGHT_STATES.COMPLETED }, safetyStatus: { replanningCount: 1, safetyViolations: 0, minObservedSeparation: 6.4 } });
assert.equal(m.getSnapshot().completionStatus, 'COMPLETED (SAFE)');

// 4. Safety violation must NEVER show COMPLETED
m.update({ dtSec: 0, telemetry: { state: FLIGHT_STATES.FAILED }, safetyStatus: { replanningCount: 1, safetyViolations: 1, minObservedSeparation: 2.1 } });
assert.equal(m.getSnapshot().completionStatus, 'FAILED (SAFETY VIOLATION)');

// 5. Reset clears mission-specific analytics while preserving plan metrics
m.resetMissionMetrics();
snap = m.getSnapshot();
assert.equal(snap.missionDurationSec, 0);
assert.equal(snap.safetyViolations, 0);
assert.equal(snap.replanningCount, 0);
assert.equal(snap.completionStatus, 'IDLE');
assert.equal(snap.graphCost, 138.64);

console.log('ALL MILESTONE 7.1 METRICS TESTS PASSED.');
