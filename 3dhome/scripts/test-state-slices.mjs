import { test } from 'node:test';
import assert from 'node:assert/strict';
import { state } from '../js/core/state/state.js';
import { deviceState, deviceStore } from '../js/core/state/device-records.js';
import { editorState } from '../js/core/state/editor-state.js';
import { selectionState } from '../js/core/state/selection-state.js';
import { updateDevice, removeDevice, registerDeviceEffects } from '../js/core/state/device-state.js';
import { cloneFloorSnapshot } from '../js/domain/layout/floor-data.js';

test('legacy transactions and scoped state use the same records, not synchronized copies', () => {
  const records = [{ id: 'lamp', type: 'light', x: 1, y: 1, z: 2 }];
  state.devices = records;
  assert.equal(deviceState.devices, records);
  deviceStore.add({ id: 'copy' });
  assert.equal(state.devices[1], deviceStore.get('copy'));
  deviceStore.removeMany(new Set(['copy']));
  assert.equal(state.devices.length, 1);
  editorState.currentTool = 'wall';
  state.selectedDeviceId = 'lamp';
  assert.equal(state.currentTool, 'wall');
  assert.equal(selectionState.selectedDeviceId, 'lamp');
  const saved = cloneFloorSnapshot({ devices: state.devices });
  assert.notEqual(saved.devices, state.devices);
  assert.equal(saved.selectedDeviceId, undefined);
  assert.equal(saved.currentTool, undefined);
  assert.equal(saved.aiApplying, undefined);
});

test('state changes notify synchronously, save once, and clear stale selection', () => {
  const order = [];
  registerDeviceEffects(Object.fromEntries(['update','rebuild','zones','notify','save'].map(k => [k, () => order.push(k)])));
  deviceStore.replace([{ id: 'a', on: false }]);
  selectionState.selectedDeviceId = 'a';
  updateDevice('a', { on: true }, { save: false });
  assert.equal(state.devices[0].on, true);
  assert.deepEqual(order.splice(0), ['update','zones','notify']);
  assert.equal(removeDevice('a').id, 'a');
  assert.equal(state.selectedDeviceId, null);
  assert.equal(removeDevice('a'), null);
  assert.deepEqual(order, ['rebuild','zones','notify','save']);
});
