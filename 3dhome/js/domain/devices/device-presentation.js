import { WALL_H } from '../../core/constants.js';
import { SENSOR_ICON_KEYS } from '../../core/glyph-paths.js';

import { DEVICE_MODELS, DEVICE_MODEL_Y_BOUNDS, deviceModel } from './registry.js';
import { LIGHT_SHAPES, LOOP_OPEN_SIDES } from './light-profile.js';
import { poseBasis } from '../pose.js';
import { laundrySpec, validateLaundryBindings } from '../bindings/laundry-bindings.js';
export { DEVICE_MODELS, DEVICE_MODEL_Y_BOUNDS, deviceModel, isWaterHeater } from './registry.js';

// Remove arithmetic noise (e.g. 2.4 - .275 * 1.8) without rounding a
// scaled model's physical mounting limits to the nearest centimetre.
export const installationMetres = value => Number(value.toFixed(12));

const positiveScale = value => Number.isFinite(value) && value > 0 ? value : 1;

/**
 * World-space vertical extent of a model around its placement origin, in
 * metres: `below` hangs under the origin, `above` rises over it. Yaw-only
 * fixtures reduce to their local Y bounds times scale.y. Models that declare a
 * local `span` (strips) are measured as a box under the full 3-D pose, with
 * `fixedY` keeping the 6 cm cross-section independent of scale.y.
 */
export function deviceVerticalExtent(device) {
  const model = deviceModel(device.modelId);
  const bounds = DEVICE_MODEL_Y_BOUNDS[model?.id] || [0, 0];
  const span = model?.span;
  const sx = positiveScale(device.scale?.x), sy = positiveScale(device.scale?.y), sz = positiveScale(device.scale?.z);
  const yScale = span?.fixedY ? 1 : sy;
  const xs = span ? [-span.x * sx, span.x * sx] : [0, 0];
  const ys = [bounds[0] * yScale, bounds[1] * yScale];
  const zs = span ? [-span.z * sz, span.z * sz] : [0, 0];
  const basis = poseBasis(device.rotX, device.rotY, device.rotZ);
  let low = 0, high = 0;
  for (const x of xs) for (const y of ys) for (const z of zs) {
    const worldY = basis.x[1] * x + basis.y[1] * y + basis.z[1] * z;
    if (worldY < low) low = worldY;
    if (worldY > high) high = worldY;
  }
  return { below: Math.max(0, -low), above: Math.max(0, high) };
}

export function deviceInstallationRange(device, floorHeight = WALL_H) {
  const { below, above } = deviceVerticalExtent(device);
  return { min: installationMetres(below), max: installationMetres(floorHeight - above) };
}

// Use the same installation planes as the inspector. Float32 mesh bounds can
// cross a flush floor or ceiling by ~1e-10 m, yielding a false zero scale limit.
// Fixed-thickness models ignore scale.y, so it has no limit to enforce.
export function deviceScaleYLimit(modelId, y, floorHeight = WALL_H) {
  const model = deviceModel(modelId);
  if (model?.span?.fixedY) return Infinity;
  const [bottom, top] = DEVICE_MODEL_Y_BOUNDS[model?.id] || [0, 0];
  return Math.min(bottom < 0 ? y / -bottom : Infinity, top > 0 ? (floorHeight - y) / top : Infinity);
}

export const deviceCategory = device => device.type === 'light' ? 'lighting'
  : ['sensor', 'binary_sensor'].includes(device.type) ? 'sensors' : device.type === 'cover' ? 'furnish'
    : device.type === 'scene' ? 'scenes' : 'appliances';
// Sensor and binary-sensor bindings share the same shells. Do not accept category
// names such as "lighting" as entity types when validating imported layouts.
export function deviceModelCompatible(device, model) {
  return !!model && (model.type === device.type ||
    (model.category === 'sensors' && ['sensor', 'binary_sensor'].includes(device.type)));
}
/** Pure fixture facts: whether a model has geometry and whether it is hidden. */
export function hasFixtureMesh(modelId) {
  const model = deviceModel(modelId);
  return !!model && model.mesh !== false;
}

/**
 * Fixture visibility is independent of light physics: lightProfile never reads
 * modelHidden, so hiding a fixture changes only what the editor draws.
 */
export function modelDisplay(dev) {
  const hasMesh = hasFixtureMesh(dev?.modelId);
  const hidden = dev?.modelHidden === true;
  return Object.freeze({
    hasMesh, hidden,
    showsMesh: hasMesh && !hidden,
    placeholder: !hasMesh || hidden,
  });
}

