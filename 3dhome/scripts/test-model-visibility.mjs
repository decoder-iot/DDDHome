import assert from 'node:assert/strict';
import test from 'node:test';
import { modelDisplay, validateDevicePresentation } from '../js/domain/devices/device-presentation.js';
import { captureDeviceOrganization, restoreDeviceOrganization } from '../js/domain/devices/device-organization.js';
import { cloneFloorSnapshot } from '../js/domain/layout/floor-data.js';
import { lightProfile } from '../js/domain/devices/light-profile.js';

test('modelDisplay truth table keeps mesh, visibility and placeholder independent', () => {
  const visible = { type: 'light', modelId: 'ceiling-light-white' };
  const hidden = { ...visible, modelHidden: true };
  const free = { type: 'light', modelId: null };
  const freeFlag = { ...free, modelHidden: true };
  const cases = [
    [visible, true, false, true, false],
    [hidden, true, true, false, true],
    [free, false, false, false, true],
    [freeFlag, false, true, false, true],
    [{ type: 'switch', modelId: 'no-such-model' }, false, false, false, true],
    [{ type: 'light', modelId: 'no-such-model', modelHidden: true }, false, true, false, true],
  ];
  for (const [dev, hasMesh, isHidden, showsMesh, placeholder] of cases) {
    const display = modelDisplay(dev);
    assert.ok(Object.isFrozen(display));
    assert.deepEqual({ ...display }, { hasMesh, hidden: isHidden, showsMesh, placeholder });
  }
});

test('v5 validation accepts a boolean modelHidden on devices and rejects other values', () => {
  assert.doesNotThrow(() => validateDevicePresentation({ type: 'light', modelId: 'ceiling-light-white', modelHidden: true }));
  assert.doesNotThrow(() => validateDevicePresentation({ type: 'light', modelId: 'ceiling-light-white', modelHidden: false }));
  assert.throws(() => validateDevicePresentation({ type: 'light', modelId: 'ceiling-light-white', modelHidden: 'yes' }), RangeError);
  assert.throws(() => validateDevicePresentation({ type: 'light', modelId: 'ceiling-light-white', modelHidden: 1 }), RangeError);
});

test('organization snapshots and floor serialization preserve modelHidden through undo', () => {
  const state = {
    devices: [{ id: 'd1', type: 'light', modelId: 'light-strip-white', x: 1, y: 2.6, z: 0, modelHidden: true, on: true, brightness: 100 }],
    deviceCollections: [],
  };
  const before = captureDeviceOrganization(state);
  assert.equal(before.devices[0].modelHidden, true);

  // Mutate to visible, then undo by restoring the snapshot (same path as history).
  delete state.devices[0].modelHidden;
  restoreDeviceOrganization(state, before);
  assert.equal(state.devices[0].modelHidden, true);
  assert.equal(state.devices[0].on, true, 'runtime fields survive');

  // Redo to the visible snapshot removes the key again.
  const visible = captureDeviceOrganization(state);
  delete state.devices[0].modelHidden;
  const visibleSnapshot = captureDeviceOrganization(state);
  assert.equal(visibleSnapshot.devices[0].modelHidden, undefined);
  restoreDeviceOrganization(state, visibleSnapshot);
  assert.equal('modelHidden' in state.devices[0], false);
  restoreDeviceOrganization(state, visible);

  const snapshot = cloneFloorSnapshot({ id: 'f1', devices: [state.devices[0]] });
  assert.equal(snapshot.devices[0].modelHidden, true);
  assert.equal(JSON.parse(JSON.stringify(snapshot)).devices[0].modelHidden, true);
});

test('hiding a fixture leaves the light profile byte-for-byte identical', () => {
  const dev = { id: 'd1', type: 'light', modelId: 'light-strip-white', x: 1, y: 2.65, z: -1,
    scale: { x: 4, y: 1, z: 1 }, rotY: .5, on: true, brightness: 80, kelvin: 4000 };
  assert.deepEqual(lightProfile({ ...dev, modelHidden: true }), lightProfile(dev));
  const loop = { ...dev, modelId: 'loop-light-strip-white', scale: { x: 7.5, y: 5.4, z: 5.4 } };
  assert.deepEqual(lightProfile({ ...loop, modelHidden: true }), lightProfile(loop));
});
