import { within } from './common.js';
import { isWaterHeater } from '../registry.js';

const WATER_HEATER = { temperature: 1, onOff: 8 };

export function heaterCapabilities(caps, { dev, features, entity, attrs }) {
  const matching = isWaterHeater(dev) && entity?.entity_id === dev.entityId;
  caps.waterHeater = true;
  caps.power = matching && !!(features & WATER_HEATER.onOff);
  caps.min = attrs.min_temp;
  caps.max = attrs.max_temp;
  caps.unit = attrs.temperature_unit || attrs.unit_of_measurement || '';
  caps.step = attrs.target_temp_step ?? 1;
  caps.temperature = matching && !!(features & WATER_HEATER.temperature)
    && Number.isFinite(caps.min) && Number.isFinite(caps.max) && caps.max > caps.min
    && Number.isFinite(caps.step) && caps.step > 0 && within(attrs.temperature, caps.min, caps.max);
  caps.readOnly = !caps.power && !caps.temperature;
}

export function heaterCommand({ caps, key, value }) {
  if (key === 'power' && caps.power && typeof value === 'boolean') {
    return { domain: 'water_heater', service: value ? 'turn_on' : 'turn_off', data: {} };
  }
  if (key === 'temperature' && caps.temperature && within(value, caps.min, caps.max)) {
    const steps = (value - caps.min) / caps.step;
    if (Math.abs(steps - Math.round(steps)) < 1e-6) {
      return { domain: 'water_heater', service: 'set_temperature', data: { temperature: value } };
    }
  }
  return null;
}
