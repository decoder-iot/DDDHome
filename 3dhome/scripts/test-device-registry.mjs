import test from 'node:test';
import assert from 'node:assert/strict';
import { DEVICE_MODELS, createRegistry, deviceModel } from '../js/domain/devices/registry.js';
import { whiteDevices } from '../js/devices/registry.js';
import { deviceViews } from '../js/devices/views.js';

test('each canonical device has one geometry and thumbnail, each old ID resolves to its group', () => {
  const fixtures = DEVICE_MODELS.filter(m => m.mesh !== false);
  assert.equal(whiteDevices.size, fixtures.length);
  assert.deepEqual(new Set(Object.keys(deviceViews)), new Set(DEVICE_MODELS.map(m => m.groupId)));
  for (const m of DEVICE_MODELS) {
    assert.equal(deviceModel(m.groupId), m);
    if (m.mesh === false) assert.equal(whiteDevices.get(m.id), undefined, m.id);
    else assert.equal(typeof whiteDevices.get(m.id), 'function', m.id);
    assert.ok(deviceViews[m.groupId].thumbnail && m.detail, m.id);
    assert.ok(Object.isFrozen(m) && Object.isFrozen(m.bounds));
    if (m.family === 'water-heater') {
      assert.equal(m.batchControl, false);
      assert.ok(deviceViews[m.groupId].art && deviceViews[m.groupId].glyph);
    }
  }
  assert.equal(deviceModel('pendant-light-oak'), deviceModel('pendant-light-white'));
  assert.equal(deviceModel('temperature-sensor-oak'), deviceModel('temperature-sensor-white'));
  assert.equal(deviceModel('unknown'), null);
});

test('registry rejects duplicate names in the ID namespace and invalid mount bounds', () => {
  const lamp = { id: 'lamp', type: 'light', name: '灯', category: 'lighting', detail: '测试', bounds: [0, .2] };
  assert.throws(() => createRegistry([lamp, lamp]), /duplicate/);
  assert.throws(() => createRegistry([lamp, { ...lamp, id: 'other', aliases: ['lamp-white'] }]), /duplicate/);
  assert.throws(() => createRegistry([{ ...lamp, bounds: [.3, 0] }]), /Invalid/);
});
