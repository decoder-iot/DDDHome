import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from 'playwright';
import { newSQLiteContext, seedSQLite } from './sqlite-browser-fixture.mjs';

const ceiling = 'ceiling-light-white', table = 'table-lamp-white';
const gas = 'gas-water-heater-white', electric = 'electric-water-heater-white';
const horizontal = 'horizontal-water-heater-white';
const legacyTank = { id: 'legacy', name: '旧电热水器', type: 'switch', modelId: 'electric-water-heater',
  x: 0, y: 1.7, z: 1, rotY: .3, scale: { x: .9, y: 1.1, z: 1.2 }, entityId: 'switch.legacy_tank' };
const devices = [
  legacyTank,
  { id: 'lamp', name: '阅读灯', type: 'light', modelId: ceiling, x: -2, y: 2.35, z: 0, entityId: 'switch.reading' },
  { id: 'gas', name: '燃气热水器', type: 'switch', modelId: gas, x: -1, y: 1.6, z: 0, entityId: 'water_heater.gas' },
  { id: 'electric', name: '电热水器', type: 'switch', modelId: electric, x: 0, y: 1.9, z: 0, entityId: 'input_boolean.tank' },
  { id: 'scaled', name: '放大', type: 'switch', modelId: gas, x: 1, y: 1.6, z: 0, scale: { x: 1, y: 1.8, z: 1 } },
  { id: 'fine', name: '自定义缩放', type: 'switch', modelId: gas, x: 2, y: 1.6, z: 0, scale: { x: 1, y: 1.05, z: 1 } },
];

