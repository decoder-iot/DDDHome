import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { newSQLiteContext, seedSQLite } from './sqlite-browser-fixture.mjs';

const relay = 'switch.study';
const lamp = { type: 'light', layerId: 'lighting', modelId: 'ceiling-light-white', nameLocked: true,
  y: 2.3, z: 0, on: false, brightness: 0, kelvin: 4000 };
const fixture = { version: 5, activeFloorId: 'demo', floors: [{
  id: 'demo', name: '书房', floorBounds: { minX: -4, maxX: 4, minZ: -3, maxZ: 3 },
  devices: [
    { id: 'plug', type: 'switch', name: '通断器', x: -3, y: 1, z: 2, layerId: 'devices', entityId: relay },
    { ...lamp, id: 'desk', name: '书房灯', x: -2 },
    { ...lamp, id: 'strip', name: '书房灯带', modelId: 'light-strip-white', x: 0, entityId: relay },
    { ...lamp, id: 'other', name: '阅读灯', x: 2, entityId: 'light.dimmer' },
  ],
}] };

async function boot(page) {
  await page.goto('/');
  await page.locator('#boot-loader').waitFor({ state: 'hidden', timeout: 30000 });
  await page.evaluate(async relay => {
    const { state } = await import('/js/core/state/state.js');
    const panel = await import('/js/devices/devices-panel.js');
    const { ha } = panel;
    const calls = [];
    const dev = id => state.devices.find(d => d.id === id);
    const emit = (id, value) => {
      const attrs = id === relay ? { friendly_name: '书房通断器', supported_features: 31 } :
        { supported_color_modes: ['color_temp'], brightness: 100 };
      const item = { entity_id: id, state: value, attributes: attrs };
      ha.states.set(id, item);
      for (const listener of ha.listeners) listener(id, item);
    };
    window.qa = { dev, state, panel, calls, emit, relay, scene: await import('/js/renderer/scene/scene.js'),
      floors: await import('/js/features/floors/floors.js'), scenes: await import('/js/features/scenes/scenes.js') };
    ha.send = async msg => {
      if (msg.type !== 'call_service') return [];
      calls.push([msg.domain, msg.service, msg.target.entity_id, msg.service_data]);
      if (qa.reject) throw new Error('mock rejection');
    };
    ha.ready = true;
    ha._setStatus('connected');
    emit(relay, 'off');
    emit('light.dimmer', 'off');
    emit('fan.not_a_lamp', 'off');
  }, relay);
  await page.waitForFunction(() => qa.floors.isFloorSceneReady());
  await page.click('#mode-tabs [data-mode=lighting]');
}

