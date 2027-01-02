import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3 } from 'three';
import { deviceModel, deviceBindingDomains, DEVICE_TYPE_NAMES } from '../js/domain/devices/device-presentation.js';
import { allowsBatchControl } from '../js/domain/devices/registry.js';
import { whiteDevices } from '../js/devices/registry.js';
import { deviceViews } from '../js/devices/views.js';
import { deviceCapabilities, extraService } from '../js/domain/devices/device-capabilities.js';
import { METRIC_DEVICE_SPECS, metricSpecFor, metricBindingsOf, refreshMetricDevice } from '../js/domain/devices/metric-device.js';
import { applyHaStateToDevice, deviceTypeFromEntity } from '../js/integrations/home-assistant/device-sync.js';
import { createHaloRing, paintHaloRing } from '../js/renderer/effects/speaker-halo.js';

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
    assert.equal(deviceTypeFromEntity(spec.domain + '.demo'), spec.type);
  }
});

test('media_player and vacuum map HA state to shared rails without mutating playback lifecycle', () => {
  const tv = applyHaStateToDevice({ type: 'media_player', modelId: 'monitor-tv-white' },
    { entity_id: 'media_player.tv', state: 'playing', attributes: { volume_level: .42, is_volume_muted: false } });
  assert.equal(tv.on, true);
  assert.equal(tv.stateText, 'playing');
  assert.equal(tv.brightness, 42);
  assert.equal(tv.muted, false);

  const vacuum = applyHaStateToDevice({ type: 'vacuum', modelId: 'robot-vacuum-white' },
    { entity_id: 'vacuum.robot', state: 'cleaning', attributes: { fan_speed: 60, battery_level: 88 } });
  assert.equal(vacuum.on, true);
  assert.equal(vacuum.stateText, 'cleaning');
  assert.equal(vacuum.brightness, 60);
  assert.equal(vacuum.unit, '%');

  const docked = applyHaStateToDevice({ type: 'vacuum', modelId: 'robot-vacuum-white' },
    { entity_id: 'vacuum.robot', state: 'docked', attributes: { battery_level: 100 } });
  assert.equal(docked.on, false);
  assert.equal(docked.brightness, 0);
});

test('capabilities emit only whitelisted HA services for media players and vacuums', () => {
  const speaker = { type: 'media_player', modelId: 'smart-speaker-white', entityId: 'media_player.speaker' };
  const playing = { entity_id: 'media_player.speaker', state: 'playing', attributes: { supported_features: 4 | 8 | 128 | 256 } };
  const caps = deviceCapabilities(speaker, playing);
  assert.equal(caps.power, true);
  assert.equal(caps.brightness, true);
  assert.equal(caps.mute, true);
  assert.equal(caps.readOnly, false);
  assert.deepEqual(extraService(speaker, playing, 'brightness', 35),
    { domain: 'media_player', service: 'volume_set', data: { volume_level: .35 } });
  assert.deepEqual(extraService(speaker, playing, 'mute', true),
    { domain: 'media_player', service: 'volume_mute', data: { is_volume_muted: true } });
  assert.deepEqual(extraService(speaker, playing, 'power', false),
    { domain: 'media_player', service: 'turn_off', data: {} });
  assert.equal(extraService(speaker, playing, 'returnHome', true), null);

  const robot = { type: 'vacuum', modelId: 'robot-vacuum-white', entityId: 'vacuum.robot' };
  const live = { entity_id: 'vacuum.robot', state: 'docked', attributes: {
    supported_features: 1 | 2 | 4 | 8 | 16 | 256, fan_speed_list: ['安静', '标准', '强力'] } };
  const vcaps = deviceCapabilities(robot, live);
  assert.equal(vcaps.power, true);
  assert.equal(vcaps.brightness, true);
  assert.equal(vcaps.vacuumActions.returnHome, true);
  assert.equal(vcaps.vacuumActions.locate, true);
  assert.deepEqual(extraService(robot, live, 'power', true), { domain: 'vacuum', service: 'start', data: {} });
  assert.deepEqual(extraService(robot, live, 'power', false), { domain: 'vacuum', service: 'pause', data: {} });
  assert.deepEqual(extraService(robot, live, 'returnHome', true), { domain: 'vacuum', service: 'return_to_base', data: {} });
  assert.deepEqual(extraService(robot, live, 'locate', true), { domain: 'vacuum', service: 'locate', data: {} });
  assert.deepEqual(extraService(robot, live, 'brightness', 90),
    { domain: 'vacuum', service: 'set_fan_speed', data: { fan_speed: '强力' } });
  assert.equal(extraService(robot, live, 'mute', true), null);
});

test('auxiliary bindings keep classic entity ownership and drive the speaker halo', () => {
  assert.equal(metricSpecFor({ modelId: 'robot-vacuum-white' }), METRIC_DEVICE_SPECS['robot-vacuum']);
  assert.equal(metricSpecFor({ modelId: 'smart-speaker-white' }), METRIC_DEVICE_SPECS['smart-speaker']);
  assert.equal(metricSpecFor({ modelId: 'monitor-tv-white' }), METRIC_DEVICE_SPECS['monitor-tv']);
  const speaker = { type: 'media_player', modelId: 'smart-speaker-white', entityId: 'media_player.speaker',
    metricBindings: { lightEffect: 'switch.halo', wake: 'button.wake', bogus: 'sensor.ignored' } };
  assert.deepEqual(metricBindingsOf(speaker), { lightEffect: 'switch.halo', wake: 'button.wake' });
  assert.equal(refreshMetricDevice(speaker, () => ({ state: 'on', attributes: {} })), true);
  assert.equal(speaker.haUnavailable, undefined, 'auxiliary metrics never overwrite HA availability');
  const halo = createHaloRing();
  paintHaloRing(halo, .25, .8);
  assert.equal(halo.name, 'speaker-halo');
  assert.ok(halo.material.opacity > 0 && halo.material.opacity <= 1);
  halo.geometry.dispose();
  halo.material.dispose();
});
