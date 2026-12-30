import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from 'playwright';
import { newSQLiteContext, seedSQLite } from './sqlite-browser-fixture.mjs';

const bindings = { power: 'switch.power', wash: 'switch.wash', heating: 'switch.heating', outTds: 'sensor.tds' };
const floor = {
  id: 'main', name: '一层', floorBounds: { minX: -5, maxX: 5, minZ: -4, maxZ: 4 },
  devices: [{ id: 'source', name: '净水器', type: 'switch', modelId: 'water-purifier-white', layerId: 'env',
    x: 0, y: 0, z: 0, nameLocked: true, entityId: bindings.power, metricBindings: bindings }],
};

async function boot(page) {
  await page.goto('/');
  await page.locator('#boot-loader').waitFor({ state: 'hidden', timeout: 30000 });
  await page.evaluate(async bindings => {
    const { state } = await import('/js/core/state/state.js');
    const { ha, openPanel, devicePowerTask } = await import('/js/devices/devices-panel.js');
    const floors = await import('/js/features/floors/floors.js');
    const calls = [];
    window.qa = { state, openPanel, devicePowerTask, floors, calls };
    ha.callService = async (domain, service, _data, target) => {
      calls.push([domain, service, target.entity_id, state.editMode]);
    };
    for (const entity_id of Object.values(bindings)) {
      const tds = entity_id === bindings.outTds;
      ha.states.set(entity_id, { entity_id, state: tds ? '18' : 'off', attributes: tds ? { unit_of_measurement: 'ppm' } : {} });
    }
    ha.ready = true;
    ha._setStatus('connected');
    for (const listener of ha.listeners) listener(null, null, null, { full: true });
  }, bindings);
  await page.waitForFunction(() => qa.floors.isFloorSceneReady());
  await page.click('#mode-tabs [data-mode=env]');
}

for (const wholeFloor of [false, true]) {
  test(wholeFloor ? '复制楼层移除全部计量绑定，保存重载后副本仍不控制原件' : '普通复制设备移除计量绑定，显式共享复制保留全部角色', async t => {
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const context = await newSQLiteContext(browser, { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    seedSQLite(context, { version: 5, idSeq: 100, activeFloorId: floor.id, floors: [floor] });
    const page = await context.newPage(), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(10000);
    const calls = () => page.evaluate(() => qa.calls);
    const open = id => page.evaluate(id => qa.openPanel(id), id);
    const dialog = page.locator('#device-card-dialog[open] #control-panel');
    const close = async () => {
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'hidden' });
    };
    const checkBound = async (id, role) => {
      await open(id);
      assert.equal(await dialog.locator('.card-metric strong').innerText(), '18 ppm');
      await dialog.locator('[data-metric-control=' + role + ']').click();
      assert.deepEqual(await calls(), [['switch', 'turn_on', bindings[role], false]]);
      await close();
      await page.evaluate(() => { qa.calls.length = 0; });
    };
    const checkDetached = async id => {
      await open(id);
      await dialog.waitFor();
      const controls = dialog.locator('[data-metric-control]');
      // Exercise any surviving action, so an accidental link fails on the actual HA target.
      if (await controls.count()) await controls.first().click();
      await page.evaluate(async id => {
        const copy = qa.state.devices.find(d => d.id === id);
        await qa.devicePowerTask(copy, !copy.on)?.();
      }, id);
      assert.deepEqual(await calls(), [], 'an unshared copy must not send any service call');
      assert.equal(await controls.count(), 0);
      assert.doesNotMatch(await dialog.innerText(), /18 ppm/);
      await close();
    };

    await boot(page);
    await checkBound('source', 'wash');
    await page.click('#btn-edit-toggle');
    let sharedId, copyId;
    if (wholeFloor) {
      await page.click('#editor-floor-menu > summary');
      await page.click('#btn-copy-floor');
      await page.waitForFunction(() => qa.state.activeFloorId !== 'main' && qa.floors.isFloorSceneReady());
      copyId = await page.evaluate(() => qa.state.devices[0].id);
    } else {
      await open('source');
      await page.click('#selection-action-more');
      await page.click('#selection-action-duplicate-shared');
      sharedId = await page.evaluate(() => qa.state.selectedDeviceId);
      assert.ok(sharedId && sharedId !== 'source');
      await page.click('#selection-action-duplicate');
      copyId = await page.evaluate(() => qa.state.selectedDeviceId);
      await page.click('#btn-undo');
      assert.equal(await page.evaluate(id => qa.state.devices.some(d => d.id === id), copyId), false);
      await page.click('#btn-redo');
    }
    assert.ok(copyId && copyId !== 'source' && copyId !== sharedId);
    assert.deepEqual(await calls(), [], 'editing never dispatches controls');
    await page.click('#btn-edit-toggle');
    await checkDetached(copyId);
    if (sharedId) await checkBound(sharedId, 'heating');
    await page.evaluate(() => qa.floors.saveLayout());
    await boot(page);
    const devices = await page.evaluate(() => qa.floors.serializeLayout().floors.flatMap(f => f.devices));
    for (const id of ['source', sharedId].filter(Boolean)) {
      const original = devices.find(d => d.id === id);
      assert.equal(original.entityId, bindings.power);
      assert.deepEqual(original.metricBindings, bindings);
    }
    const copy = devices.find(d => d.id === copyId);
    assert.equal(copy.entityId, null);
    assert.equal(copy.metricBindings, undefined);
    assert.ok(devices.every(d => !('metricView' in d)));
    await checkDetached(copyId);
    assert.deepEqual(errors, []);
  });
}
