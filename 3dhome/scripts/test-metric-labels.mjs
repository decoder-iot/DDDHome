import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from 'playwright';
import { newSQLiteContext, seedSQLite } from './sqlite-browser-fixture.mjs';
import { hasHaBinding } from '../js/domain/devices/metric-device.js';

const purifier = (id, x, metricBindings) => ({
  id, name: id, nameLocked: true, type: 'switch', modelId: 'water-purifier-white',
  layerId: 'env', x, y: 0, z: 0, entityId: metricBindings.power || null, metricBindings,
});

test('display bindings do not turn local models into HA power targets', () => {
  assert.equal(hasHaBinding(purifier('tds', 0, { outTds: 'sensor.tds' })), true);
  assert.equal(hasHaBinding(purifier('heat', 0, { heating: 'switch.heat' })), true);
  assert.equal(hasHaBinding(purifier('empty', 0, { heating: 'sensor.invalid' })), false);
  assert.equal(hasHaBinding({ modelId: 'air-purifier-white', metricBindings: { filter1: 'sensor.filter' } }), false);
  assert.equal(hasHaBinding({ type: 'light', entityId: 'light.test' }), true);
  assert.equal(hasHaBinding({ type: 'light', entityId: null }), false);
});

test('purifier roles stay distinct from main power in labels, room tiles and the status hub', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const context = await newSQLiteContext(browser, { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  seedSQLite(context, { version: 5, activeFloorId: 'f', floors: [{
    id: 'f', name: '一层', floorBounds: { minX: -6, maxX: 6, minZ: -4, maxZ: 4 },
    devices: [
      purifier('tds', -4, { outTds: 'sensor.tds' }),
      purifier('heat', -1, { heating: 'switch.heat' }),
      purifier('water', 1, { outWater: 'binary_sensor.water' }),
      purifier('partial', 4, { power: 'switch.power', outTds: 'sensor.other' }),
      { id: 'local', name: '本地灯', type: 'light', layerId: 'lighting', x: -2, y: 2, z: 2, on: false },
      { id: 'remote', name: '远程灯', type: 'light', layerId: 'lighting', x: 2, y: 2, z: 2, entityId: 'light.remote' },
    ],
  }] });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(8000);
  await page.goto('/');
  await page.locator('#boot-loader').waitFor({ state: 'hidden', timeout: 30000 });
  await page.evaluate(async () => {
    const { ha, devicePowerTask } = await import('/js/devices/devices-panel.js');
    const { state } = await import('/js/core/state/state.js');
    window.qa = { ha, calls: [] };
    ha.callService = async (...args) => window.qa.calls.push(args);
    window.qa.publish = (entity_id, value) => {
      const event = { entity_id, state: value, attributes: {} };
      ha.states.set(entity_id, event);
      for (const listener of ha.listeners) listener(entity_id, event);
    };
    window.qa.connect = () => {
      ha.ready = true;
      ha._setStatus('connected');
      for (const listener of ha.listeners) listener(null, null, null, { full: true });
    };
    for (const [id, value] of Object.entries({
      'sensor.tds': '28', 'switch.heat': 'on', 'binary_sensor.water': 'off',
      'switch.power': 'unavailable', 'sensor.other': '41', 'light.remote': 'off',
    })) ha.states.set(id, { entity_id: id, state: value, attributes: {} });
    window.qa.connect();
    for (const dev of state.devices.filter(d => d.metricBindings)) await devicePowerTask(dev, true)?.();
  });
  await page.click('#mode-tabs [data-mode=env]');
  const checkDisplay = async (id, value) => {
    const label = page.locator('.device-label[data-id="' + id + '"]');
    const tile = page.locator('#room-deck .room-tile[data-device="' + id + '"] small');
    await tile.filter({ hasText: value }).waitFor();
    assert.equal(await tile.innerText(), value);
    assert.ok((await label.textContent()).includes(value), id + ' label must show ' + value);
  };
  const hub = page.locator('#home-hub');
  const status = id => hub.locator('[data-hub-key="device-' + id + '"] small');
  const filter = label => hub.locator('select').selectOption({ label });
  await checkDisplay('tds', '28 ppm');
  await checkDisplay('heat', '加热中');
  await checkDisplay('water', '未出水');
  await checkDisplay('partial', '41 ppm');
  await page.click('#ui-device-count');
  for (const id of ['heat', 'water', 'tds', 'partial', 'remote']) assert.equal(await status(id).innerText(), '已连接');
  assert.equal(await status('local').innerText(), '本地模拟');
  await filter('未绑定');
  assert.equal(await hub.locator('.hub-device').count(), 1);
  assert.equal(await status('local').innerText(), '本地模拟');
  await filter('离线');
  assert.equal(await hub.locator('.hub-device').count(), 0);
  await page.evaluate(() => window.qa.ha.disconnect());
  await status('tds').waitFor();
  for (const id of ['heat', 'water', 'tds', 'partial', 'remote']) assert.equal(await status(id).innerText(), '离线');
  await hub.locator('header button').click();
  await checkDisplay('tds', '离线');
  await checkDisplay('heat', '离线');
  await page.evaluate(() => {
    window.qa.connect();
    window.qa.publish('sensor.tds', 'unavailable');
    window.qa.publish('binary_sensor.water', 'on');
    window.qa.publish('switch.heat', 'off');
  });
  await checkDisplay('water', '出水中');
  await checkDisplay('heat', '待机');
  await checkDisplay('tds', '离线');
  await checkDisplay('partial', '41 ppm');
  await page.evaluate(() => window.qa.publish('sensor.tds', '32'));
  await checkDisplay('tds', '32 ppm');
  assert.deepEqual(await page.evaluate(() => window.qa.calls), []);
  assert.deepEqual(errors, []);
});
