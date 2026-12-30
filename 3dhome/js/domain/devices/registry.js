// Shared by SQLite validation and the browser. Only definition modules cross this boundary.
import { lights } from '../../devices/lighting/definition.js';
import { sensors, environmentSensors } from '../../devices/sensors/definition.js';
import { ceilingAppliances, appliances } from '../../devices/appliances/definition.js';
import { waterHeaters } from '../../devices/appliances/water-heater/definition.js';

export function createRegistry(definitions) {
  const byId = new Map();
  const models = definitions.map(({ id: groupId, modelId, name: groupName, aliases = [], bounds, domains, ...spec }) => {
    const id = modelId ?? groupId + '-white';
    if (!groupId || !groupName || !spec.type || !spec.category || !spec.detail ||
        bounds?.length !== 2 || !bounds.every(Number.isFinite) || bounds[1] <= bounds[0])
      throw new Error('Invalid device definition: ' + id);
    const model = { ...spec, id, groupId, groupName, name: '基础白模' + groupName, variant: '基础白模',
      cardTitle: spec.useModelTitle ? groupName : undefined,
      bounds: Object.freeze([...bounds]), domains: domains && Object.freeze([...domains]) };
    if (model.type === 'light') {
      const [min, max] = bounds;
      model.lightDrop = spec.lightY != null ? -spec.lightY : .025 - (spec.mount === 'ceiling' ? min : max);
    }
    for (const key of [id, groupId, ...aliases]) {
      if (!key || byId.has(key)) throw new Error('Missing or duplicate device ID: ' + key);
      byId.set(key, model);
    }
    return Object.freeze(model);
  });
  return {
    models: Object.freeze(models),
    lookup: id => byId.get(id) ?? null,
    bounds: Object.freeze(Object.fromEntries(models.map(model => [model.id, model.bounds]))),
  };
}

// Keep the existing picker order. Aliases never appear as extra catalog entries.
const registry = createRegistry([
  ...lights, ...sensors, ...ceilingAppliances, ...waterHeaters, ...appliances, ...environmentSensors,
]);
export const DEVICE_MODELS = registry.models;
export const DEVICE_MODEL_Y_BOUNDS = registry.bounds;
export const deviceModel = registry.lookup;
export const isWaterHeater = device => deviceModel(device?.modelId)?.family === 'water-heater';
export const allowsBatchControl = device => deviceModel(device?.modelId)?.batchControl !== false;
