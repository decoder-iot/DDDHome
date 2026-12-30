import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from 'playwright';
import { cameraPictureUrl } from '../js/ui/cards/device-cards.js';
import { newSQLiteContext, seedSQLite } from './sqlite-browser-fixture.mjs';

test('camera snapshots use the HA HTTP origin, including socket and host:port connections', () => {
  const picture = entity_picture => ({ attributes: { entity_picture } });
  const path = '/api/camera_proxy/camera.test';
  for (const [url, origin] of [
    ['http://ha.example:8123', 'http://ha.example:8123'],
    ['ws://ha.example:8123/api/websocket', 'http://ha.example:8123'],
    ['wss://ha.example/api/ha/websocket', 'https://ha.example'],
    ['ha.example:8123', 'http://ha.example:8123'],
  ]) assert.equal(cameraPictureUrl(picture(path), { url }), origin + path);
  assert.equal(cameraPictureUrl(picture('https://ha.example/snapshot')), 'https://ha.example/snapshot');
  assert.equal(cameraPictureUrl(picture('//other.example/snapshot'), { url: 'https://ha.example' }), null);
  assert.equal(cameraPictureUrl(picture(path), { url: 'ftp://other.example' }), null);
  assert.equal(cameraPictureUrl(picture('data:invalid'), { url: 'https://ha.example' }), null);
});