test('灯具与热水器换型：默认安装面、自定义高度、精确边界与重载', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  for (const [width, height, hasTouch] of [[1440, 900, false], [1024, 768, true]]) {
    await t.test(width + '×' + height, async t => {
      const context = await newSQLiteContext(browser, { viewport: { width, height }, hasTouch, reducedMotion: 'reduce' });
      t.after(() => context.close());
      seedSQLite(context, { version: 5, activeFloorId: 'mount', floors: [{
        id: 'mount', name: '样板间', floorHeight: 2.4, devices,
        floorBounds: { minX: -4, maxX: 4, minZ: -3, maxZ: 3 },
      }] });
      const page = await context.newPage(), errors = [], calls = [];
      page.on('pageerror', error => errors.push(error.message));
      page.setDefaultTimeout(12000);
      await page.exposeFunction('mockService', (...args) => { calls.push(args); });
      const press = selector => hasTouch ? page.tap(selector) : page.click(selector);
      const edit = async () => {
        await page.locator('#boot-loader').waitFor({ state: 'hidden', timeout: 30000 });
        await page.evaluate(async () => {
          const { state } = await import('/js/core/state/state.js');
          const { getDeviceModel } = await import('/js/devices/device-models.js');
          const { openPanel, ha } = await import('/js/devices/devices-panel.js');
          window.qa = { state, getDeviceModel, openPanel };
          ha.ready = true; ha.status = 'connected'; ha.callService = window.mockService;
          for (const { entityId } of state.devices) if (entityId) {
            ha.states.set(entityId, { entity_id: entityId, state: 'off', attributes: {} });
          }
          for (const listener of ha.listeners) listener(null, null, null, { full: true });
        });
        await press('#btn-edit-toggle');
      };
      const open = id => page.evaluate(id => qa.openPanel(id), id);
      const change = modelId => page.selectOption('#device-model', modelId);
      const setHeight = async value => {
        await page.fill('#dev-y', String(value));
        await page.press('#dev-y', 'Tab');
      };
      const check = async (id, model, y, entityId = devices.find(d => d.id === id).entityId ?? null) => {
        const actual = await page.evaluate(id => {
          const item = qa.state.devices.find(d => d.id === id), root = qa.getDeviceModel(id);
          const input = document.querySelector('#dev-y');
          return [item.modelId, item.y, item.entityId ?? null, root.userData.modelId, root.position.y,
            document.querySelector('#device-model').value, input.valueAsNumber, input.validity.valid];
        }, id);
        assert.deepEqual(actual, [model, y, entityId, model, y, model, y, true], id);
      };
      await page.goto('/');
      await edit();
      const checkLegacy = async () => {
        const [device, mounted] = await page.evaluate(() => [
          qa.state.devices.find(d => d.id === 'legacy'), qa.getDeviceModel('legacy').userData.modelId,
        ]);
        assert.partialDeepStrictEqual(device, legacyTank);
        assert.equal(mounted, electric, 'the legacy ID still renders the original cylinder');
      };
      await checkLegacy();
      await open('lamp');
      await check('lamp', ceiling, 2.35);
      await change(table);
      await check('lamp', table, .75);
      await press('#btn-undo');
      await check('lamp', ceiling, 2.35);
      await press('#btn-redo');
      await check('lamp', table, .75);
      await change(ceiling);
      await check('lamp', ceiling, 2.35);
      await change(table);
      await setHeight(.751);
      await change(ceiling);
      await check('lamp', ceiling, .751);
      await change(table);
      await check('lamp', table, .751);

      await open('gas');
      await check('gas', gas, 1.6);
      for (const other of ['smart-plug-white', 'bath-heater-white', '']) {
        await change(other);
        await check('gas', gas, 1.6);
      }
      await page.locator('#toast-container .toast-warn').filter({ hasText: '请先解除绑定' }).waitFor();
      await press('#entity-select-picker-button');
      await press('.entity-picker-dialog [data-action=unbind]');
      await change('smart-plug-white');
      await check('gas', 'smart-plug-white', .3, null);
      await press('#btn-undo');
      await check('gas', gas, 1.6, null);
      await press('#btn-undo');
      await check('gas', gas, 1.6);
      await change(electric);
      await check('gas', electric, 1.9);
      await change(horizontal);
      await check('gas', horizontal, 1.9);
      await change(gas);
      await check('gas', gas, 1.6);
      await setHeight(2.13);
      assert.match(await page.innerText('#dev-y-error'), /0\.275～2\.125 米/);
      await press('#dev-y-error button');
      await check('gas', gas, 1.6);
      await setHeight(.275);
      await check('gas', gas, .275);
      await setHeight(2.125);
      await check('gas', gas, 2.125);
      await press('#btn-undo');
      await check('gas', gas, .275);
      await press('#btn-redo');
      await check('gas', gas, 2.125);
      // A custom height outside the next shell must not be silently clamped.
      await change(electric);
      assert.match(await page.innerText('#device-model-error'), /超出本层高度范围/);
      await press('#device-model-error button');
      await check('gas', gas, 2.125);
      // The horizontal tank fits this same custom height and keeps the HA binding.
      await change(horizontal);
      await check('gas', horizontal, 2.125);
      for (const [outside, edge] of [[.264, .265], [2.216, 2.215]]) {
        await setHeight(outside);
        assert.match(await page.innerText('#dev-y-error'), /0\.265～2\.215 米/);
        await setHeight(edge);
        await check('gas', horizontal, edge);
      }
      await setHeight(2.125);
      await change(gas);
      await check('gas', gas, 2.125);

      await open('electric');
      await check('electric', electric, 1.9);
      await change('smart-plug-white');
      await check('electric', 'smart-plug-white', .3);
      await change(electric);
      await check('electric', electric, 1.9);
      await setHeight(.429);
      assert.match(await page.innerText('#dev-y-error'), /0\.43～2\.05 米/);
      await setHeight(.43);
      await check('electric', electric, .43);
      await setHeight(2.05);
      await check('electric', electric, 2.05);
      await setHeight(1.899);
      await change(gas);
      await check('electric', gas, 1.899);
      await change(electric);
      await check('electric', electric, 1.899);

      await open('scaled');
      // The floating point products are .49500000000000005 and 1.9049999999999998.
      await setHeight(.495);
      await check('scaled', gas, .495);
      await setHeight(1.905);
      await check('scaled', gas, 1.905);
      await open('fine');
      await check('fine', gas, 1.6);
      await setHeight(2.11125);
      await check('fine', gas, 2.11125);

      await Promise.all([
        page.waitForResponse(r => r.url().endsWith('/api/layout') && r.request().method() === 'PUT' && r.ok()),
        press('#btn-save'),
      ]);
      await page.reload();
      await edit();
      await checkLegacy();
      for (const [id, model, y] of [['lamp', table, .751], ['gas', gas, 2.125], ['electric', electric, 1.899],
        ['scaled', gas, 1.905], ['fine', gas, 2.11125]]) {
        await open(id);
        await check(id, model, y);
      }
      assert.deepEqual(calls, []);
      assert.deepEqual(errors, []);
    });
  }
});
