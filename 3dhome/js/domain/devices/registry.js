// Shared by SQLite validation and the browser. Only definition modules cross this boundary.
import { lights } from '../../devices/lighting/definition.js';
import { sensors, environmentSensors } from '../../devices/sensors/definition.js';
import { ceilingAppliances, appliances } from '../../devices/appliances/definition.js';
import { waterHeaters } from '../../devices/appliances/water-heater/definition.js';
import { mediaAppliances } from '../../devices/appliances/media/definition.js';

// Compile the model-level source contract. Definitions written before the
// preset existed (lightShape / lightY) still resolve through the same legacy
// fallback so external layouts keep the exact same drop. Mesh-less presets
// (pure-light sources) emit straight from the placement height plus an
// optional offset instead of hanging a drop below a white shell.
function compileFace(raw) {
  if (!Array.isArray(raw) || raw.length !== 3 || !raw.every(Number.isFinite)) {
    return Object.freeze([0, -1, 0]);
  }
  const length = Math.hypot(raw[0], raw[1], raw[2]);
  return length > 1e-9
    ? Object.freeze([raw[0] / length, raw[1] / length, raw[2] / length])
    : Object.freeze([0, -1, 0]);
}

function compileLight(spec, bounds) {
  if (spec.type !== 'light') return null;
  const [min, max] = bounds;
  const preset = spec.light ?? {};
  const shape = preset.shape ?? spec.lightShape ?? 'point';
  const power = preset.power ?? 1;
  const beam = preset.beam ? Object.freeze({ ...preset.beam }) : null;
  const size = preset.size ? Object.freeze({ ...preset.size }) : null;
  // Emitting-face normal in fixture-local coordinates (default straight down).
  const face = compileFace(preset.face);
  if (spec.mesh === false) {
    return Object.freeze({ form: preset.form ?? 'none', shape,
      origin: Object.freeze({ offset: preset.origin?.offset ?? 0 }), face, power, beam,
      ...(size && { size }) });
  }
  const drop = preset.origin?.drop ?? (spec.lightY != null ? -spec.lightY : .025 - (spec.mount === 'ceiling' ? min : max));
  return Object.freeze({ form: preset.form ?? 'none', shape, origin: Object.freeze({ drop }), face, power, beam,
    ...(size && { size }) });
}

export function createRegistry(definitions) {
  const byId = new Map();
  const models = definitions.map(({ id: groupId, modelId, name: groupName, aliases = [], bounds, domains, ...spec }) => {
    const id = modelId ?? groupId + '-white';
    if (!groupId || !groupName || !spec.type || !spec.category || !spec.detail ||
        bounds?.length !== 2 || !bounds.every(Number.isFinite) || bounds[1] <= bounds[0])
      throw new Error('Invalid device definition: ' + id);
    const light = compileLight(spec, bounds);
    // Pure-light presets declare `mesh: false`; the others are white fixtures.
    const mesh = spec.mesh !== false;
    const model = { ...spec, id, groupId, groupName, name: mesh ? '基础白模' + groupName : groupName,
      variant: mesh ? '基础白模' : '纯光效',
      cardTitle: spec.useModelTitle ? groupName : undefined,
      mesh,
      bounds: Object.freeze([...bounds]), domains: domains && Object.freeze([...domains]),
      ...(spec.span && { span: Object.freeze({ ...spec.span }) }),
      ...(light && { light, lightDrop: light.origin.drop, lightShape: light.shape }) };
    for (const key of new Set([id, groupId, ...aliases])) {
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
  ...lights, ...sensors, ...ceilingAppliances, ...waterHeaters, ...appliances, ...mediaAppliances, ...environmentSensors,
]);
export const DEVICE_MODELS = registry.models;
export const DEVICE_MODEL_Y_BOUNDS = registry.bounds;
export const deviceModel = registry.lookup;
export const isWaterHeater = device => deviceModel(device?.modelId)?.family === 'water-heater';
export const allowsBatchControl = device => deviceModel(device?.modelId)?.batchControl !== false;
