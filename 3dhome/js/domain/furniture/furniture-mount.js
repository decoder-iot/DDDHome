import { WALL_H } from '../../core/constants.js';
import { furnitureModel } from './defaults.js';

// Only these models have an adjustable bottom anchored at local Y=0.
// Other furniture (including older wall ACs with an offset origin) is unchanged.
const mounts = new Map([
  ['wallCabinet', { bottom: 1.5, height: .72 }],
  ['steamOven', { bottom: .9, height: .45 }],
  ['dishwasher', { bottom: 0, height: .82 }],
  // Tapestry hangs flat on a wall: bottom at 1 m, 1.3 m tall, 2.3 cm off the wall.
  ['tapestry', { bottom: 1, height: 1.3 }],
]);

export function furnitureMount(type, floorHeight = WALL_H, scaleY = 1, y) {
  const spec = mounts.get(furnitureModel(type)?.key);
  if (!spec) return null;
  // On import, prefer the saved size. Reduce it only if it cannot fit at all.
  scaleY = Math.min(scaleY, floorHeight / spec.height);
  const height = spec.height * scaleY;
  const maxY = Math.max(0, floorHeight - height);
  const bottom = Math.max(0, Number.isFinite(y) ? y : spec.bottom);
  // Inverting a ceiling-limited scale can turn e.g. 0.9 into 0.8999999999999999.
  return { y: bottom > maxY + 1e-9 ? maxY : bottom, maxY, height, scaleY };
}

// A live resize instead keeps the chosen installation point fixed.
export function limitMountedScale(object, floorHeight = WALL_H, uniform = false) {
  const spec = mounts.get(furnitureModel(object.userData.type)?.key);
  if (!spec) return;
  const maxScaleY = Math.max(Number.EPSILON, (floorHeight - object.position.y) / spec.height);
  if (object.scale.y <= maxScaleY) return;
  if (uniform) object.scale.multiplyScalar(maxScaleY / object.scale.y);
  else object.scale.y = maxScaleY;
}
