import { DEVICE_MODELS } from '../domain/devices/registry.js';
import { models as lights } from './lighting/models.js';
import { models as sensors } from './sensors/models.js';
import { models as appliances } from './appliances/models.js';
import { models as heaters } from './appliances/water-heater/models.js';
import { models as media } from './appliances/media/models.js';

const builders = { ...lights, ...sensors, ...appliances, ...heaters, ...media };
// Pure-light presets declare `mesh: false` and ship no geometry at all.
export const whiteDevices = new Map(DEVICE_MODELS.filter(({ mesh }) => mesh !== false).map(({ id, groupId }) => {
  const build = builders[groupId];
  if (typeof build !== 'function') throw new Error('Missing model geometry: ' + id);
  return [id, build];
}));
