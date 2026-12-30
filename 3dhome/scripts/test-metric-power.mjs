import assert from 'node:assert/strict';
import test from 'node:test';
import { primaryEntityId } from '../js/domain/devices/metric-device.js';
import { canControlDevice, deviceCapabilities } from '../js/domain/devices/device-capabilities.js';
import { applyHaEventToDevices, getHaDeviceStateVersion, syncDevicesFromHa } from '../js/integrations/home-assistant/ha-client.js';
import { uniqueByEntity } from '../js/domain/devices/home-logic.js';
import { devicePreviewLayer } from '../js/domain/devices/device-organization.js';

const purifier = metricBindings => ({ type: 'switch', modelId: 'water-purifier-white', metricBindings });
const ha = { ready: true, status: 'connected', getState: entity_id => entity_id && ({
  entity_id, state: entity_id === 'sensor.tds' ? '17' : 'off', attributes: {},
}) };

test('only an explicit power switch permits generic purifier writes', () => {
  for (const roles of [{}, { wash: 'switch.wash' }, { heating: 'switch.heat' }, { outTds: 'sensor.tds' },
    { power: 'sensor.tds', wash: 'switch.wash' }]) {
    const device = purifier(roles);
    assert.equal(primaryEntityId(device), null);
    for (const stale of [null, 'switch.wash', 'switch.heat', 'sensor.tds']) {
      device.entityId = stale;
      assert.equal(deviceCapabilities(device).power, false);
      assert.equal(canControlDevice(device, ha), false);
      syncDevicesFromHa([device], ha);
      assert.equal(device.entityId, null);
    }
  }
});

test('water readings cannot change the physical power or invalidate write rollback', () => {
  const device = purifier({ power: 'switch.main', outTds: 'sensor.tds', heating: 'switch.heat' });
  syncDevicesFromHa([device], ha);
  assert.equal(device.entityId, 'switch.main');
  assert.ok(canControlDevice(device, ha) && deviceCapabilities(device).power);
  const version = getHaDeviceStateVersion(device);
  for (const id of ['sensor.tds', 'switch.heat']) {
    applyHaEventToDevices([device], id, ha.getState(id), ha.getState);
    assert.equal(device.on, false);
    assert.equal(getHaDeviceStateVersion(device), version);
  }
  assert.equal(device.metricView.primary.text, '17 ppm');
});

test('shared models appear once per preview tab, once in the floor total', () => {
  const fan = { type: 'fan', entityId: 'fan.example', layerId: 'devices' };
  const exhaust = { ...fan, modelId: 'exhaust-fan-white' };
  for (const devices of [[fan, exhaust, fan], [exhaust, fan, exhaust]]) {
    assert.equal(uniqueByEntity(devices).length, 1);
    assert.deepEqual(uniqueByEntity(devices, devicePreviewLayer).map(devicePreviewLayer).sort(), ['devices', 'env']);
  }
});
