import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { newSQLiteContext, seedSQLite } from './sqlite-browser-fixture.mjs';

const oven = { status: 'sensor.oven_status', door: 'sensor.oven_door',
  remainingTime: 'sensor.oven_time', waterShortage: 'binary_sensor.oven_water' };
const dish = { status: 'sensor.dish_status', door: 'binary_sensor.dish_door', power: 'switch.dish_power' };
const furniture = [
  { id: 'oven', type: 'steamOvenWhite', name: '蒸烤箱', x: -.9, y: .9, z: 0 },
  { id: 'dish', type: 'dishwasherWhite', name: '洗碗机', x: .9, y: 0, z: 0 },
];
const fixtures = [
  [oven.status, '蒸烤中', '蒸烤箱工作状态'], [oven.door, 'closed', '炉门'],
  [oven.remainingTime, '12', '剩余时间', 'min'], [oven.waterShortage, 'off', '缺水提醒'],
  [dish.status, 'washing', '洗碗机工作状态'], [dish.door, 'off', '洗碗机舱门'],
  [dish.power, 'off', '洗碗机电源'], ['light.unrelated', 'off', '厨房照明'],
];

async function boot(page) {
  await page.goto('/');
  await page.locator('#boot-loader').waitFor({ state: 'hidden', timeout: 30000 });
  await page.evaluate(async fixtures => {
    const { ha } = await import('/js/devices/devices-panel.js');
    const { state } = await import('/js/core/state/state.js');
    const { entities } = await import('/js/renderer/scene/scene.js');
    const { selectEntity } = await import('/js/editor/editor.js');
    const floors = await import('/js/features/floors/floors.js');
    for (const [entity_id, state, friendly_name, unit_of_measurement] of fixtures) {
      ha.states.set(entity_id, { entity_id, state, attributes: { friendly_name, unit_of_measurement } });
    }
    const emit = (id, value) => {
      const old = ha.states.get(id), next = { ...old, state: value };
      ha.states.set(id, next);
      for (const fn of ha.listeners) fn(id, next, old, {});
    };
    const connect = () => {
      ha.ready = true;
      ha._setStatus('connected');
      for (const fn of ha.listeners) fn(null, null, null, { full: true });
    };
    window.qa = { ha, state, floors, entities, emit, connect, calls: [], select: id => selectEntity(entities.get(id)) };
    ha.send = async message => {
      if (message.type !== 'call_service') return [];
      qa.calls.push({ ...message, edit: state.editMode });
      if (qa.reject) throw new Error('模拟开关拒绝指令');
      emit(message.target.entity_id, message.service === 'turn_on' ? 'on' : 'off');
    };
    connect();
  }, fixtures);
  await page.waitForFunction(() => qa.floors.isFloorSceneReady());
}

function checkBindings(item, expected) {
  assert.deepEqual(item.metricBindings ?? {}, expected);
  assert.equal(item.entityId ?? null, expected.power ?? null);
}

