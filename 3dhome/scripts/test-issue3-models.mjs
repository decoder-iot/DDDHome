import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3 } from 'three';
import { deviceModel, deviceBindingDomains, DEVICE_TYPE_NAMES } from '../js/domain/devices/device-presentation.js';
import { allowsBatchControl } from '../js/domain/devices/registry.js';
import { whiteDevices } from '../js/devices/registry.js';
import { deviceViews } from '../js/devices/views.js';

const expected = {
  'monitor-tv': { type: 'media_player', domain: 'media_player', bounds: [0, .64], height: .75 },
  'smart-speaker': { type: 'media_player', domain: 'media_player', bounds: [0, .32], height: .75 },
  'robot-vacuum': { type: 'vacuum', domain: 'vacuum', bounds: [0, .115], height: 0 },
};

test('three Issue #3 white models register with exact bounds, artwork and batch protection', () => {
  for (const [groupId, spec] of Object.entries(expected)) {
    const model = deviceModel(groupId + '-white');
    assert.ok(model, groupId);
    assert.equal(model.groupId, groupId);
    assert.equal(model.type, spec.type);
    assert.equal(model.category, 'appliances');
    assert.equal(model.mount, 'floor');
    assert.equal(model.height, spec.height);
    assert.deepEqual([...model.bounds], spec.bounds);
    assert.deepEqual([...model.domains], [spec.domain]);
    assert.equal(allowsBatchControl({ modelId: model.id }), false, groupId + ' must not join batch power');
    assert.ok(DEVICE_TYPE_NAMES[spec.type], spec.type);
    const build = whiteDevices.get(model.id);
    assert.equal(typeof build, 'function', model.id);
    const root = build();
    const meshes = root.getObjectsByProperty('isMesh', true);
    assert.ok(meshes.length >= 2 && meshes.length <= 8, groupId);
    assert.equal(meshes.filter(m => m.material.transparent).length, 0, groupId);
    const box = new Box3().setFromObject(root, true);
    assert.ok(Math.abs(box.min.y - spec.bounds[0]) < .001, groupId + ' min');
    assert.ok(Math.abs(box.max.y - spec.bounds[1]) < .001, groupId + ' max');
    assert.ok(deviceViews[groupId]?.thumbnail && deviceViews[groupId]?.glyph && deviceViews[groupId]?.art, groupId);
    assert.equal(deviceBindingDomains({ type: spec.type })[0], spec.domain);
  }
});
