import { choices, within, service } from './common.js';

const FAN = { speed: 1, oscillate: 2, direction: 4, preset: 8, off: 16, on: 32 };
const call = service('fan');

// Like HA's fan slider, convert discrete speeds to integer percentages
// by truncating the step product. Three speeds are 33, 66 and 100.
export function snapFanPercentage(value, step) {
  return Math.round(value) === 100 ? 100 : Math.min(100, Math.floor(Math.round(value / step) * step));
}

export function fanCapabilities(caps, { features, local, attrs }) {
  // Older HA fans did not report separate TURN_ON / TURN_OFF bits.
  const legacy = !(features & (FAN.on | FAN.off));
  caps.turnOn = legacy || !!(features & FAN.on);
  caps.turnOff = legacy || !!(features & FAN.off);
  caps.power = caps.turnOn && caps.turnOff;
  caps.speed = local || !!(features & FAN.speed);
  caps.percentageStep = within(attrs.percentage_step, 1, 100) ? attrs.percentage_step : 1;
  // A native range with step=33.333333333333336 cannot reach 100:
  // Chromium drops the last speed. Truncate only the HTML step.
  const speedCount = Math.round(100 / caps.percentageStep);
  caps.sliderStep = Math.floor(100 / speedCount * 1e6) / 1e6;
  caps.oscillate = !!(features & FAN.oscillate);
  caps.direction = !!(features & FAN.direction);
  caps.presetModes = features & (FAN.speed | FAN.preset) ? choices(attrs.preset_modes) : [];
}

export function fanCommand({ caps, entity, key, value }) {
  if (key === 'presetMode' && caps.presetModes.includes(value)) return call('set_preset_mode', { preset_mode: value });
  if (key === 'power' && typeof value === 'boolean' && (value ? caps.turnOn : caps.turnOff))
    return call(value ? 'turn_on' : 'turn_off');
  if (key === 'speed' && caps.speed && within(value, 0, 100)) {
    const percentage = snapFanPercentage(value, caps.percentageStep);
    const start = entity.state === 'off' && percentage > 0 && caps.turnOn;
    return call(start ? 'turn_on' : 'set_percentage', { percentage });
  }
  if (key === 'oscillate' && caps.oscillate && typeof value === 'boolean') return call('oscillate', { oscillating: value });
  if (key === 'direction' && caps.direction && ['forward', 'reverse'].includes(value)) return call('set_direction', { direction: value });
  return null;
}
