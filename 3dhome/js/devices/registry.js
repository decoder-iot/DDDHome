import { DEVICE_MODELS } from '../domain/devices/registry.js';
import { models as lights } from './lighting/models.js';
import { models as sensors } from './sensors/models.js';
import { models as appliances } from './appliances/models.js';
import { models as heaters } from './appliances/water-heater/models.js';

const builders = { ...lights, ...sensors, ...appliances, ...heaters };
export const whiteDevices = new Map(DEVICE_MODELS.map(({ id, groupId }) => {
  const build = builders[groupId];
  if (typeof build !== 'function') throw new Error('Missing model geometry: ' + id);
  return [id, build];
}));
