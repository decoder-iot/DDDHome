import { furnitureBaseType } from '../furniture/defaults.js';

export const DRUMS = Object.freeze(['upper', 'lower']);
export const DRUM_LABELS = Object.freeze({ upper: '上筒', lower: '下筒' });
export const LAUNDRY_SOURCES = Object.freeze({
  localWritable: '本地可写',
  localReadOnly: '本地只读',
  cloudReadOnly: '云直读',
});
const sourceRank = { localWritable: 0, localReadOnly: 1, cloudReadOnly: 2 };

const role = (key, label, domains, source, writable = false) =>
  Object.freeze({ key, label, domains: Object.freeze([...domains]), source, writable });

const drumRoles = [
  role('power', '电源', ['switch', 'input_boolean'], 'localWritable', true),
  role('startPause', '启动/暂停', ['switch', 'input_boolean'], 'localWritable', true),
  role('status', '工作状态', ['sensor', 'binary_sensor'], 'localWritable'),
  role('progress', '进度', ['sensor'], 'localWritable'),
  role('remainingTime', '剩余时间', ['sensor'], 'localWritable'),
  role('errorCode', '故障代码', ['sensor', 'binary_sensor'], 'cloudReadOnly'),
  role('program', '程序', ['select'], 'localWritable', true),
  role('temperature', '温度', ['select', 'sensor'], 'localWritable', true),
  role('spin', '转速', ['select', 'sensor'], 'localWritable', true),
  role('rinse', '漂洗', ['select', 'sensor'], 'localWritable', true),
  role('detergent', '智投洗涤剂', ['select', 'sensor'], 'localWritable', true),
  role('intensity', '烘干强度', ['select', 'sensor'], 'localWritable', true),
  role('childLock', '童锁', ['switch', 'input_boolean', 'lock'], 'localWritable', true),
  role('door', '筒门', ['binary_sensor', 'sensor'], 'cloudReadOnly'),
  role('waterConsumption', '用水量', ['sensor'], 'localReadOnly'),
  role('powerConsumption', '用电量', ['sensor'], 'localReadOnly'),
  // 云侧补读：桶内水温、洗衣液存量、月/年水电
  role('drumWaterTemp', '桶内水温', ['sensor'], 'cloudReadOnly'),
  role('detergentStock', '洗衣液存量', ['sensor'], 'cloudReadOnly'),
  role('monthlyConsumption', '本月水电', ['sensor'], 'cloudReadOnly'),
  role('yearlyConsumption', '本年水电', ['sensor'], 'cloudReadOnly'),
];

const rolesFor = drum => Object.freeze(drumRoles.map(item => Object.freeze({
  ...item,
  key: drum + '.' + item.key,
  shortKey: item.key,
  drum,
  fullLabel: DRUM_LABELS[drum] + ' · ' + item.label,
})));

const laundryNames = new Map(Object.entries({
  washer: '洗衣机', dryer: '烘干机', washerDryer: '洗烘分体机（叠放）',
}));
const laundries = new Map([...laundryNames].map(([id, name]) => [id, Object.freeze({
  id, name, drums: DRUMS,
  roles: Object.freeze([...rolesFor('upper'), ...rolesFor('lower')]),
})]));

export const laundrySpec = type => laundries.get(furnitureBaseType(type)) || null;
export const laundryRole = (type, key) => laundrySpec(type)?.roles.find(r => r.key === key) || null;

function accepts(roleInfo, id) {
  return typeof id === 'string' && /^[a-z_]+\.[a-z0-9_]+$/.test(id) &&
    roleInfo.domains.includes(id.split('.')[0]);
}

export function validateLaundryBindings(item) {
  const spec = laundrySpec(item?.type), bindings = item?.metricBindings;
  if (!spec || bindings === undefined) return;
  if (!bindings || typeof bindings !== 'object' || Array.isArray(bindings)) {
    throw new RangeError('洗衣设备绑定格式无效');
  }
  if (item.batchControl !== undefined && typeof item.batchControl !== 'boolean') {
    throw new RangeError('批控开关格式无效');
  }
  const seen = new Set();
  for (const [key, id] of Object.entries(bindings)) {
    const info = spec.roles.find(r => r.key === key);
    if (!info || !accepts(info, id)) {
      throw new RangeError(spec.name + '的实体类型不匹配：' + (info?.fullLabel || key));
    }
    if (seen.has(id)) throw new RangeError(spec.name + '的实体重复绑定：' + id);
    seen.add(id);
  }
}

