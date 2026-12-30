import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from 'playwright';
import { newSQLiteContext, seedSQLite } from './sqlite-browser-fixture.mjs';

test('净水器角色绑定：加热与批控隔离，电源共享、双向转移和撤销重做', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const context = await newSQLiteContext(browser, { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  seedSQLite(context, { version: 5, activeFloorId: 'main', floors: [{
    id: 'main', name: '一层', devices: [
      { id: 'water', name: '净水器', type: 'switch', modelId: 'water-purifier-white', layerId: 'env', x: 0, y: 0, z: 0 },
      { id: 'plug', name: '插座', type: 'switch', modelId: 'smart-plug-white', layerId: 'devices', x: 2, y: .3, z: 0,
        entityId: 'switch.power' },
    ],
  }] });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(10000);
  await page.goto('/');
  await page.locator('#boot-loader').waitFor({ state: 'hidden', timeout: 30000 });
  await page.evaluate(async () => {
    const { ha, openPanel, devicePowerTask } = await import('/js/devices/devices-panel.js');
    const { state } = await import('/js/core/state/state.js');
    const { isFloorSceneReady } = await import('/js/features/floors/floors.js');
    const calls = [];
    window.qa = { openPanel, isFloorSceneReady, calls, devicePowerTask, device: id => state.devices.find(d => d.id === id) };
    ha.callService = async (domain, service, _data, target) => {
      calls.push([domain, service, target.entity_id, state.editMode]);
    };
    for (const [entity_id, value] of [['switch.heat', 'off'], ['switch.power', 'on'], ['sensor.filter', '83']]) {
      ha.states.set(entity_id, { entity_id, state: value, attributes: entity_id === 'sensor.filter' ? { unit_of_measurement: '%' } : {} });
    }
    ha.ready = true;
    ha._setStatus('connected');
    for (const listener of ha.listeners) listener(null, null, null, { full: true });
  });
  await page.waitForFunction(() => qa.isFloorSceneReady());
  const open = id => page.evaluate(id => qa.openPanel(id), id);
  const picker = page.locator('.entity-picker-dialog');
  const action = key => picker.locator('[data-action=' + key + ']');
  async function bind(field, entity, choice = 'confirm') {
    await page.click('#' + field + '-picker-button');
    await picker.locator('.entity-picker-option[data-entity-id="' + entity + '"]').click();
    if (choice !== 'confirm') {
      assert.ok(await picker.locator('.entity-picker-conflict').isVisible());
      assert.ok(await action('confirm').isHidden());
      assert.ok(await action('share').isVisible() && await action('transfer').isVisible());
    }
    await action(choice).click();
    await picker.waitFor({ state: 'hidden' });
  }
  // The HA cache reports power ON before editing, with no subsequent state event.
  async function checkPower(owner, extraRoles = {}) {
    const water = owner === 'water' || owner === 'shared';
    const actual = await page.evaluate(() => {
      const device = qa.device('water');
      return { entity: device.entityId ?? null, on: !!device.on, roles: device.metricBindings, plug: qa.device('plug').entityId ?? null };
    });
    assert.deepEqual(actual, {
      entity: water ? 'switch.power' : null, on: water, plug: owner === 'water' ? null : 'switch.power',
      roles: { heating: 'switch.heat', ...(water && { power: 'switch.power' }), ...extraRoles },
    });
  }
  await page.click('#mode-tabs [data-mode=env]');
  await page.click('#btn-edit-toggle');
  await open('water');
  await bind('metric-role-heating', 'switch.heat');
  await checkPower('plug');
  await page.click('#btn-edit-toggle');
  await open('water');
  const card = page.locator('#device-card-dialog[open] #control-panel');
  await card.waitFor();
  assert.ok(await card.locator('#power-row').isHidden());
  assert.ok(await page.evaluate(() => [true, false].every(on => qa.devicePowerTask(qa.device('water'), on) === null)));
  assert.deepEqual(await page.evaluate(() => qa.calls), []);
  await card.locator('[data-metric-control=heating]').click();
  const onlyHeat = [['switch', 'turn_on', 'switch.heat', false]];
  assert.deepEqual(await page.evaluate(() => qa.calls), onlyHeat);
  await page.keyboard.press('Escape');
  await card.waitFor({ state: 'hidden' });
  await page.click('#btn-edit-toggle');
  await open('water');
  await bind('metric-role-power', 'switch.power', 'share');
  await checkPower('shared');
  await page.click('#btn-undo');
  await checkPower('plug');
  await bind('metric-role-power', 'switch.power', 'transfer');
  await checkPower('water');
  await page.click('#btn-undo');
  await checkPower('plug');
  await page.click('#btn-redo');
  await checkPower('water');

  await open('plug');
  await bind('entity-select', 'switch.power', 'transfer');
  await checkPower('plug');
  await page.click('#btn-undo');
  await checkPower('water');
  await page.click('#btn-redo');
  await checkPower('plug');
  await open('water');
  await bind('metric-role-filter1', 'sensor.filter');
  await checkPower('plug', { filter1: 'sensor.filter' });
  assert.equal(await page.locator('#metric-role-power').inputValue(), '');

  const model = page.locator('#device-model');
  await model.selectOption('smart-plug-white');
  assert.ok(await page.locator('#entity-select-picker-button').isVisible());
  assert.ok(await page.locator('.device-metric-fields').isHidden());
  await model.selectOption('water-purifier-white');
  assert.ok(await page.locator('#entity-select-picker-button').isHidden());
  assert.ok(await page.locator('#metric-role-power-picker-button').isVisible());
  assert.deepEqual(await page.evaluate(() => qa.calls), onlyHeat);
  assert.deepEqual(errors, []);
});
