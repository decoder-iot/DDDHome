import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DRUMS, LAUNDRY_SOURCES, forbiddenLaundryPowerIds, laundryBindingsOf, laundryDisplayKey,
  laundryPowerIds, laundrySourceHint, laundrySourceRank, laundrySpec, laundryView,
  validateLaundryBindings,
} from '../js/domain/bindings/laundry-bindings.js';

const bindings = {
  'upper.power': 'switch.midea_dc_power',
  'upper.startPause': 'switch.midea_dc_start',
  'upper.status': 'sensor.midea_dc_status',
  'upper.progress': 'sensor.midea_dc_progress',
  'upper.remainingTime': 'sensor.midea_dc_remain',
  'upper.errorCode': 'sensor.midea_dc_error',
  'upper.program': 'select.midea_dc_program',
  'upper.temperature': 'select.midea_dc_temp',
  'upper.spin': 'select.midea_dc_spin',
  'upper.rinse': 'select.midea_dc_rinse',
  'upper.detergent': 'select.midea_dc_detergent',
  'upper.intensity': 'select.midea_dc_intensity',
  'upper.childLock': 'switch.midea_dc_lock',
  'upper.door': 'binary_sensor.midea_dc_door',
  'upper.waterConsumption': 'sensor.aclan_dc_water',
  'upper.powerConsumption': 'sensor.aclan_dc_power',
  'upper.drumWaterTemp': 'sensor.cloud_dc_temp',
  'upper.detergentStock': 'sensor.cloud_dc_stock',
  'upper.monthlyConsumption': 'sensor.cloud_dc_month',
  'upper.yearlyConsumption': 'sensor.cloud_dc_year',
  'lower.power': 'switch.midea_db_power',
  'lower.startPause': 'switch.midea_db_start',
  'lower.status': 'sensor.midea_db_status',
  'lower.progress': 'sensor.midea_db_progress',
  'lower.remainingTime': 'sensor.midea_db_remain',
  'lower.errorCode': 'sensor.midea_db_error',
  'lower.program': 'select.midea_db_program',
  'lower.temperature': 'select.midea_db_temp',
  'lower.spin': 'select.midea_db_spin',
  'lower.rinse': 'select.midea_db_rinse',
  'lower.detergent': 'select.midea_db_detergent',
  'lower.intensity': 'select.midea_db_intensity',
  'lower.childLock': 'lock.midea_db_lock',
  'lower.door': 'binary_sensor.midea_db_door',
  'lower.waterConsumption': 'sensor.aclan_db_water',
  'lower.powerConsumption': 'sensor.aclan_db_power',
  'lower.drumWaterTemp': 'sensor.cloud_db_temp',
  'lower.detergentStock': 'sensor.cloud_db_stock',
  'lower.monthlyConsumption': 'sensor.cloud_db_month',
  'lower.yearlyConsumption': 'sensor.cloud_db_year',
};
const washer = { id: 'laundry', type: 'washerDryerWhite', x: 0, z: 0, metricBindings: { ...bindings } };

test('three laundry models share a 40-role drum contract with strict domain checks', () => {
  for (const type of ['washerWhite', 'dryerWhite', 'washerDryerWhite']) {
    const spec = laundrySpec(type);
    assert.equal(spec.id, type.replace(/White$/, ''));
    assert.equal(spec.roles.length, 40);
    assert.deepEqual(spec.drums, [...DRUMS]);
    assert.equal(spec.roles.filter(r => r.drum === 'upper').length, 20);
    assert.equal(spec.roles.filter(r => r.drum === 'lower').length, 20);
  }
  assert.equal(laundrySpec('sofaWhite'), null);
  assert.deepEqual(laundryBindingsOf(washer), bindings);
  validateLaundryBindings(washer);
  validateLaundryBindings({ ...washer, metricBindings: undefined, batchControl: false });

  const invalid = [
    ['upper.unknown', 'switch.x'], ['middle.power', 'switch.x'], ['upper.power', 'sensor.x'],
    ['upper.program', 'switch.x'], ['upper.status', 'switch.x'], ['upper.door', 'light.x'],
    ['upper.power', 'switch.'], ['upper.power', 'switch.X-1'], ['upper.errorCode', 'light.a'],
    ['lower.childLock', 'climate.x'], ['lower.waterConsumption', 'input_boolean.x'],
  ];
  for (const [key, id] of invalid) {
    const bad = { ...washer, metricBindings: { ...bindings, [key]: id } };
    assert.throws(() => validateLaundryBindings(bad), RangeError, `${key} -> ${id}`);
    assert.equal(laundryBindingsOf(bad)[key], undefined);
  }
  assert.throws(() => validateLaundryBindings({ ...washer, metricBindings: {
    ...bindings, 'upper.power': 'switch.midea_db_power', // duplicate with lower.power
  } }), RangeError);
  assert.throws(() => validateLaundryBindings({ ...washer, metricBindings: null }), RangeError);
  assert.throws(() => validateLaundryBindings({ ...washer, metricBindings: [] }), RangeError);
  assert.throws(() => validateLaundryBindings({ ...washer, batchControl: 'true' }), RangeError);
  assert.throws(() => validateLaundryBindings({ ...washer, batchControl: 1 }), RangeError);
  assert.deepEqual(laundryBindingsOf({ ...washer, metricBindings: { 'upper.power': 'switch.bad-' } }), {});
});