test('shared switch lights bind in the editor and handle power, failure, scenes and mixed collections', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const context = await newSQLiteContext(browser, { viewport: { width: 1440, height: 900 },
    hasTouch: true, reducedMotion: 'reduce' });
  t.after(() => context.close());
  seedSQLite(context, fixture);
  const page = await context.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(9000);
  const calls = () => page.evaluate(() => qa.calls.splice(0));
  const open = id => page.evaluate(id => qa.panel.openPanel(id), id);
  const read = () => page.evaluate(() => ['desk','strip','plug'].map(id => qa.dev(id).on));
  await boot(page);
  await page.click('#btn-edit-toggle');
  await open('desk');
  await page.click('#entity-select-picker-button');
  const picker = page.locator('.entity-picker-dialog');
  assert.equal(await picker.locator('[data-entity-id="fan.not_a_lamp"]').count(), 0);
  await picker.locator('.entity-picker-option[data-entity-id="switch.study"]').click();
  await picker.locator('[data-action=share]').click();
  await page.click('#btn-undo');
  assert.equal(await page.evaluate(() => qa.dev('desk').entityId ?? null), null);
  await page.click('#btn-redo');
  assert.equal(await page.evaluate(() => qa.panel.toggleDevicePower('desk')), false);
  await page.evaluate(() => qa.floors.saveLayout());
  assert.deepEqual(await calls(), []);
  await boot(page);
  assert.deepEqual(await page.evaluate(() => {
    const d = qa.dev('desk');
    return [d.type, d.modelId, d.layerId, d.entityId];
  }), ['light', 'ceiling-light-white', 'lighting', relay]);
  const card = page.locator('#device-card-dialog[open] #control-panel');
  await open('desk');
  await card.waitFor();
  for (const selector of ['#brightness-row', '#kelvin-row', '.card-quick', '.light-color-modes', '.card-extra']) {
    assert.ok(await card.locator(selector).isHidden(), selector);
  }
  const power = card.locator('#power-row .switch');
  await card.evaluate(root => {
    for (const key of ['brightness', 'kelvin']) root.querySelector('#' + key).dispatchEvent(new Event('input'));
  });
  assert.deepEqual(await read(), [false, false, false], 'stale dimmer events cannot turn the relay on');
  await power.click();
  assert.deepEqual(await calls(), [['switch', 'turn_on', relay, {}]]);
  assert.deepEqual(await read(), [true, true, true]);
  await page.waitForFunction(async () => {
    const { deviceLights } = await import('/js/renderer/scene/scene.js');
    const { lineSources } = await import('/js/renderer/lighting/light-lines.js');
    return ['desk', 'strip'].every(id => {
      const pl = deviceLights.get(id);
      if (pl) return pl.isPointLight && pl.intensity > 0;
      const line = lineSources.get(id);
      return !!line && line.current > 0;
    });
  });
  await page.evaluate(() => { qa.reject = true; });
  await power.click();
  await page.waitForFunction(() => document.querySelector('#toggle-power').checked && qa.dev('desk').on);
  assert.deepEqual(await calls(), [['switch', 'turn_off', relay, {}]]);
  assert.deepEqual(await read(), [true, true, true]);
  await page.evaluate(() => { qa.reject = false; qa.emit(qa.relay, 'unavailable'); });
  assert.ok(await card.locator('#toggle-power').isDisabled());
  await page.evaluate(() => qa.emit(qa.relay, 'off'));
  assert.deepEqual(await read(), [false, false, false]);
  await page.keyboard.press('Escape');
  await card.waitFor({ state: 'hidden' });

  await page.evaluate(() => {
    qa.state.deviceCollections.push({ id: 'lights', name: '混合照明', layerId: 'lighting', x: 0, y: 2, z: 0 });
    for (const id of ['desk','strip','other']) qa.dev(id).collectionId = 'lights';
  });
  await page.evaluate(() => qa.panel.controlCollectionPower('lights', true));
  assert.deepEqual(await calls(), [['switch', 'turn_on', relay, {}], ['light', 'turn_on', 'light.dimmer', {}]]);
  await page.evaluate(() => qa.panel.controlCollection('lights', 'brightness', 40));
  assert.deepEqual(await calls(), [['light', 'turn_on', 'light.dimmer', { brightness: 102 }]]);
  await page.evaluate(() => qa.scenes.applySceneMode('away'));
  assert.deepEqual(await calls(), [['switch', 'turn_off', relay, {}], ['light', 'turn_off', 'light.dimmer', {}]]);
  assert.deepEqual(await read(), [false, false, false]);
  await page.evaluate(async () => {
    qa.reject = true;
    await qa.scenes.applySceneMode('reading');
    qa.reject = false;
  });
  assert.deepEqual(await read(), [false, false, false], 'failed scene rolls back lamp and switch together');
  assert.deepEqual((await calls()).filter(c => c[0] === 'switch'), [['switch', 'turn_on', relay, {}]]);
  await page.evaluate(() => qa.emit(qa.relay, 'off'));
  await page.setViewportSize({ width: 390, height: 844 });
  await open('strip');
  await power.tap();
  assert.deepEqual(await calls(), [['switch', 'turn_on', relay, {}]]);
  assert.deepEqual(errors, []);
});