test('厨房模型：属性绑定、设备卡片、断线恢复、开关重试和复制隔离', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  for (const [width, height] of [[1440, 900], [1024, 768], [390, 844]]) {
    const phone = width < 768, hasTouch = width < 1440;
    await t.test(width + '×' + height + (phone ? ' 仅预览' : ' 编辑与预览'), async t => {
      const context = await newSQLiteContext(browser, { viewport: { width, height }, hasTouch, reducedMotion: 'reduce' });
      t.after(() => context.close());
      const models = phone ? furniture.map((item, i) =>
        ({ ...item, metricBindings: i ? dish : oven, entityId: i ? dish.power : null })) : furniture;
      seedSQLite(context, { version: 5, idSeq: 100, activeFloorId: 'main', floors: [{
        id: 'main', name: '厨房', floorBounds: { minX: -3, maxX: 3, minZ: -2, maxZ: 2 }, furniture: models,
        zones: [{ id: 'kitchen', name: '厨房区', points: [
          { x: -3, z: -2 }, { x: 3, z: -2 }, { x: 3, z: 2 }, { x: -3, z: 2 },
        ] }],
      }] });
      const page = await context.newPage(), errors = [];
      page.on('pageerror', error => errors.push(error.message));
      page.setDefaultTimeout(10000);
      const press = selector => hasTouch ? page.tap(selector) : page.click(selector);
      const shot = async name => {
        if (!process.argv.includes('--screenshots')) return;
        const path = fileURLToPath(new URL('../tmp/kitchen-bindings/' + width + '-' + name + '.png', import.meta.url));
        await page.locator('.toast-item').waitFor({ state: 'detached' });
        await page.screenshot({ path });
      };
      const calls = () => page.evaluate(() => qa.calls);
      const read = id => page.evaluate(id => {
        const { metricBindings, entityId } = qa.entities.get(id).userData;
        return { metricBindings, entityId };
      }, id);
      const noBatchPower = async ids => {
        assert.ok(await page.evaluate(async ids => {
          const { furniturePowerTask } = await import('/js/furniture/furniture-controls.js');
          return ids.every(id => [true, false].every(on => furniturePowerTask(qa.entities.get(id), on) === null));
        }, ids));
        await press('#room-deck [data-room=厨房区] h2');
        const dialog = page.locator('#room-power[open]');
        await dialog.waitFor();
        assert.equal(await dialog.locator('footer button:disabled').count(), 2, '厨电不参与全开、全关');
        await press('#room-power header button');
      };
      const save = async () => {
        const [response] = await Promise.all([
          page.waitForResponse(r => r.ok() && r.url().endsWith('/api/layout') && r.request().method() === 'PUT'),
          press('#btn-save'),
        ]);
        return response.request().postDataJSON().floors;
      };
      await boot(page);
      if (!phone) {
        await press('#btn-edit-toggle');
        for (const [id, bindings] of [['oven', oven], ['dish', dish]]) {
          await page.evaluate(id => qa.select(id), id);
          for (const [role, entity] of Object.entries(bindings)) {
            const field = '#ep-kitchen-' + role;
            await press(field + '-picker-button');
            const domains = await page.locator('.entity-picker-option').evaluateAll(rows =>
              [...new Set(rows.map(row => row.dataset.entityId.split('.')[0]))].sort());
            const dual = id === 'oven' && ['door', 'waterShortage'].includes(role);
            assert.deepEqual(domains, dual ? ['binary_sensor', 'sensor'] : [entity.split('.')[0]], id + '/' + role);
            await page.fill('.entity-picker-search', fixtures.find(([key]) => key === entity)[2]);
            await press('.entity-picker-option[data-entity-id="' + entity + '"]');
            await press('.entity-picker-dialog [data-action=confirm]');
            assert.equal(await page.inputValue(field), entity);
          }
          checkBindings(await read(id), bindings);
          await shot(id + '-edit');
          await press('#btn-undo');
          checkBindings(await read(id), Object.fromEntries(Object.entries(bindings).slice(0, -1)));
          await press('#btn-redo');
          checkBindings(await read(id), bindings);
          await press('#selection-action-duplicate');
          const copy = await page.evaluate(() => qa.state.selected.userData.id);
          assert.notEqual(copy, id);
          checkBindings(await read(copy), {});
          await press('#btn-undo');
        }
        const [saved] = await save();
        assert.equal(saved.furniture.length, 2);
        checkBindings(saved.furniture.find(f => f.id === 'oven'), oven);
        checkBindings(saved.furniture.find(f => f.id === 'dish'), dish);
        assert.deepEqual(await calls(), [], '编辑和复制不发送控制命令');
        await boot(page);
      }
      checkBindings(await read('oven'), oven);
      checkBindings(await read('dish'), dish);
      await press('#mode-tabs [data-mode=devices]');
      if (phone) await press('#room-deck-handle');
      await noBatchPower(['oven', 'dish']);
      const panel = page.locator('#device-card-dialog[open] #furniture-control-panel');
      const reading = async (role, text) => {
        const value = panel.locator('[data-kitchen-reading=' + role + '] strong');
        await value.waitFor();
        assert.equal(await value.innerText(), text, role);
      };
      const emit = (id, state) => page.evaluate(([id, state]) => qa.emit(id, state), [id, state]);
      await press('#room-deck [data-device="model:oven"]');
      await reading('status', '蒸烤中');
      await reading('door', '已关闭');
      await reading('remainingTime', '12 分钟');
      await reading('waterShortage', '正常');
      assert.ok(await panel.locator('#kitchen-power').isHidden());
      await shot('oven-detail');
      await emit(oven.door, 'open');
      await emit(oven.remainingTime, '0');
      await emit(oven.waterShortage, 'on');
      await reading('door', '已打开');
      await reading('remainingTime', '0 分钟');
      await reading('waterShortage', '缺水');
      await emit(oven.remainingTime, 'unknown');
      await reading('remainingTime', '不可用');
      await reading('status', '蒸烤中');
      await press('#furniture-control-close');
      await press('#room-deck [data-device="model:dish"]');
      // A status sensor can lag behind the actual switch. It must not supply power state.
      await reading('power', '已关闭');
      await reading('status', '洗涤中');
      await reading('door', '已关闭');
      await emit(dish.status, 'drying');
      await emit(dish.door, 'on');
      await reading('status', '烘干中');
      await reading('door', '已打开');
      const power = panel.locator('#kitchen-power');
      await shot('dish-detail');
      await emit(dish.power, 'unavailable');
      await reading('power', '不可用');
      await reading('status', '烘干中');
      assert.ok(await power.isDisabled());
      await emit(dish.power, 'off');
      await page.evaluate(() => qa.ha._setStatus('disconnected'));
      await reading('status', '离线');
      assert.ok(await power.isDisabled());
      await page.evaluate(() => qa.connect());
      await reading('status', '烘干中');
      assert.deepEqual(await calls(), [], '打开详情、刷新读数与重连均不触发开关');
      const expected = [];
      for (const [reject, on] of [[true, true], [false, true], [false, false]]) {
        await page.evaluate(reject => { qa.reject = reject; }, reject);
        await press('#kitchen-power');
        await panel.locator('#kitchen-power:enabled[aria-pressed="' + (on && !reject) + '"]').waitFor();
        expected.push({ type: 'call_service', domain: 'switch', service: on ? 'turn_on' : 'turn_off',
          service_data: {}, target: { entity_id: dish.power }, edit: false });
        assert.deepEqual(await calls(), expected, '拒绝后恢复，重试只操作指定电源');
        if (on && !reject) {
          await emit(dish.door, 'off');
          await emit(dish.status, 'washing');
          await reading('power', '已开启');
          await reading('door', '已关闭');
          await reading('status', '洗涤中');
          await shot('dish-running');
        }
      }
      await press('#furniture-control-close');
      if (!phone) {
        await press('#btn-edit-toggle');
        await press('#editor-floor-menu > summary');
        await press('#btn-copy-floor');
        await page.waitForFunction(() => qa.state.activeFloorId !== 'main' && qa.floors.isFloorSceneReady());
        const saved = await save();
        const copies = saved.find(floor => floor.id !== 'main').furniture;
        assert.equal(copies.length, 2);
        for (const copy of copies) checkBindings(copy, {});
        checkBindings(saved.find(f => f.id === 'main').furniture.find(f => f.id === 'dish'), dish);
        const copy = copies.find(f => f.type === 'dishwasherWhite');
        await page.evaluate(id => qa.select(id), copy.id);
        await press('#ep-kitchen-status-picker-button');
        await press('.entity-picker-option[data-entity-id="' + dish.status + '"]');
        await press('.entity-picker-dialog [data-action=confirm]');
        checkBindings(await read(copy.id), { status: dish.status });
        await press('#btn-edit-toggle');
        await press('#mode-tabs [data-mode=devices]');
        await noBatchPower([copy.id]);
        await press('#room-deck [data-device="model:' + copy.id + '"]');
        await reading('power', '未绑定');
        await reading('status', '洗涤中');
        assert.equal(await power.count(), 0, '仅绑定工作状态时不提供电源控制');
        assert.deepEqual(await calls(), expected);
      }
      assert.deepEqual(errors, []);
    });
  }
});