test('batch control stays off by default and only exposes explicitly enabled power entities', () => {
  assert.deepEqual(laundryPowerIds(washer), []);
  assert.deepEqual(forbiddenLaundryPowerIds(washer), ['switch.midea_dc_power', 'switch.midea_db_power']);
  assert.deepEqual(laundryPowerIds({ ...washer, batchControl: false }), []);
  assert.deepEqual(laundryPowerIds({ ...washer, batchControl: true }),
    ['switch.midea_dc_power', 'switch.midea_db_power']);
  assert.deepEqual(forbiddenLaundryPowerIds({ ...washer, batchControl: true }), []);

  const single = { ...washer, batchControl: true, metricBindings: {
    'lower.power': 'input_boolean.db_power', 'upper.status': 'sensor.dc_status',
  } };
  assert.deepEqual(laundryPowerIds(single), ['input_boolean.db_power']);
  assert.deepEqual(forbiddenLaundryPowerIds({ ...washer, batchControl: undefined, metricBindings: {
    'lower.power': 'input_boolean.db_power',
  } }), ['input_boolean.db_power']);
  assert.deepEqual(laundryPowerIds({ ...washer, batchControl: true, metricBindings: {
    'upper.power': 'sensor.dc_power',
  } }), []);
});

test('laundry view keeps drums isolated, maps readings and never mutates saved furniture', () => {
  const states = new Map([
    ['switch.midea_dc_power', { state: 'on' }],
    ['sensor.midea_dc_status', { state: 'washing' }],
    ['sensor.midea_dc_progress', { state: '38', attributes: { unit_of_measurement: '%' } }],
    ['sensor.midea_dc_remain', { state: '25', attributes: { unit_of_measurement: 'min' } }],
    ['sensor.midea_dc_error', { state: '0' }],
    ['binary_sensor.midea_dc_door', { state: 'off' }],
    ['sensor.aclan_dc_water', { state: '12.5', attributes: { unit_of_measurement: 'L' } }],
    ['sensor.aclan_dc_power', { state: '0.8', attributes: { unit_of_measurement: 'kWh' } }],
    ['sensor.cloud_dc_temp', { state: '32', attributes: { unit_of_measurement: '℃' } }],
    ['sensor.cloud_dc_stock', { state: '60', attributes: { unit_of_measurement: '%' } }],
    ['sensor.cloud_dc_month', { state: '4200', attributes: { unit_of_measurement: 'L' } }],
    ['switch.midea_db_power', { state: 'on' }],
    ['sensor.midea_db_status', { state: 'drying' }],
    ['sensor.midea_db_error', { state: 'E3' }],
    ['binary_sensor.midea_db_door', { state: 'on' }],
    ['select.midea_db_program', { state: 'cotton', attributes: { options: ['cotton', 'quick'] } }],
  ]);
  const ha = { ready: true, status: 'connected', getState: id => states.get(id) };
  const before = JSON.stringify(washer);
  const view = laundryView(washer, ha);
  assert.equal(JSON.stringify(washer), before);
  assert.equal(view.spec.id, 'washerDryer');
  assert.equal(view.bound, true);
  assert.equal(view.on, true);
  assert.equal(view.summary, '故障 · E3');
  assert.deepEqual(DRUMS, ['upper', 'lower']);

  const row = drum => key => view.drums[drum].rows.find(r => r.shortKey === key);
  assert.equal(row('upper')('status').text, '洗涤中');
  assert.equal(row('upper')('progress').text, '38 %');
  assert.equal(row('upper')('remainingTime').text, '25 分钟');
  assert.equal(row('upper')('errorCode').text, '正常');
  assert.equal(row('upper')('errorCode').active, false);
  assert.equal(row('upper')('door').text, '已关闭');
  assert.equal(row('upper')('waterConsumption').text, '12.5 L');
  assert.equal(row('upper')('powerConsumption').text, '0.8 kWh');
  assert.equal(row('upper')('drumWaterTemp').text, '32 ℃');
  assert.equal(row('upper')('detergentStock').text, '60 %');
  assert.equal(row('upper')('monthlyConsumption').text, '4200 L');
  assert.equal(view.drums.upper.summary, '洗涤中');
  assert.equal(view.drums.upper.sourceHint, '混合来源');

  assert.equal(row('lower')('status').text, '烘干中');
  assert.equal(row('lower')('errorCode').text, '故障 · E3');
  assert.equal(row('lower')('errorCode').active, true);
  assert.equal(row('lower')('door').text, '已打开');
  assert.equal(row('lower')('program').text, 'cotton');
  assert.equal(view.drums.lower.summary, '故障 · E3');

  assert.equal(view.rows.length, 40);
  assert.equal(view.sourceHint, '混合来源');
  assert.equal(laundrySourceRank(washer), 0);
  assert.equal(laundryDisplayKey(washer), laundryDisplayKey({ ...washer, batchControl: true }));
  assert.notEqual(laundryDisplayKey(washer), laundryDisplayKey({ ...washer, metricBindings: {
    'lower.power': 'switch.other',
  } }));
});

