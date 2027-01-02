import { deviceBindingDomains, isRelayLight } from './device-presentation.js';
import { metricSpecFor, primaryEntityId } from './metric-device.js';
import { featureMask } from './capabilities/common.js';
import { heaterCapabilities, heaterCommand } from './capabilities/water-heater.js';
import { climateCapabilities, climateCommand } from './capabilities/climate.js';
import { coverCapabilities, coverCommand } from './capabilities/cover.js';
import { fanCapabilities, fanCommand } from './capabilities/fan.js';
import { lampCapabilities } from './capabilities/light.js';
import { mediaPlayerCapabilities, mediaPlayerCommand } from './capabilities/media-player.js';
import { vacuumCapabilities, vacuumCommand } from './capabilities/vacuum.js';

export { snapFanPercentage } from './capabilities/fan.js';

const drivers = new Map([
  ['water_heater', { describe: heaterCapabilities, command: heaterCommand }],
  ['light', { describe: lampCapabilities }],
  ['fan', { describe: fanCapabilities, command: fanCommand }],
  ['cover', { describe: coverCapabilities, command: coverCommand }],
  ['climate', { describe: climateCapabilities, command: climateCommand }],
  ['media_player', { describe: mediaPlayerCapabilities, command: mediaPlayerCommand }],
  ['vacuum', { describe: vacuumCapabilities, command: vacuumCommand }],
]);

// A switch-backed light is still a light; a heater uses native commands only
// when its binding is actually in the water_heater domain.
function driverFor(dev) {
  return drivers.get(dev.type === 'switch' && dev.entityId?.startsWith('water_heater.') ? 'water_heater' : dev.type);
}

export function isDeviceBindingCompatible(dev, entityId = dev?.entityId) {
  if (!entityId) return true;
  if (metricSpecFor(dev)?.binding && entityId !== primaryEntityId(dev)) return false;
  return deviceBindingDomains(dev || {}).includes(String(entityId).split('.')[0]);
}

export function deviceCapabilities(dev, entity = null) {
  // Unbound AC furniture requires HA; only standalone thermostats simulate.
  const local = !dev.entityId && !(dev.kind === 'furniture' && dev.type === 'climate');
  const attrs = entity?.attributes || {};
  const features = featureMask(attrs);
  const type = dev.type;
  const caps = {
    power: ['light', 'switch'].includes(type),
    temperature: false, hvacModes: [], speed: false,
    activate: type === 'scene',
    brightness: false, kelvin: false,
    open: false, close: false, position: false, stop: false,
    readOnly: ['sensor', 'binary_sensor', 'camera'].includes(type),
    minKelvin: Number(attrs.min_color_temp_kelvin) || (attrs.max_mireds ? Math.round(1e6 / attrs.max_mireds) : 2000),
    maxKelvin: Number(attrs.max_color_temp_kelvin) || (attrs.min_mireds ? Math.round(1e6 / attrs.min_mireds) : 6500),
  };
  if (type === 'switch' && metricSpecFor(dev)?.binding) {
    caps.power = !!dev.entityId && isDeviceBindingCompatible(dev);
    caps.readOnly = !caps.power;
  } else {
    driverFor(dev)?.describe(caps, { dev, local, features, entity, attrs });
  }
  return caps;
}

// Recheck live features and options at dispatch time. No caller-supplied
// service names, targets or additional service data are forwarded to HA.
export function extraService(dev, entity, key, value) {
  if (!dev?.entityId || !isDeviceBindingCompatible(dev) || !entity ||
      (entity.entity_id && entity.entity_id !== dev.entityId) ||
      ['unknown', 'unavailable'].includes(entity.state)) return null;
  const caps = deviceCapabilities(dev, entity);
  return driverFor(dev)?.command?.({ caps, dev, entity, key, value }) ?? null;
}

export function canControlDevice(dev, client) {
  if (!dev?.entityId) return !metricSpecFor(dev)?.binding;
  if (!isDeviceBindingCompatible(dev)) return false;
  const entity = client?.getState(dev.entityId);
  if (isRelayLight(dev) && !['on', 'off'].includes(entity?.state)) return false;
  // Never-run HA scenes legitimately have no last-executed timestamp.
  const neverRunScene = dev.type === 'scene' && dev.entityId.startsWith('scene.') && entity?.state === 'unknown';
  return client?.status === 'connected' && client.ready === true && !!entity &&
    (neverRunScene || !['unavailable', 'unknown'].includes(entity.state));
}
