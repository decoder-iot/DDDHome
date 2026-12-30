import assert from 'node:assert/strict';
import test from 'node:test';
import { kitchenBindingsOf, kitchenPowerId, kitchenView } from '../js/domain/bindings/kitchen-bindings.js';
import { cloneFloorSnapshot, furnitureBindingFields } from '../js/domain/layout/floor-data.js';
import { validateLayout } from '../js/domain/layout/layout-schema.js';

const oven = { id: 'oven', type: 'steamOvenWhite', x: 0, z: 0, metricBindings: {
  status: 'sensor.mode', remainingTime: 'sensor.remaining', door: 'binary_sensor.door', waterShortage: 'sensor.lack',
} };
const dish = { id: 'dish', type: 'dishwasherWhite', x: 1, z: 1,
  metricBindings: { status: 'sensor.washing', door: 'binary_sensor.door', power: 'switch.dish' } };
const layout = item => ({ version: 5, activeFloorId: 'f', floors: [{ id: 'f', furniture: [item] }] });

test('each role follows its domain; only the explicit dishwasher switch is writable', () => {
  for (const item of [oven, dish]) {
    validateLayout(layout(item));
    assert.deepEqual(kitchenBindingsOf(item), item.metricBindings);
  }
  for (const [item, role, invalid] of [
    [oven, 'status', 'switch.oven'], [oven, 'remainingTime', 'binary_sensor.active'],
    [oven, 'power', 'switch.oven'], [dish, 'power', 'sensor.power'], [dish, 'power', 'switch.'],
    [dish, 'status', 'switch.dish'], [dish, 'door', 'sensor.door'], [dish, 'power', 'light.dish'],
  ]) {
    const bad = { ...item, entityId: 'switch.fallback', metricBindings: { [role]: invalid } };
    assert.throws(() => validateLayout(layout(bad)), RangeError);
    assert.deepEqual(kitchenBindingsOf(bad), {});
    assert.equal(kitchenPowerId(bad), null);
  }
  const old = { ...dish, metricBindings: undefined, entityId: 'switch.legacy', feedbackDeviceId: 'plug' };
  assert.deepEqual(furnitureBindingFields(old), { entityId: null });
  const [copy] = cloneFloorSnapshot({ furniture: [{ ...dish, metricView: {}, kitchenView: {} }] }).furniture;
  assert.equal(copy.entityId, 'switch.dish');
  assert.ok(!('kitchenView' in copy || 'metricView' in copy));
  delete copy.metricBindings.power;
  assert.equal(kitchenPowerId(copy), null);
  assert.equal(kitchenPowerId(dish), 'switch.dish');
});

test('steam oven keeps the reported time and warns on low water without guessing missing readings', () => {
  const states = new Map();
  const ha = { ready: true, status: 'connected', getState: id => states.get(id) };
  const row = key => kitchenView(oven, ha).rows.find(r => r.key === key);
  assert.equal(row('door').text, '不可用');
  states.set('binary_sensor.door', { state: 'on' });
  states.set('sensor.mode', { state: 'steaming' });
  states.set('sensor.lack', { state: '1' });
  assert.equal(row('door').text, '已打开');
  assert.equal(row('status').text, '蒸制中');
  assert.equal(kitchenView(oven, ha).summary, '缺水');
  for (const [state, unit, text] of [['00:12:00', 'min', '00:12:00'], ['0', 'min', '0 分钟'],
    ['25', 's', '25 秒'], ['10', '', '10'], ['unknown', 'min', '不可用']]) {
    states.set('sensor.remaining', { state, attributes: { unit_of_measurement: unit } });
    assert.equal(row('remainingTime').text, text);
  }
  ha.ready = false;
  assert.equal(row('status').text, '离线');
  assert.equal(kitchenView({ ...oven, metricBindings: {} }, ha).summary, '未绑定');
});