test('metric cards recover without stale actions or camera content', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const context = await newSQLiteContext(browser, {
    viewport: { width: 1366, height: 850 }, hasTouch: true, reducedMotion: 'reduce',
  });
  seedSQLite(context, { version: 5, activeFloorId: 'f', floors: [{
    id: 'f', name: '一层', devices: [
      { id: 'water', name: '无总电源', type: 'switch', modelId: 'water-purifier-white', x: 0, y: 0, z: 0,
        metricBindings: { outTds: 'sensor.tds', wash: 'switch.wash', heating: 'switch.heat' } },
      { id: 'other', name: '总电源离线', type: 'switch', modelId: 'water-purifier-white', x: 1, y: 0, z: 0,
        entityId: 'switch.main', metricBindings: { power: 'switch.main', outTds: 'sensor.other_tds', heating: 'switch.other_heat' } },
      { id: 'bill', name: '电费', type: 'sensor', modelId: 'electricity-meter-white', x: 2, y: 1.5, z: 0,
        entityId: 'sensor.balance', metricBindings: { balance: 'sensor.balance', monthCost: 'sensor.cost' } },
      { id: 'cam', name: '摄像头', type: 'camera', modelId: 'camera-white', x: 3, y: 1.9, z: 0, entityId: 'camera.test' },
    ],
  }] });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(8000);
  await page.route('**/api/camera_proxy/camera.test', route => route.fulfill({
    contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"/>',
  }));
  await page.goto('/');
  await page.locator('#boot-loader').waitFor({ state: 'hidden', timeout: 30000 });
  await page.evaluate(async () => {
    const { ha, openPanel } = await import('/js/devices/devices-panel.js');
    const { state } = await import('/js/core/state/state.js');
    window.fixture = { ha, openPanel, state, calls: [] };
    ha.url = 'ws://' + location.host + '/api/websocket';
    ha.ready = true;
    ha.status = 'connected';
    const publish = window.fixture.publish = (id, value) => {
      const entity = { entity_id: id, state: value, attributes: id === 'camera.test'
        ? { entity_picture: '/api/camera_proxy/camera.test' } : {} };
      ha.states.set(id, entity);
      for (const listener of ha.listeners) listener(id, entity);
    };
    ha.callService = async (domain, service, data, target) => {
      window.fixture.calls.push([domain + '.' + service, target.entity_id]);
      if (window.fixture.calls.length === 1) return new Promise((_, reject) => {
        window.fixture.reject = () => reject(new Error('simulated rejection'));
      });
      publish(target.entity_id, service === 'turn_on' ? 'on' : 'off');
    };
    for (const [id, value] of Object.entries({
      'sensor.tds': '28', 'switch.wash': 'off', 'switch.heat': 'on', 'switch.main': 'unavailable',
      'sensor.other_tds': '41', 'switch.other_heat': 'off', 'camera.test': 'idle',
      'sensor.balance': 'unavailable', 'sensor.cost': '42',
    })) publish(id, value);
  });
  const publish = (id, value) => page.evaluate(([id, value]) => window.fixture.publish(id, value), [id, value]);
  const calls = () => page.evaluate(() => window.fixture.calls);
  const panel = page.locator('#device-card-dialog[open] #control-panel');
  const hero = panel.locator('.card-metric strong');
  const wash = panel.locator('[data-metric-control="wash"]');
  const heat = panel.locator('[data-metric-control="heating"]');
  const open = async id => {
    await page.evaluate(id => window.fixture.openPanel(id), id);
    await hero.waitFor();
  };
  await open('water');
  assert.equal(await hero.innerText(), '28 ppm');
  assert.equal(await panel.locator('#device-availability').innerText(), '已连接');
  assert.equal(await panel.locator('#power-row').isVisible(), false);
  await wash.click();
  assert.ok(await wash.isDisabled());
  await publish('sensor.tds', '29');
  assert.equal(await hero.innerText(), '29 ppm');
  assert.equal(await wash.getAttribute('aria-busy'), 'true');
  await wash.evaluate(button => button.click());
  assert.deepEqual(await calls(), [['switch.turn_on', 'switch.wash']]);
  await page.evaluate(() => window.fixture.reject());
  await panel.locator('[data-metric-control="wash"]:enabled').waitFor();
  assert.equal(await wash.getAttribute('aria-busy'), null);
  await wash.click();
  assert.equal(await wash.innerText(), '停止冲洗');
  await heat.click();
  assert.deepEqual(await calls(), [
    ['switch.turn_on', 'switch.wash'], ['switch.turn_on', 'switch.wash'], ['switch.turn_off', 'switch.heat'],
  ]);

  // An old DOM node, a changed role and editor state must all block dispatch.
  const oldButton = await heat.elementHandle();
  await open('other');
  await oldButton.evaluate(button => button.click());
  assert.equal(await hero.innerText(), '41 ppm');
  assert.equal(await panel.locator('.card-state').innerText(), '电源离线');
  assert.ok(await panel.locator('#toggle-power').isDisabled());
  assert.ok(await heat.isEnabled());
  await heat.evaluate(button => {
    const { state } = window.fixture;
    state.devices.find(d => d.id === 'other').metricBindings.heating = 'switch.heat';
    button.click();
    state.devices.find(d => d.id === 'other').metricBindings.heating = 'switch.other_heat';
  });
  await open('other');
  await heat.evaluate(button => {
    const { state } = window.fixture;
    state.editMode = true;
    try { button.click(); } finally { state.editMode = false; }
  });
  await open('other');
  await heat.evaluate(button => {
    const { state } = window.fixture;
    state.selectedDeviceId = 'water';
    try { button.click(); } finally { state.selectedDeviceId = 'other'; }
  });
  assert.equal((await calls()).length, 3);
  await publish('switch.other_heat', 'unavailable');
  assert.ok(await heat.isDisabled());
  await publish('switch.other_heat', 'off');
  await page.setViewportSize({ width: 390, height: 844 });
  await heat.tap();
  assert.deepEqual((await calls()).slice(3), [['switch.turn_on', 'switch.other_heat']]);
  await page.evaluate(() => window.fixture.ha._setStatus('disconnected'));
  assert.equal(await hero.innerText(), '离线');
  assert.equal(await panel.locator('#device-availability').innerText(), '离线');
  assert.equal(await heat.isVisible(), false);
  await page.evaluate(() => {
    const { ha } = window.fixture;
    ha.ready = true;
    ha._setStatus('connected');
  });
  assert.equal(await hero.innerText(), '41 ppm');
  assert.ok(await heat.isEnabled());
  await open('bill');
  assert.equal(await hero.innerText(), '¥42', 'an online fallback reading survives primary failure');
  assert.equal(await panel.getAttribute('data-connection'), 'online');

  await open('water');
  assert.equal(await panel.locator('.card-meter-grade').count(), 1);
  await open('cam');
  assert.equal(await panel.locator('.card-meter-grade').count(), 0);
  assert.equal(await panel.locator('.card-metric-body').isVisible(), false);
  const img = panel.locator('.card-camera-feed img');
  const loaded = () => page.waitForFunction(() => {
    const photo = document.querySelector('.card-camera-feed img');
    return photo && !photo.hidden && photo.complete && photo.naturalWidth > 0;
  });
  await loaded();
  const src = await img.getAttribute('src');
  await publish('camera.test', 'unavailable');
  assert.equal(await img.getAttribute('src'), null);
  assert.equal(await panel.locator('.card-camera-placeholder span').innerText(), '摄像头不可用');
  await publish('camera.test', 'idle');
  await loaded();
  assert.equal(await img.getAttribute('src'), src);
  await img.dispatchEvent('error');
  assert.equal(await panel.locator('.card-camera-placeholder span').innerText(), '快照加载失败');
  await open('cam');
  await loaded();
  await open('water');
  assert.equal(await panel.locator('.card-camera-feed').count(), 0);
  assert.deepEqual(errors, []);
});