export function laundryBindingsOf(data) {
  const spec = laundrySpec(data?.type), bindings = data?.metricBindings;
  const result = {};
  if (!spec || !bindings || typeof bindings !== 'object' || Array.isArray(bindings)) return result;
  const seen = new Set();
  for (const info of spec.roles) {
    const id = bindings[info.key];
    if (accepts(info, id) && !seen.has(id)) {
      result[info.key] = id;
      seen.add(id);
    }
  }
  return result;
}

const powerDomains = ['switch', 'input_boolean'];
function boundPowers(data) {
  const bindings = laundryBindingsOf(data);
  return DRUMS.map(drum => ({ drum, id: bindings[drum + '.power'] || null }))
    .filter(entry => entry.id && powerDomains.includes(entry.id.split('.')[0]));
}

// Only explicitly enabled records may contribute their bound power to batch control.
export function laundryPowerIds(data) {
  if (data?.batchControl !== true || !laundrySpec(data?.type)) return [];
  return boundPowers(data).map(entry => entry.id);
}

// Disabled records protect every bound power entity on the entire floor, so a
// standalone switch tile cannot bypass the protection by sharing the entity.
export function forbiddenLaundryPowerIds(data) {
  if (!laundrySpec(data?.type) || data?.batchControl === true) return [];
  return boundPowers(data).map(entry => entry.id);
}

export function laundryDisplayKey(data) {
  const spec = laundrySpec(data?.type);
  if (!spec) return null;
  const roles = laundryBindingsOf(data);
  return Object.keys(roles).length ? spec.id + ':' + JSON.stringify(roles) : null;
}

export function sourceOf(roleInfo, id) {
  const domain = typeof id === 'string' ? id.split('.')[0] : null;
  if (!roleInfo || !domain || !roleInfo.domains.includes(domain)) return null;
  if (roleInfo.source === 'cloudReadOnly') return 'cloudReadOnly';
  if (roleInfo.source === 'localReadOnly') return 'localReadOnly';
  return roleInfo.writable && domain !== 'lock' ? 'localWritable' : 'localReadOnly';
}

export function laundrySourceHint(data) {
  const spec = laundrySpec(data?.type);
  if (!spec) return null;
  const bindings = laundryBindingsOf(data);
  const sources = new Set();
  for (const info of spec.roles) {
    const from = sourceOf(info, bindings[info.key]);
    if (from) sources.add(from);
  }
  if (!sources.size) return '未绑定';
  if (sources.size > 1) return '混合来源';
  return LAUNDRY_SOURCES[[...sources][0]];
}

export function laundrySourceRank(data) {
  const spec = laundrySpec(data?.type);
  if (!spec) return Infinity;
  const bindings = laundryBindingsOf(data);
  const ranks = spec.roles.map(info => sourceRank[sourceOf(info, bindings[info.key])])
    .filter(Number.isFinite);
  return ranks.length ? Math.min(...ranks) : Infinity;
}

const statusNames = new Map(Object.entries({
  idle: '空闲', standby: '待机', on: '已开启', off: '已关闭', running: '运行中', working: '工作中',
  washing: '洗涤中', rinsing: '漂洗中', spinning: '脱水中', drying: '烘干中', heating: '加热中',
  dehumidifying: '除湿中', refreshing: '清新中', sterilizing: '除菌中', preheating: '预热中',
  paused: '已暂停', pause: '已暂停', finished: '已完成', completed: '已完成', done: '已完成',
  error: '故障', fault: '故障',
}));
const units = new Map(Object.entries({
  s: '秒', sec: '秒', second: '秒', seconds: '秒', min: '分钟', minute: '分钟', minutes: '分钟',
  h: '小时', hour: '小时', hours: '小时', l: 'L', liter: 'L', liters: 'L',
  kwh: 'kWh', 'kw·h': 'kWh', '℃': '℃', '%': '%',
}));