export function compatibleDeviceModels(device) { return DEVICE_MODELS.filter(model => deviceModelCompatible(device, model)); }
/** Shape-based groups for the inspector's model dropdown (lights only). */
export function deviceModelSelectGroups(device) {
  const models = compatibleDeviceModels(device);
  if (device?.type !== 'light') return [{ label: null, models }];
  const bucket = model => model.lightShape === 'point' ? 'point' : 'strip';
  return [['point', '灯具（点光源）'], ['strip', '灯带（线 / 矩形 / 圆形）']]
    .map(([key, label]) => ({ label, models: models.filter(model => bucket(model) === key) }))
    .filter(group => group.models.length);
}
export function labelSettings(value) {
  return { visible: value?.visible !== false, showName: value?.showName !== false, showState: value?.showState !== false,
    offsetY: Number.isFinite(value?.offsetY) ? Math.max(0, Math.min(5, value.offsetY)) : .3,
    ...(value?.useModelHeight === true && { useModelHeight: true }) };
}
export function normalizeDevicePresentation(device) {
  const model = deviceModel(device.modelId);
  // Reading an existing layout must not migrate its saved ID. Optional 3D tilt
  // angles stay omitted when zero/junk so existing layouts do not gain keys.
  const normalized = { ...device, modelId: deviceModelCompatible(device, model) ? device.modelId : null,
    rotY: Number.isFinite(device.rotY) ? device.rotY : 0,
    scale: Object.fromEntries(['x', 'y', 'z'].map(axis => [axis, Number.isFinite(device.scale?.[axis]) && device.scale[axis] > 0 ? device.scale[axis] : 1])),
    label: labelSettings(device.label) };
  for (const axis of ['rotX', 'rotZ']) {
    if (axis in normalized && !Number.isFinite(normalized[axis])) delete normalized[axis];
  }
  // `light` is the sparse override object; an explicit null means "no overrides".
  if (normalized.light === null) delete normalized.light;
  return normalized;
}
export function templateHeight(template, floorHeight) {
  const height = Number.isFinite(floorHeight) ? floorHeight : WALL_H;
  const model = deviceModel(template?.modelId);
  const range = deviceInstallationRange(template || {}, height);
  return Math.max(range.min, Math.min(range.max, model?.mount === 'ceiling' ? height - .05 : model?.height ?? 1.2));
}
// A relay drives a lamp's power without changing its model or lighting layer.
export const isRelayLight = device => device?.type === 'light' && device.entityId?.startsWith('switch.');

export function deviceBindingDomains(device) {
  const model = deviceModel(device.modelId);
  if (model?.domains && model.type === device.type) return model.domains;
  if (device.type === 'light') return ['light', 'switch'];
  if (['sensor', 'binary_sensor'].includes(device.type)) return ['sensor', 'binary_sensor'];
  return ({ switch: ['switch', 'input_boolean'], cover: ['cover'], fan: ['fan'], climate: ['climate'],
    media_player: ['media_player'], vacuum: ['vacuum'], scene: ['scene', 'script'], camera: ['camera'] })[device.type] || [];
}
export const DEVICE_TYPE_NAMES = { light: '灯光', sensor: '传感器', binary_sensor: '二元传感器', switch: '开关', cover: '窗帘', fan: '风扇', climate: '恒温器', media_player: '影音设备', vacuum: '扫地机器人', scene: '场景', camera: '摄像头' };
export const HVAC_MODE_NAMES = { off: '关闭', cool: '制冷', heat: '制热', auto: '自动', dry: '除湿', fan_only: '送风', heat_cool: '自动冷热' };
export function isFloorHeater(device, modes, friendlyName) {
  const name = [device.name, device.entityId, friendlyName].join(' ');
  if (/空调|空調|air[ _-]?con|\bac\b|[._-]ac(?:_|$)/i.test(name)) return false;
  return /地暖|地热|地板采暖|(?:under)?floor[ _-]?heat/i.test(name)
    || (Array.isArray(modes) && modes.includes('heat') && modes.every(mode => mode === 'off' || mode === 'heat'));
}

// HA reports the selected mode and what the unit is actually doing separately.
const activeHvacActions = new Map([['cooling', 'cool'], ['heating', 'heat'], ['drying', 'dry'], ['fan', 'fan_only']]);
export function climateActivity(mode, action) {
  if (!mode || ['off', 'unknown', 'unavailable'].includes(mode)) return null;
  if (!action) return mode;
  return activeHvacActions.get(action) || null;
}
export const DEVICE_TYPE_ICONS = { light: '☀', sensor: '°', binary_sensor: '◉', switch: '⏻', cover: '▥', fan: '✣', climate: '❄', media_player: '♪', vacuum: '◍', scene: '▷', camera: '⦿' };

