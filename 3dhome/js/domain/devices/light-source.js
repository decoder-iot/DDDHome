import { deviceModel } from './registry.js';

// Lighting belongs to the logical device; the optional mesh only supplies defaults.
export function deviceLightHeight(dev) {
  const offset = dev.floorOffset || 0;
  const below = deviceModel(dev.modelId)?.lightDrop;
  return below ? Math.max(offset + .02, (dev.y ?? 1.2) - below * (dev.scale?.y || 1))
    : Math.max(2.1, ((dev.y ?? 1.2) - offset) + .35) + offset;
}

export function lightSource(dev) {
  if (dev.type !== 'light') return null;
  const model = deviceModel(dev.modelId);
  const shape = model?.lightShape ?? 'point';
  return { shape, x: dev.x, y: deviceLightHeight(dev), z: dev.z,
    length: shape === 'line' ? Math.abs(dev.scale?.x || 1) : 0,
    yaw: dev.rotY || 0, level: dev.on && dev.brightness > 0 ? dev.brightness / 100 : 0 };
}
