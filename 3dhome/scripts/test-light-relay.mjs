import assert from 'node:assert/strict';
import test from 'node:test';
import { HomeAssistantClient, applyHaEventToDevices, syncDevicesFromHa } from '../js/integrations/home-assistant/ha-client.js';
import { deviceBindingDomains } from '../js/domain/devices/device-presentation.js';
import { canControlDevice, deviceCapabilities } from '../js/domain/devices/device-capabilities.js';
import { collectionFields } from '../js/domain/collections/collection-controls.js';
import { applySceneToDevices, buildLightingLabelItems, computeQuickStats, executeSceneWrites } from '../js/domain/devices/home-logic.js';

const id = 'switch.study';
const relay = { entity_id: id, state: 'on', attributes: {
  friendly_name: '书房通断器', supported_features: 31, supported_color_modes: ['color_temp', 'rgb'],
  brightness: 20, effect_list: ['pulse'],
} };
const lamp = () => ({ type: 'light', entityId: id, name: '书房灯', layerId: 'lighting',
  modelId: 'ceiling-light-white', brightness: 0, on: false, kelvin: 4100 });

test('relay-backed lights keep the lamp model and only have power controls', () => {
  const ha = new HomeAssistantClient();
  ha.ready = true;
  ha.status = 'connected';
  ha.states.set(id, relay);
  const dev = lamp();
  assert.deepEqual(deviceBindingDomains(dev), ['light', 'switch']);
  syncDevicesFromHa([dev], ha);
  assert.equal(dev.type, 'light');
  assert.equal(dev.layerId, 'lighting');
  assert.equal(dev.modelId, 'ceiling-light-white');
  assert.equal(dev.brightness, 100);
  assert.equal(buildLightingLabelItems([dev])[0].value, '开');
  const caps = deviceCapabilities(dev, relay);
  assert.ok(canControlDevice(dev, ha) && caps.power);
  assert.deepEqual(caps.colorModes, ['onoff']);
  assert.deepEqual(caps.effects, []);
  assert.ok(!caps.brightness && !caps.kelvin && !caps.color);
  assert.equal(collectionFields([dev], ha).size, 0);
  assert.deepEqual(computeQuickStats([{ type: 'switch', entityId: id, on: true }, dev]),
    { lightsOn: 1, deviceCount: 1 });
  applyHaEventToDevices([dev], id, { ...relay, state: 'off' });
  assert.equal(dev.on, false);
  assert.equal(dev.brightness, 0);
  for (const state of ['unavailable', 'unknown', 'none']) {
    ha.states.set(id, { ...relay, state });
    assert.equal(canControlDevice(dev, ha), false);
  }
});

test('scene writes a shared relay only once and never sends dimming or color to switch', async () => {
  const ha = new HomeAssistantClient();
  const calls = [];
  ha.send = async message => calls.push(message);
  const lamps = [lamp(), lamp()];
  for (const [mode, on] of [['reading', true], ['away', false]]) {
    applySceneToDevices(lamps, mode);
    assert.ok(lamps.every(d => d.on === on && d.brightness === (on ? 100 : 0) && d.kelvin === 4100));
    await executeSceneWrites(lamps, d => ha.setLight(d.entityId, { on: d.on }));
  }
  await assert.rejects(ha.setLight(id, { on: true, brightness: 40 }), /只支持开关/);
  await assert.rejects(ha.setLight(id, { kelvin: 3200 }), /只支持开关/);
  assert.deepEqual(calls, ['turn_on', 'turn_off'].map(service => ({
    type: 'call_service', domain: 'switch', service, service_data: {}, target: { entity_id: id },
  })));
});
