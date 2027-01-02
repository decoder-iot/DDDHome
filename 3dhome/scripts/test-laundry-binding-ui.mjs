import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from 'playwright';
import { newSQLiteContext, seedSQLite } from './sqlite-browser-fixture.mjs';

const bindings = {
  'upper.power': 'switch.wash_dc_power',
  'upper.status': 'sensor.wash_dc_status',
  'upper.waterConsumption': 'sensor.aclan_dc_water',
  'lower.power': 'switch.wash_db_power',
  'lower.program': 'select.wash_db_program',
  'lower.door': 'binary_sensor.cloud_db_door',
};
const furniture = [{ id: 'laundry', type: 'washerDryerWhite', name: '复式洗烘机', x: 0, z: 0 }];
const fixtures = [
  [bindings['upper.power'], 'off', '上筒电源'],
  [bindings['upper.status'], 'washing', '上筒状态'],
  [bindings['upper.waterConsumption'], '12.5', '上筒用水量', 'L'],
  [bindings['lower.power'], 'on', '下筒电源'],
  [bindings['lower.program'], 'cotton', '下筒程序'],
  [bindings['lower.door'], 'closed', '下筒筒门'],
  ['lock.cloud_db_lock', 'locked', '云童锁'],
  ['sensor.cloud_db_stock', '60', '洗衣液存量', '%'],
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
    for (const [entity_id, stateValue, friendly_name, unit_of_measurement] of fixtures) {
      ha.states.set(entity_id, { entity_id, state: stateValue, attributes: { friendly_name, unit_of_measurement } });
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
      return [];
    };
    connect();
  }, fixtures);
  await page.waitForFunction(() => qa.floors.isFloorSceneReady());
}

function checkBindings(item, expected, batchControl) {
  assert.deepEqual(item.metricBindings ?? {}, expected);
  assert.equal(item.entityId ?? null, null, '洗衣不派生经典 entityId');
  assert.equal(item.batchControl ?? undefined, batchControl);
  assert.ok(!('laundryView' in item), '运行时视图不落盘');
}

test('双筒绑定面板：角色选择、来源排序、批控默认关、历史与 SQLite 往返', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    const phone = width < 768;
    await t.test(width + '×' + height + (phone ? ' 仅预览' : ' 编辑与预览'), async t => {
      const context = await newSQLiteContext(browser, { viewport: { width, height },
        hasTouch: width < 1440, reducedMotion: 'reduce' });
      t.after(() => context.close());
      const models = phone ? furniture.map(item => ({ ...item, metricBindings: { ...bindings }, batchControl: false })) : furniture;
      seedSQLite(context, { version: 5, idSeq: 100, activeFloorId: 'main', floors: [{
        id: 'main', name: '洗衣区', floorBounds: { minX: -3, maxX: 3, minZ: -2, maxZ: 2 }, furniture: models,
        zones: [{ id: 'laundry-zone', name: '洗衣区', points: [
          { x: -3, z: -2 }, { x: 3, z: -2 }, { x: 3, z: 2 }, { x: -3, z: 2 },
        ] }],
      }] });
      const page = await context.newPage(), errors = [];
      page.on('pageerror', error => errors.push(error.message));
      page.setDefaultTimeout(10000);
      const hasTouch = width < 1440;
      const press = selector => hasTouch ? page.tap(selector) : page.click(selector);
      const read = id => page.evaluate(id => {
        const { metricBindings, entityId, batchControl, laundryView: view } = qa.entities.get(id).userData;
        return { metricBindings, entityId, batchControl, hasView: !!view };
      }, id);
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
        await page.evaluate(() => qa.select('laundry'));
        const panel = page.locator('#ep-laundry-bindings');
        await panel.waitFor();
        assert.equal(await panel.locator('.laundry-drum').count(), 2);
        assert.equal(await panel.locator('select[data-laundry-role]').count(), 40);
        assert.equal(await page.locator('#ep-entity').count(), 0, '洗衣不使用旧式单实体绑定');
        assert.equal(await page.locator('#ep-laundry-batch-control').isChecked(), false, '批控默认关闭');
        for (const [role, entity] of Object.entries(bindings)) {
          const field = '#ep-laundry-' + role.replace('.', '-');
          const row = panel.locator('select[data-laundry-role="' + role + '"]').locator('xpath=..');
          await press(field + '-picker-button');
          await page.fill('.entity-picker-search', fixtures.find(([key]) => key === entity)[2]);
          await press('.entity-picker-option[data-entity-id="' + entity + '"]');
          await press('.entity-picker-dialog [data-action=confirm]');
          assert.equal(await page.inputValue(field), entity);
          const source = await row.getAttribute('data-laundry-source');
          const expectedSources = {
            'upper.power': '本地可写', 'upper.status': '本地只读', 'upper.waterConsumption': '本地只读',
            'lower.power': '本地可写', 'lower.program': '本地可写', 'lower.door': '云直读',
          };
          assert.equal(source, expectedSources[role], role);
        }
        // 本地可写域优先于云侧 lock
        const lockDomains = await page.locator('#ep-laundry-lower-childLock')
          .evaluate(select => [...select.options].map(option => option.value.split('.')[0]).filter(Boolean));
        assert.ok(lockDomains.indexOf('switch') < lockDomains.lastIndexOf('lock'), '本地开关排在云锁之前');
        checkBindings(await read('laundry'), bindings, undefined);
        await press('#ep-laundry-batch-control');
        checkBindings(await read('laundry'), bindings, true);
        await press('#btn-undo');
        checkBindings(await read('laundry'), bindings, undefined);
        await press('#btn-redo');
        checkBindings(await read('laundry'), bindings, true);
        await press('#selection-action-duplicate');
        const copy = await page.evaluate(() => qa.state.selected.userData.id);
        checkBindings(await read(copy), {}, undefined);
        await press('#btn-undo');
        const [saved] = await save();
        checkBindings(saved.furniture.find(f => f.id === 'laundry'), bindings, true);
        assert.deepEqual(await page.evaluate(() => qa.calls), [], '编辑和保存不发送控制命令');
        await boot(page);
      }
      checkBindings(await read('laundry'), bindings, phone ? false : true);
      await press('#mode-tabs [data-mode=devices]');
      const label = page.locator('.device-label[data-id="model:laundry"]');
      await label.waitFor();
      assert.match(await label.getAttribute('title'), /洗涤中/);
      assert.deepEqual(errors, []);
    });
  }
});
