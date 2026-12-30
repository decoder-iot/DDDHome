/** Offline tests for the custom sensor icon field and glyph mapping. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { glyphs, SENSOR_ICON_CATALOG, SENSOR_ICON_KEYS } from '../js/core/glyph-paths.js';
import { defaultSensorIconKey, deviceGlyph, suggestSensorIcon } from '../js/ui/controls/device-glyphs.js';
import { validateDevicePresentation } from '../js/domain/devices/device-presentation.js';
import { captureDeviceOrganization, restoreDeviceOrganization } from '../js/domain/devices/device-organization.js';
import { cloneFloorSnapshot } from '../js/domain/layout/floor-data.js';

test('every catalog icon resolves to a real glyph path', () => {
  for (const section of SENSOR_ICON_CATALOG) {
    assert.ok(section.group);
    assert.ok(section.icons.length);
    for (const icon of section.icons) {
      assert.ok(glyphs[icon.key], icon.key + ' has a path');
      assert.ok(icon.name, icon.key + ' is named');
    }
  }
  // The air/water/light/sound/electricity families the picker promises.
  const keys = new Set(SENSOR_ICON_CATALOG.flatMap(section => section.icons.map(icon => icon.key)));
  for (const key of ['air', 'pm25', 'co2', 'water', 'flood', 'filter', 'brightness', 'noise',
    'electricity', 'power', 'battery', 'sensor', 'smoke', 'gas', 'motion', 'contact']) {
    assert.ok(keys.has(key), key + ' is selectable');
  }
});

test('an explicit sensorIcon overrides every default', () => {
  assert.equal(deviceGlyph({ type: 'sensor', sensorIcon: 'pm25', deviceClass: 'temperature' }), glyphs.pm25);
  assert.equal(deviceGlyph({ type: 'binary_sensor', sensorIcon: 'contact', deviceClass: 'moisture' }), glyphs.contact);
  // Other device types keep their dedicated artwork even with a stray field.
  assert.equal(deviceGlyph({ type: 'light', sensorIcon: 'co2' }), glyphs.light);
  assert.equal(deviceGlyph({ type: 'camera', modelId: 'camera-white', sensorIcon: 'co2' }), glyphs.camera);
});

test('suggestions follow device class, unit and name', () => {
  const cases = [
    [{ deviceClass: 'pm25' }, 'pm25'], [{ deviceClass: 'carbon_dioxide' }, 'co2'],
    [{ deviceClass: 'illuminance' }, 'brightness'], [{ deviceClass: 'noise' }, 'noise'],
    [{ deviceClass: 'battery' }, 'battery'], [{ deviceClass: 'power' }, 'power'],
    [{ deviceClass: 'energy' }, 'electricity'], [{ deviceClass: 'moisture' }, 'flood'],
    [{ deviceClass: 'temperature' }, 'sensor'], [{ deviceClass: 'humidity' }, 'humidity'],
    [{ deviceClass: 'smoke' }, 'smoke'], [{ deviceClass: 'gas' }, 'gas'],
    [{ deviceClass: 'motion' }, 'motion'], [{ deviceClass: 'door' }, 'contact'],
    [{ name: '厨房水表' }, 'water'], [{ name: '净水器 TDS' }, 'filter'],
    [{ name: '客厅空气质量' }, 'air'], [{ unit: 'ppm', name: '二氧化碳' }, 'co2'],
  ];
  for (const [device, key] of cases) assert.equal(suggestSensorIcon(device), key, JSON.stringify(device));
  assert.equal(suggestSensorIcon({ name: '随便' }), null);
  // Suggestions only steer sensors; lights and meters keep their own glyphs.
  assert.equal(deviceGlyph({ type: 'sensor', deviceClass: 'pm25' }), glyphs.pm25);
  assert.equal(deviceGlyph({ type: 'light', deviceClass: 'pm25' }), glyphs.light);
  assert.equal(deviceGlyph({ type: 'sensor', modelId: 'electricity-meter-white' }), glyphs.electricity);
});

test('combined thermo-hygrometers suggest the 温湿度 icon before humidity', () => {
  // The combination rule outranks the single-word humidity rule.
  assert.equal(suggestSensorIcon({ name: '温湿度传感器' }), 'sensor');
  assert.equal(suggestSensorIcon({ name: '主卧温湿度传感器' }), 'sensor');
  assert.equal(suggestSensorIcon({ name: '客厅温湿度' }), 'sensor');
  assert.equal(suggestSensorIcon({ name: 'Temperature and Humidity' }), 'sensor');
  assert.equal(suggestSensorIcon({ entityId: 'sensor.study_temperature_humidity' }), 'sensor');
  // Plain humidity and plain temperature keep their own icons.
  assert.equal(suggestSensorIcon({ name: '相对湿度传感器' }), 'humidity');
  assert.equal(suggestSensorIcon({ name: '湿度' }), 'humidity');
  assert.equal(suggestSensorIcon({ name: '卧室温度' }), 'sensor');
  // An explicit choice still overrides the combined suggestion.
  assert.equal(deviceGlyph({ type: 'sensor', name: '温湿度传感器', sensorIcon: 'humidity' }), glyphs.humidity);
  assert.equal(deviceGlyph({ type: 'sensor', name: '温湿度传感器' }), glyphs.sensor);
});

test('温湿度模型默认使用温湿度组合图标且不挤占专用模型默认图标', () => {
  assert.equal(defaultSensorIconKey({ modelId: 'temperature-sensor-white', name: '卧室温度' }), 'sensor');
  assert.equal(defaultSensorIconKey({ modelId: 'temperature-sensor-white', deviceClass: 'humidity' }), 'sensor');
  assert.equal(defaultSensorIconKey({ modelId: 'climate-sensor-white', deviceClass: 'temperature' }), 'sensor');
  assert.equal(deviceGlyph({ type: 'sensor', modelId: 'temperature-sensor-white', name: '卧室温度' }), glyphs.sensor);
  assert.equal(deviceGlyph({ type: 'sensor', modelId: 'temperature-sensor-oak', deviceClass: 'humidity' }), glyphs.sensor);
  assert.equal(deviceGlyph({ type: 'sensor', modelId: 'climate-sensor-white', unit: '%' }), glyphs.sensor);
  // An explicit pick still wins on the dedicated shells.
  assert.equal(deviceGlyph({ type: 'sensor', modelId: 'temperature-sensor-white', sensorIcon: 'humidity' }), glyphs.humidity);
  // Generic sensors without a hint fall through to the shared sensor glyph,
  // and utility models keep their own default glyphs.
  assert.equal(defaultSensorIconKey({ type: 'sensor', name: '未知传感器' }), null);
  assert.equal(deviceGlyph({ type: 'sensor', name: '未知传感器' }), glyphs.sensor);
  assert.equal(deviceGlyph({ type: 'sensor', modelId: 'gas-meter-white' }), glyphs.gas);
  assert.equal(deviceGlyph({ type: 'sensor', modelId: 'air-quality-monitor-white' }), glyphs.air);
  assert.equal(deviceGlyph({ type: 'switch', modelId: 'water-purifier-white' }), glyphs.water);
  // The shared sensor path combines a thermometer and a water drop.
  assert.match(glyphs.sensor, /M5 .*M17\.5/);
  assert.ok(SENSOR_ICON_CATALOG.some(section => section.icons.some(icon => icon.key === 'sensor' && icon.name === '温湿度')));
});

test('sensorIcon validates on import and stays optional', () => {
  validateDevicePresentation({ type: 'sensor', sensorIcon: 'flood' });
  validateDevicePresentation({ type: 'binary_sensor' });
  assert.throws(() => validateDevicePresentation({ type: 'sensor', sensorIcon: 'nope' }), /传感器图标无效/);
  assert.throws(() => validateDevicePresentation({ type: 'sensor', sensorIcon: 7 }), /传感器图标无效/);
});

test('sensorIcon joins undo history and floor snapshots', () => {
  const state = { devices: [{ id: 's1', type: 'sensor', name: '水质', sensorIcon: 'flood' }], deviceCollections: [] };
  const before = captureDeviceOrganization(state);
  assert.equal(before.devices[0].sensorIcon, 'flood');
  state.devices[0].sensorIcon = 'co2';
  restoreDeviceOrganization(state, before);
  assert.equal(state.devices[0].sensorIcon, 'flood');

  const floor = cloneFloorSnapshot({ id: 'f', devices: [{ id: 's1', type: 'sensor', sensorIcon: 'co2' }] });
  assert.equal(floor.devices[0].sensorIcon, 'co2');
});