test('独立开关与洗碗机共享电源时可分开查看，转移和撤销只改变电源', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const context = await newSQLiteContext(browser, { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  t.after(() => context.close());
  seedSQLite(context, { version: 5, activeFloorId: 'main', floors: [{
    id: 'main', name: '厨房', floorBounds: { minX: -3, maxX: 3, minZ: -2, maxZ: 2 },
    furniture: [{ ...furniture[1], metricBindings: { status: dish.status, door: dish.door }, feedbackDeviceId: 'relay' }],
    devices: [{ id: 'relay', type: 'switch', layerId: 'devices', entityId: dish.power, name: '洗碗机开关', x: -1, y: .4, z: 0 }],
  }] });
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  await boot(page);
  await page.click('#btn-edit-toggle');
  await page.evaluate(() => qa.select('dish'));
  await page.click('#selection-action-more');
  await page.click('#selection-action-bind');
  await page.locator('#ep-kitchen-bindings').waitFor();
  await page.click('#ep-kitchen-power-picker-button');
  await page.click('.entity-picker-option[data-entity-id="' + dish.power + '"]');
  await page.click('.entity-picker-dialog [data-action=share]');
  assert.ok(await page.isDisabled('#ep-feedback-device'));
  await page.click('#btn-edit-toggle');
  await page.click('#mode-tabs [data-mode=devices]');
  await page.locator('#room-deck [data-device=relay]').waitFor();
  await page.locator('#room-deck [data-device="model:dish"]').waitFor();
  await page.click('#room-deck h2');
  assert.equal(await page.locator('#room-power[open] footer button:disabled').count(), 2);
  await page.click('#room-power header button');
  await page.click('#btn-edit-toggle');
  // Remove the generic binding, then transfer the still-bound power back from the appliance.
  await page.evaluate(async () => (await import('/js/devices/devices-panel.js')).openPanel('relay'));
  await page.click('#entity-select-picker-button');
  await page.click('.entity-picker-dialog [data-action=unbind]');
  await page.click('#entity-select-picker-button');
  await page.click('.entity-picker-option[data-entity-id="' + dish.power + '"]');
  await page.click('.entity-picker-dialog [data-action=transfer]');
  const read = () => page.evaluate(() => qa.floors.captureCurrentFloorData().furniture[0]);
  checkBindings(await read(), { status: dish.status, door: dish.door });
  await page.click('#btn-undo');
  checkBindings(await read(), dish);
  await page.click('#btn-redo');
  checkBindings(await read(), { status: dish.status, door: dish.door });
  assert.deepEqual(await page.evaluate(() => qa.calls), []);
});
