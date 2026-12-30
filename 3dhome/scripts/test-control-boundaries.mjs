import assert from 'node:assert/strict';
import test from 'node:test';
import { lightSource } from '../js/domain/devices/light-source.js';
import { collectionAdjustment, collectionFields } from '../js/domain/collections/collection-controls.js';
import { sendDeviceCommand } from '../js/integrations/home-assistant/device-commands.js';

test('light output does not require a mesh or a light.* binding', () => {
  const plain = { type: 'light', modelId: null, entityId: 'switch.wall', x: 2, y: 2, z: 3, on: true, brightness: 100 };
  assert.deepEqual(lightSource(plain), { shape: 'point', x: 2, y: 2.35, z: 3, yaw: 0, length: 0, level: 1 });
  const line = { ...plain, modelId: 'light-strip-white', scale: { x: 4, y: 1, z: 1 }, rotY: .7 };
  assert.equal(lightSource(line).length, 4);
  assert.equal(lightSource(line).yaw, .7);
  assert.equal(lightSource({ ...plain, type: 'switch' }), null);
});

test('a shared percentage widget never authorizes a fan command on another domain', async () => {
  const fan = { type: 'fan', entityId: 'fan.study', brightness: 50 };
  const lamp = { type: 'light', entityId: 'switch.desk', on: true };
  const calls = [];
  const ha = { ready: true, status: 'connected',
    getState: entity_id => ({ entity_id, state: 'on', attributes: { supported_features: 49, percentage_step: 25 } }),
    callService: (...args) => calls.push(args) };
  const field = collectionFields([fan, lamp], ha).get('speed');
  assert.deepEqual(field.targets.map(item => item.dev), [fan]);
  assert.equal(collectionAdjustment({ dev: lamp, caps: { speed: true } }, 'speed', 40), null);
  const { patch, command } = collectionAdjustment(field.targets[0], 'speed', 40);
  await sendDeviceCommand(ha, fan, patch, command);
  assert.deepEqual(calls, [['fan', 'set_percentage', { percentage: 50 }, { entity_id: 'fan.study' }]]);
  await assert.rejects(sendDeviceCommand(ha, lamp, patch, 'speed'), /灯光/);
  await assert.rejects(sendDeviceCommand(ha, { ...lamp, type: 'switch' }, patch, 'speed'), /电源/);
  ha.ready = false;
  await assert.rejects(sendDeviceCommand(ha, fan, patch, command), /断开/);
  assert.equal(calls.length, 1);
});