test('source hints rank local writable before local read-only and cloud read-only', () => {
  const local = { type: 'washerDryerWhite', metricBindings: { 'lower.power': 'switch.a', 'lower.program': 'select.b' } };
  const localRead = { type: 'washerDryerWhite', metricBindings: { 'lower.waterConsumption': 'sensor.w' } };
  const cloud = { type: 'washerDryerWhite', metricBindings: { 'lower.door': 'binary_sensor.d', 'upper.drumWaterTemp': 'sensor.t' } };
  const empty = { type: 'washerDryerWhite', metricBindings: {} };
  assert.deepEqual(LAUNDRY_SOURCES, {
    localWritable: '本地可写', localReadOnly: '本地只读', cloudReadOnly: '云直读',
  });
  assert.equal(laundrySourceHint(local), '本地可写');
  assert.equal(laundrySourceHint(localRead), '本地只读');
  assert.equal(laundrySourceHint(cloud), '云直读');
  assert.equal(laundrySourceHint(empty), '未绑定');
  assert.ok(laundrySourceRank(local) < laundrySourceRank(localRead));
  assert.ok(laundrySourceRank(localRead) < laundrySourceRank(cloud));
  assert.equal(laundrySourceRank(empty), Infinity);
  assert.equal(laundrySourceHint({ type: 'sofaWhite', metricBindings: {} }), null);
});

test('offline and unbound laundry reports degrade safely', () => {
  const states = new Map([['switch.midea_dc_power', { state: 'on' }]]);
  const online = { ready: true, status: 'connected', getState: id => states.get(id) };
  const partial = laundryView({ ...washer, metricBindings: { 'upper.power': 'switch.midea_dc_power' } }, online);
  assert.equal(partial.drums.upper.summary, '已开启');
  assert.equal(partial.drums.upper.on, true);
  assert.equal(partial.drums.lower.summary, '未绑定');
  assert.equal(partial.drums.lower.on, false);
  assert.equal(partial.summary, '已开启');
  assert.equal(laundryView(washer, { ready: true, status: 'connected',
    getState: () => ({ state: 'unavailable' }) }).drums.upper.summary, '不可用');
  const offline = { ready: false, status: 'disconnected', getState: () => undefined };
  const down = laundryView(washer, offline);
  assert.equal(down.summary, '离线');
  assert.equal(down.online, false);
  assert.equal(down.drums.upper.summary, '离线');
  assert.equal(laundryView(washer, { ready: true, status: 'connected',
    getState: () => ({ state: 'unavailable' }) }).summary, '不可用');
  assert.equal(laundryView({ type: 'sofaWhite' }, online), null);
});
