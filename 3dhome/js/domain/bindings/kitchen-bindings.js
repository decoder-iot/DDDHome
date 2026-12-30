import { furnitureBaseType } from '../furniture/defaults.js';

const status = { key: 'status', label: '工作状态', domains: ['sensor'] };
const kitchens = new Map([
  ['steamOven', { id: 'steamOven', name: '蒸烤箱', roles: [
    status,
    { key: 'door', label: '炉门', domains: ['binary_sensor', 'sensor'] },
    { key: 'remainingTime', label: '剩余时间', domains: ['sensor'] },
    { key: 'waterShortage', label: '缺水提醒', domains: ['binary_sensor', 'sensor'] },
  ] }],
  ['dishwasher', { id: 'dishwasher', name: '洗碗机', roles: [
    { key: 'power', label: '电源', domains: ['switch'] },
    status,
    { key: 'door', label: '门是否开启', domains: ['binary_sensor'] },
  ] }],
]);

export const kitchenSpec = type => kitchens.get(furnitureBaseType(type)) || null;

function accepts(role, id) {
  return typeof id === 'string' && /^[a-z_]+\.[a-z0-9_]+$/.test(id) && role.domains.includes(id.split('.')[0]);
}

export function validateKitchenBindings(item) {
  const spec = kitchenSpec(item.type), bindings = item.metricBindings;
  if (!spec || bindings === undefined) return;
  if (!bindings || typeof bindings !== 'object' || Array.isArray(bindings)) throw new RangeError('厨电绑定格式无效');
  for (const [key, id] of Object.entries(bindings)) {
    const role = spec.roles.find(r => r.key === key);
    if (!role || !accepts(role, id)) throw new RangeError(spec.name + '的实体类型不匹配：' + (role?.label || key));
  }
}

export function kitchenBindingsOf(data) {
  const spec = kitchenSpec(data?.type), bindings = data?.metricBindings;
  const result = {};
  if (spec && bindings) {
    for (const role of spec.roles) {
      if (accepts(role, bindings[role.key])) result[role.key] = bindings[role.key];
    }
  }
  return result;
}

// A separate switch tile can share the dishwasher's power but cannot show
// its other readings. Collapse only appliances sharing the same set of roles.
export function kitchenDisplayKey(data) {
  const spec = kitchenSpec(data.type);
  if (!spec) return data.entityId;
  const roles = kitchenBindingsOf(data);
  return Object.keys(roles).length ? spec.id + ':' + JSON.stringify(roles) : null;
}

// No fallback to a status/door reading, legacy entityId, or indicator source.
export function kitchenPowerId(data) {
  if (kitchenSpec(data?.type)?.id !== 'dishwasher') return null;
  const id = data.metricBindings?.power;
  return typeof id === 'string' && /^switch\.[a-z0-9_]+$/.test(id) ? id : null;
}

const statusNames = new Map(Object.entries({
  idle: '空闲', standby: '待机', on: '已开启', off: '已关闭', running: '运行中', working: '工作中',
  washing: '洗涤中', rinsing: '漂洗中', drying: '烘干中', heating: '加热中', preheating: '预热中',
  steaming: '蒸制中', baking: '烘烤中', cooking: '烹饪中', paused: '已暂停', pause: '已暂停',
  finished: '已完成', completed: '已完成', done: '已完成', error: '故障', fault: '故障',
}));
const units = new Map(Object.entries({
  s: '秒', sec: '秒', second: '秒', seconds: '秒', min: '分钟', minute: '分钟', minutes: '分钟',
  h: '小时', hour: '小时', hours: '小时',
}));

function describe(key, value, raw, attributes) {
  if (key === 'power') return [value === 'on' ? '已开启' : '已关闭', value === 'on'];
  if (key === 'door') {
    if (['on', 'open', 'opened', 'true', '1', '开', '开启', '已打开'].includes(value)) return ['已打开', true];
    if (['off', 'closed', 'close', 'false', '0', '关', '关闭', '已关闭'].includes(value)) return ['已关闭', false];
  }
  if (key === 'waterShortage') {
    if (['on', 'true', '1', 'low', 'empty', 'water_shortage', '缺水', '水量不足'].includes(value)) return ['缺水', true];
    if (['off', 'false', '0', 'ok', 'normal', 'full', '正常', '不缺水'].includes(value)) return ['正常', false];
  }
  if (key === 'remainingTime') {
    const unit = String(attributes?.unit_of_measurement || '').trim();
    // Keep duration strings (e.g. 00:25:00) and zero values as reported.
    return [unit && Number.isFinite(Number(raw)) ? raw + ' ' + (units.get(unit.toLowerCase()) || unit) : raw, false];
  }
  if (key === 'status') {
    const text = statusNames.get(value) || raw;
    return [text, /中$/.test(text)];
  }
  return [raw, false];
}

// Computed from the live HA cache only. Never put the rows on saved furniture.
export function kitchenView(data, ha) {
  const spec = kitchenSpec(data?.type);
  if (!spec) return null;
  const bindings = kitchenBindingsOf(data);
  const connected = ha?.status === 'connected' && ha.ready;
  const rows = spec.roles.map(({ key, label }) => {
    const entityId = bindings[key] || null;
    const entity = entityId && connected && ha.getState(entityId);
    const raw = String(entity?.state ?? '').trim();
    const value = raw.toLowerCase();
    const available = !!entity && !['', 'unavailable', 'unknown', 'none', 'null'].includes(value) &&
      (key !== 'power' || value === 'on' || value === 'off');
    const [text, active] = available ? describe(key, value, raw, entity.attributes)
      : [!entityId ? '未绑定' : !connected ? '离线' : '不可用', false];
    return { key, label, entityId, text, available, active };
  });
  const bound = rows.some(row => row.entityId);
  const online = rows.some(row => row.available);
  const warning = rows.find(row => row.key === 'waterShortage' && row.active);
  const work = rows.find(row => row.key === 'status' && row.available);
  const power = rows.find(row => row.key === 'power' && row.available);
  const fallback = rows.find(row => row.available);
  const summary = (warning || work || power)?.text ||
    (fallback ? fallback.label + ' · ' + fallback.text : !bound ? '未绑定' : !connected ? '离线' : '不可用');
  return { spec, rows, bound, online, on: power?.active ?? work?.active ?? false, summary };
}
