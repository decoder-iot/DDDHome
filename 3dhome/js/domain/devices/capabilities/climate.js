import { choices, within, numberOr, featureMask, service } from './common.js';
import { isFloorHeater } from '../device-presentation.js';

const CLIMATE = { temperature: 1, range: 2, humidity: 4, fan: 8, preset: 16, swing: 32, off: 128, on: 256, horizontal: 512 };
const call = service('climate');

export function climateCapabilities(caps, { dev, local, features, entity, attrs }) {
  const hvac = local ? (isFloorHeater(dev) ? ['off', 'heat'] : ['off', 'cool', 'heat', 'auto']) : choices(attrs.hvac_modes);
  caps.hvacModes = caps.modes = hvac;
  caps.turnOn = !!(features & CLIMATE.on) || hvac.some(mode => mode !== 'off');
  caps.turnOff = !!(features & CLIMATE.off) || hvac.includes('off');
  caps.power = caps.turnOn && caps.turnOff;
  caps.unit = attrs.temperature_unit || dev.unit || '°C';
  const fahrenheit = ['°F', '℉'].includes(caps.unit);
  caps.min = numberOr(attrs.min_temp, fahrenheit ? 45 : 7);
  caps.max = numberOr(attrs.max_temp, fahrenheit ? 95 : 35);
  caps.step = Number.isFinite(attrs.target_temp_step) && attrs.target_temp_step > 0 ? attrs.target_temp_step : fahrenheit ? 1 : 0.5;
  // Dual-mode thermostats may expose both flags. Only offer one command
  // shape for the active mode, never a stray single target with a range.
  const single = local || !!(features & CLIMATE.temperature);
  const pair = Number.isFinite(attrs.target_temp_low) && Number.isFinite(attrs.target_temp_high);
  const mode = entity?.state || dev.hvacMode;
  caps.temperatureRange = caps.min < caps.max && !!(features & CLIMATE.range)
    && (!single || mode === 'heat_cool' || (pair && !Number.isFinite(attrs.temperature)));
  caps.temperature = caps.min < caps.max && single && !caps.temperatureRange;
  caps.minHumidity = numberOr(attrs.min_humidity, 30);
  caps.maxHumidity = numberOr(attrs.max_humidity, 99);
  caps.humidityStep = Number.isInteger(attrs.target_humidity_step) && attrs.target_humidity_step > 0 ? attrs.target_humidity_step : 1;
  caps.humidity = !!(features & CLIMATE.humidity) && caps.minHumidity >= 0
    && caps.minHumidity < caps.maxHumidity && caps.maxHumidity <= 100;
  caps.fanModes = features & CLIMATE.fan ? choices(attrs.fan_modes) : [];
  caps.presetModes = features & CLIMATE.preset ? choices(attrs.preset_modes) : [];
  caps.swingModes = features & CLIMATE.swing ? choices(attrs.swing_modes) : [];
  caps.swingHorizontalModes = features & CLIMATE.horizontal ? choices(attrs.swing_horizontal_modes) : [];
}

export function climateCommand({ caps, dev, entity, key, value }) {
  if (key === 'presetMode' && caps.presetModes.includes(value)) return call('set_preset_mode', { preset_mode: value });
  if (key === 'power' && typeof value === 'boolean' && (value ? caps.turnOn : caps.turnOff)) {
    if ((featureMask(entity.attributes) & (value ? CLIMATE.on : CLIMATE.off))) {
      return call(value ? 'turn_on' : 'turn_off');
    }
    const mode = caps.hvacModes.find(item => item !== 'off' && item === dev.hvacMode)
      || caps.hvacModes.find(item => item !== 'off');
    return call('set_hvac_mode', { hvac_mode: value ? mode : 'off' });
  }
  if (key === 'hvacMode' && caps.hvacModes.includes(value)) return call('set_hvac_mode', { hvac_mode: value });
  if (key === 'fanMode' && caps.fanModes.includes(value)) return call('set_fan_mode', { fan_mode: value });
  if (key === 'swingMode' && caps.swingModes.includes(value)) return call('set_swing_mode', { swing_mode: value });
  if (key === 'swingHorizontalMode' && caps.swingHorizontalModes.includes(value)) return call('set_swing_horizontal_mode', { swing_horizontal_mode: value });
  if (key === 'humidity' && caps.humidity && Number.isInteger(value) && within(value, caps.minHumidity, caps.maxHumidity)
      && (value - caps.minHumidity) % caps.humidityStep === 0) {
    return call('set_humidity', { humidity: value });
  }
  const validTarget = t => within(t, caps.min, caps.max) &&
    Math.abs((t - caps.min) / caps.step - Math.round((t - caps.min) / caps.step)) < 1e-6;
  if (key === 'temperature' && caps.temperature && validTarget(value)) return call('set_temperature', { temperature: value });
  if (key === 'temperatureRange' && caps.temperatureRange && validTarget(value?.low) && validTarget(value?.high) && value.low <= value.high) {
    return call('set_temperature', { target_temp_low: value.low, target_temp_high: value.high });
  }
  return null;
}