/** Optional v5 presentation fields are validated without changing the wire format. */
export function validateDevicePresentation(item) {
  if (item.modelId != null) {
    const model = deviceModel(item.modelId);
    if (!model) throw new RangeError('未知的设备模型');
    if (!deviceModelCompatible(item, model)) throw new RangeError('设备模型与类型不兼容');
  }
  if (item.rotY !== undefined && !Number.isFinite(item.rotY)) throw new RangeError('设备旋转必须为有效数字');
  if (item.rotX !== undefined && !Number.isFinite(item.rotX)) throw new RangeError('设备前后倾必须为有效数字');
  if (item.rotZ !== undefined && !Number.isFinite(item.rotZ)) throw new RangeError('设备左右倾必须为有效数字');
  if (item.metricBindings !== undefined && laundrySpec(item.type)) {
    validateLaundryBindings(item);
  } else if (item.metricBindings !== undefined) {
    // Optional per-role entity map for multi-metric models (electricity, gas,
    // air quality). Unknown roles are ignored at runtime, so a model switch
    // or a hand-edited file must not brick the whole import.
    if (!item.metricBindings || typeof item.metricBindings !== 'object' || Array.isArray(item.metricBindings)) {
      throw new RangeError('计量绑定设置无效');
    }
    for (const [role, entityId] of Object.entries(item.metricBindings)) {
      if (!/^[a-z][A-Za-z0-9_]*$/.test(role)) throw new RangeError('计量绑定角色无效');
      if (entityId != null && (typeof entityId !== 'string' || !/^[a-z\d_]+\.[^\s]+$/i.test(entityId))) {
        throw new RangeError('计量绑定实体必须是合法的实体 ID');
      }
    }
  }
  if (item.scale !== undefined && (!item.scale || ['x', 'y', 'z'].some(axis => !Number.isFinite(item.scale[axis]) || item.scale[axis] <= 0))) throw new RangeError('设备缩放必须为正数');
  if (item.modelHidden !== undefined && typeof item.modelHidden !== 'boolean') throw new RangeError('模型显示设置无效');
  if (item.sensorIcon !== undefined) {
    // Optional custom glyph for sensors; unknown keys fall back to defaults at
    // runtime, but imports reject junk early.
    if (typeof item.sensorIcon !== 'string' || !SENSOR_ICON_KEYS.has(item.sensorIcon)) {
      throw new RangeError('传感器图标无效');
    }
  }
  if (item.label !== undefined) {
    if (!item.label || typeof item.label !== 'object' || Array.isArray(item.label)) throw new RangeError('标签设置无效');
    for (const key of ['visible', 'showName', 'showState', 'useModelHeight']) if (item.label[key] !== undefined && typeof item.label[key] !== 'boolean') throw new RangeError('标签开关必须为布尔值');
    if (item.label.offsetY !== undefined && (!Number.isFinite(item.label.offsetY) || item.label.offsetY < 0 || item.label.offsetY > 5)) throw new RangeError('标签间距必须为 0～5 米');
  }
  if (item.light != null) validateLightOverrides(item.light);
}

// Sparse optional overrides for a lamp's source contract (stage 3). Derived
// values never live here: only the fields the user overrides are stored.
const LIGHT_OVERRIDE_KEYS = new Set(['shape', 'size', 'beam', 'offsetY', 'yaw', 'radius', 'openSide']);
const LIGHT_SIZE_KEYS = new Set(['length', 'w', 'd', 'r']);
export function validateLightOverrides(light) {
  if (!light || typeof light !== 'object' || Array.isArray(light)) throw new RangeError('光源覆盖设置无效');
  for (const key of Object.keys(light)) if (!LIGHT_OVERRIDE_KEYS.has(key)) throw new RangeError('光源覆盖字段无效');
  if (light.shape !== undefined && !LIGHT_SHAPES.includes(light.shape)) throw new RangeError('光源形态无效');
  if (light.size !== undefined) {
    if (!light.size || typeof light.size !== 'object' || Array.isArray(light.size)) throw new RangeError('光源尺寸覆盖无效');
    for (const [key, value] of Object.entries(light.size)) {
      if (!LIGHT_SIZE_KEYS.has(key) || !Number.isFinite(value) || value <= 0) throw new RangeError('光源尺寸必须为正数');
    }
  }
  // Beam aim comes from the fixture's 3D pose and emitting-face normal; only
  // the cone width and the loop sweep are stored. A legacy `pitch` key from
  // lab saves is ignored.
  if (light.beam !== undefined && light.beam !== null) {
    if (!light.beam || typeof light.beam !== 'object' || Array.isArray(light.beam)
        || !Number.isFinite(light.beam.angle) || light.beam.angle <= 0 || light.beam.angle > 180) {
      throw new RangeError('光束角必须为 1～180 度');
    }
    if (light.beam.sweep !== undefined && (!Number.isFinite(light.beam.sweep) || light.beam.sweep < -85 || light.beam.sweep > 85)) {
      throw new RangeError('光束收放必须为 -85～85 度');
    }
  }
  if (light.radius !== undefined && (!Number.isFinite(light.radius) || light.radius < 0)) throw new RangeError('圆角半径必须为非负数');
  if (light.openSide !== undefined && !LOOP_OPEN_SIDES.includes(light.openSide)) throw new RangeError('取消一边设置无效');
  if (light.offsetY !== undefined && (!Number.isFinite(light.offsetY) || light.offsetY < -5 || light.offsetY > 5)) throw new RangeError('光源高度偏移必须为 -5～5 米');
  if (light.yaw !== undefined && !Number.isFinite(light.yaw)) throw new RangeError('光源转角必须为有效数字');
}
