import { choices, within, service } from './common.js';

// HA vacuum supported_features bits used by the shell.
const VACUUM = { start: 1, pause: 2, stop: 4, returnHome: 8, fanSpeed: 16, locate: 256 };
const call = service('vacuum');

export function vacuumCapabilities(caps, { local, features, attrs }) {
  caps.vacuum = true;
  caps.turnOn = local || !!(features & VACUUM.start);
  caps.pause = !!(features & VACUUM.pause);
  caps.stop = !!(features & VACUUM.stop);
  caps.turnOff = caps.pause || caps.stop;
  caps.power = caps.turnOn && caps.turnOff;
  caps.brightness = local || !!(features & VACUUM.fanSpeed);
  caps.fanSpeeds = choices(attrs?.fan_speed_list);
  caps.vacuumActions = {
    returnHome: !!(features & VACUUM.returnHome),
    locate: !!(features & VACUUM.locate),
  };
  caps.readOnly = !caps.power && !caps.brightness && !Object.values(caps.vacuumActions).some(Boolean);
}

export function vacuumCommand({ caps, key, value }) {
  if (key === 'power' && typeof value === 'boolean') {
    if (value) return call('start');
    return call(caps.pause ? 'pause' : 'stop');
  }
  if (key === 'pause') return call('pause');
  if (key === 'stop') return call('stop');
  if (key === 'returnHome') return call('return_to_base');
  if (key === 'locate') return call('locate');
  if (key === 'brightness' && caps.brightness && within(value, 0, 100)) {
    if (caps.fanSpeeds.length) {
      const index = Math.min(caps.fanSpeeds.length - 1, Math.floor(Math.round(value) / 100 * caps.fanSpeeds.length));
      return call('set_fan_speed', { fan_speed: caps.fanSpeeds[index] });
    }
    return call('set_fan_speed', { fan_speed: Math.round(value) });
  }
  return null;
}
