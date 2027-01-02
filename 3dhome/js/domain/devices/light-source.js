// Compatibility wrappers over light-profile.js. New code should consume
// lightProfile(dev) directly; lightSource() keeps its historical 7-field shape
// for existing callers and tests.
import { lightProfile } from './light-profile.js';

export { lightOriginY as deviceLightHeight, lightProfile } from './light-profile.js';

export function lightSource(dev) {
  const profile = lightProfile(dev);
  if (!profile) return null;
  return {
    shape: profile.shape,
    x: profile.origin.x, y: profile.origin.y, z: profile.origin.z,
    yaw: profile.yaw,
    length: profile.size?.length ?? (profile.shape === 'rect' ? 2 * (profile.size.w + profile.size.d)
      : profile.shape === 'ring' ? 2 * Math.PI * profile.size.r : 0),
    level: profile.level,
  };
}
