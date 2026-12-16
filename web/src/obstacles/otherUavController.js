import { createUAVModel } from '../uav/uavModel.js';
import { createDynamicObstacle } from './dynamicObstacle.js';

/**
 * Create an independent traffic UAV obstacle reusing the quadcopter model
 * with a distinct amber canopy and a deterministic closed-loop patrol corridor.
 */
export function createOtherUAVObstacle({
  id,
  waypoints,
  speed = 12,
  initialSegment = 0,
}) {
  const model = createUAVModel({ accentColor: 0xf59e0b });
  let segIdx = initialSegment % waypoints.length;
  let segT = 0;

  function computePose(state) {
    const a = waypoints[segIdx];
    const b = waypoints[(segIdx + 1) % waypoints.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dz = b.z - a.z;
    const len = Math.max(0.001, Math.hypot(dx, dy, dz));

    state.position.x = a.x + dx * segT;
    state.position.y = a.y + dy * segT;
    state.position.z = a.z + dz * segT;
    state.velocity.vx = (dx / len) * speed;
    state.velocity.vy = (dy / len) * speed;
    state.velocity.vz = (dz / len) * speed;
    state.yaw = Math.atan2(dx, dz);
  }

  const obstacle = createDynamicObstacle({
    id,
    type: 'other_uav',
    boundingRadius: 1.5,
    visualGroup: model.mesh,
    onUpdate(state, dtSec) {
      let remMove = speed * dtSec;
      while (remMove > 0) {
        const a = waypoints[segIdx];
        const b = waypoints[(segIdx + 1) % waypoints.length];
        const segLen = Math.max(0.001, Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z));
        const remSeg = (1 - segT) * segLen;
        if (remMove >= remSeg) {
          remMove -= remSeg;
          segIdx = (segIdx + 1) % waypoints.length;
          segT = 0;
        } else {
          segT += remMove / segLen;
          remMove = 0;
        }
      }
      computePose(state);
      model.updatePropellers(dtSec, 1.0);
    },
    onReset(state) {
      segIdx = initialSegment % waypoints.length;
      segT = 0;
      computePose(state);
    },
  });

  obstacle.reset();
  return obstacle;
}