function describe(info, value, raw, attributes) {
  const key = info.shortKey;
  if (key === 'power' || key === 'startPause') {
    if (value === 'on' || value === 'true' || value === '1') return ['已开启', true];
    if (value === 'off' || value === 'false' || value === '0') return ['已关闭', false];
    if (key === 'startPause' && (value === 'running' || value === 'paused')) {
      return [value === 'running' ? '运行中' : '已暂停', value === 'running'];
    }
    return null;
  }
  if (key === 'childLock') {
    if (['on', 'true', '1', 'locked', '开启', '已锁定'].includes(value)) return ['已锁定', true];
    if (['off', 'false', '0', 'unlocked', '关闭', '未锁定'].includes(value)) return ['未锁定', false];
    return null;
  }
  if (key === 'door') {
    if (['on', 'open', 'opened', 'true', '1', '开', '开启', '已打开'].includes(value)) return ['已打开', true];
    if (['off', 'closed', 'close', 'false', '0', '关', '关闭', '已关闭'].includes(value)) return ['已关闭', false];
    return null;
  }
  if (key === 'errorCode') {
    if (['', '0', '00', 'none', 'null', 'normal', 'ok', 'off', 'false', '正常', '无故障'].includes(value)) {
      return ['正常', false];
    }
    return ['故障 · ' + raw, true];
  }
  if (key === 'status') {
    const text = statusNames.get(value) || raw;
    return [text, /中$/.test(text)];
  }
  if (key === 'progress') {
    const unit = String(attributes?.unit_of_measurement || '').trim();
    return [unit === '%' && Number.isFinite(Number(raw)) ? raw + ' %' : raw, false];
  }
  if (key === 'remainingTime') {
    const unit = String(attributes?.unit_of_measurement || '').trim().toLowerCase();
    return [unit && Number.isFinite(Number(raw)) ? raw + ' ' + (units.get(unit) || unit) : raw, false];
  }
  const numeric = ['waterConsumption', 'powerConsumption', 'drumWaterTemp', 'detergentStock',
    'monthlyConsumption', 'yearlyConsumption'];
  if (numeric.includes(key)) {
    const unit = String(attributes?.unit_of_measurement || '').trim().toLowerCase();
    return [unit && Number.isFinite(Number(raw)) ? raw + ' ' + (units.get(unit) || unit) : raw, false];
  }
  return [raw, false];
}

function summarize(rows, bound, connected) {
  const warning = rows.find(row => row.key.endsWith('.errorCode') && row.active);
  const work = rows.find(row => row.key.endsWith('.status') && row.available);
  const power = rows.find(row => row.key.endsWith('.power') && row.available);
  const fallback = rows.find(row => row.available);
  return (warning || work || power)?.text ||
    (fallback ? fallback.label + ' · ' + fallback.text : !bound ? '未绑定' : !connected ? '离线' : '不可用');
}

// Computed from the live HA cache only. Never write these rows onto saved furniture.
export function laundryView(data, ha) {
  const spec = laundrySpec(data?.type);
  if (!spec) return null;
  const bindings = laundryBindingsOf(data);
  const connected = ha?.status === 'connected' && ha.ready;
  const rows = spec.roles.map(info => {
    const entityId = bindings[info.key] || null;
    const entity = entityId && connected && ha.getState(entityId);
    const raw = String(entity?.state ?? '').trim();
    const value = raw.toLowerCase();
    const available = !!entity && !['', 'unavailable', 'unknown', 'none', 'null'].includes(value) &&
      (info.shortKey !== 'power' || value === 'on' || value === 'off');
    const described = available ? describe(info, value, raw, entity.attributes) : null;
    const [text, active] = described || [!entityId ? '未绑定' : !connected ? '离线' : '不可用', false];
    return {
      key: info.key, shortKey: info.shortKey, drum: info.drum,
      label: info.label, fullLabel: info.fullLabel,
      domains: info.domains, writable: info.writable,
      source: sourceOf(info, entityId),
      entityId, text, available: available && !!described, active,
    };
  });
  const drums = {};
  for (const drum of DRUMS) {
    const drumRows = rows.filter(row => row.drum === drum);
    const bound = drumRows.some(row => row.entityId);
    const power = drumRows.find(row => row.shortKey === 'power' && row.available);
    const status = drumRows.find(row => row.shortKey === 'status' && row.available);
    const drumSources = new Set(drumRows.map(row => row.source).filter(Boolean));
    drums[drum] = {
      key: drum, label: DRUM_LABELS[drum], rows: drumRows, bound,
      online: drumRows.some(row => row.available),
      on: power?.active ?? status?.active ?? false,
      summary: summarize(drumRows, bound, connected),
      sourceHint: !drumSources.size ? '未绑定' : drumSources.size > 1 ? '混合来源'
        : LAUNDRY_SOURCES[[...drumSources][0]],
    };
  }
  const bound = rows.some(row => row.entityId);
  const power = rows.some(row => row.shortKey === 'power' && row.available);
  const status = rows.some(row => row.shortKey === 'status' && row.available);
  return {
    spec, rows, drums, bound,
    online: rows.some(row => row.available),
    on: power || status,
    summary: summarize(rows, bound, connected),
    sourceHint: laundrySourceHint(data),
  };
}
