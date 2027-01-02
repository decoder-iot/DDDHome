import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from 'playwright';
import { batchControlEntityIds, batchControlFilter } from '../js/domain/devices/home-logic.js';
import { newSQLiteContext, seedSQLite } from './sqlite-browser-fixture.mjs';

const upperPower = 'switch.wash_dc_power';
const lowerPower = 'switch.wash_db_power';
const upperProgram = 'select.wash_dc_program';
const lowerChildLock = 'lock.wash_db_child_lock';
const commonBindings = {
  'upper.power': upperPower,
  'upper.status': 'sensor.wash_dc_status',
  'upper.progress': 'sensor.aclan_dc_progress',
  'upper.program': upperProgram,
  'upper.temperature': 'select.wash_dc_temperature',
  'lower.power': lowerPower,
  'lower.program': 'select.wash_db_program',
  'lower.childLock': lowerChildLock,
  'lower.door': 'binary_sensor.cloud_db_door',
  'lower.errorCode': 'sensor.cloud_db_error',
};
const fixtures = [
  [upperPower, 'off', '上筒电源'],
  ['sensor.wash_dc_status', 'washing', '上筒状态'],
  ['sensor.aclan_dc_progress', '45', '上筒进度', '%'],
  [upperProgram, 'cotton', '上筒程序', undefined, { options: ['cotton', 'quick', 'eco'] }],
  ['select.wash_dc_temperature', '40', '上筒温度', undefined, { options: ['30', '40', '60'] }],
  [lowerPower, 'on', '下筒电源'],
  ['select.wash_db_program', 'cotton', '下筒程序', undefined, { options: ['cotton', 'quick'] }],
  [lowerChildLock, 'unlocked', '下筒童锁'],
  ['binary_sensor.cloud_db_door', 'closed', '下筒筒门'],
  ['sensor.cloud_db_error', '0', '下筒故障'],
  ['switch.plug', 'off', '插座'],
];
const furniture = (bindings, batchControl) => ([{
  id: 'laundry', type: 'washerDryerWhite', name: '复式洗烘机', x: 0, z: 0,
  metricBindings: bindings, ...(batchControl === undefined ? {} : { batchControl }),
}]);
const devices = [
  { id: 'alias', type: 'switch', name: '上筒别名', entityId: upperPower, x: 1, y: 1.2, z: 0, on: false, collectionId: 'misc' },
  { id: 'plug', type: 'switch', name: '插座', entityId: 'switch.plug', x: 2, y: 1.2, z: 0, on: false, collectionId: 'misc' },
];
const floorData = (bindings, batchControl, extraDevices = devices) => ({
  version: 5, activeFloorId: 'main', floors: [{
    id: 'main', name: '洗衣区',
    floorBounds: { minX: -3, maxX: 3, minZ: -2, maxZ: 2 },
    furniture: furniture(bindings, batchControl), devices: extraDevices,
    zones: [{ id: 'laundry-zone', name: '洗衣区', points: [
      { x: -3, z: -2 }, { x: 3, z: -2 }, { x: 3, z: 2 }, { x: -3, z: 2 },
    ] }],
    deviceCollections: [{ id: 'misc', name: '杂物', layerId: 'devices', x: 0, y: 1.4, z: 0 }],
  }],
});

test('洗衣批控默认关闭并保护整层的共享电源实体', () => {
  const laundry = { kind: 'furniture', id: 'model:laundry', type: 'washerDryer',
    metricBindings: commonBindings, batchControl: false };
  const alias = { kind: 'device', id: 'alias', type: 'switch', entityId: upperPower };
  const plug = { kind: 'device', id: 'plug', type: 'switch', entityId: 'switch.plug' };
  const floor = [alias, plug, laundry];
  const allowed = batchControlFilter(floor);
  assert.deepEqual(floor.filter(allowed).map(dev => dev.id), ['plug']);
  assert.deepEqual(batchControlEntityIds(laundry), []);
  const enabled = { ...laundry, batchControl: true };
  assert.deepEqual([alias, plug, enabled].filter(batchControlFilter([alias, plug, enabled])).map(dev => dev.id),
    ['alias', 'plug', 'model:laundry']);
  assert.deepEqual(batchControlEntityIds(enabled), [upperPower, lowerPower]);
  // 仅 lower.power 可写时，只暴露该电源；上筒状态读数不参与批控。
  const lowerOnly = { ...laundry, batchControl: true,
    metricBindings: { 'upper.status': 'sensor.wash_dc_status', 'lower.power': lowerPower } };
  assert.deepEqual(batchControlEntityIds(lowerOnly), [lowerPower]);
  // 任一电源被禁用记录保护时，启用记录也不得借其下发命令。
  const conflict = [lowerOnly, { ...laundry, batchControl: false,
    metricBindings: { 'upper.power': lowerPower } }];
  assert.deepEqual(conflict.filter(batchControlFilter(conflict)).map(dev => dev.id), []);
});

async function boot(page) {
  await page.goto('/');
  await page.locator('#boot-loader').waitFor({ state: 'hidden', timeout: 30000 });
  await page.evaluate(async fixtures => {
    const { ha } = await import('/js/devices/devices-panel.js');
    const { state } = await import('/js/core/state/state.js');
    const { entities } = await import('/js/renderer/scene/scene.js');
    const { selectEntity } = await import('/js/editor/editor.js');
    const floors = await import('/js/features/floors/floors.js');
    for (const [entity_id, value, friendly_name, unit_of_measurement, extra] of fixtures) {
      ha.states.set(entity_id, { entity_id, state: value,
        attributes: { friendly_name, unit_of_measurement, ...(extra || {}) } });
    }
    const emit = (id, value, attributes) => {
      const old = ha.states.get(id);
      const next = { ...old, state: value,
        ...(attributes ? { attributes: { ...old?.attributes, ...attributes } } : {}) };
      ha.states.set(id, next);
      for (const fn of ha.listeners) fn(id, next, old, {});
    };
    window.qa = { ha, state, floors, entities, emit, calls: [], services: [],
      select: id => selectEntity(entities.get(id)) };
    ha.send = async message => {
      if (message.type !== 'call_service') return [];
      qa.calls.push([message.domain, message.service, message.target.entity_id]);
      qa.services.push([message.domain, message.service, message.service_data, message.target.entity_id]);
      return [];
    };
    ha.ready = true;
    ha._setStatus('connected');
    for (const fn of ha.listeners) fn(null, null, null, { full: true });
  }, fixtures);
  await page.waitForFunction(() => qa.floors.isFloorSceneReady());
}

async function openLaundryCard(page) {
  await page.click('#mode-tabs [data-mode=devices]');
  await page.click('#room-deck [data-device="model:laundry"]');
  const panel = page.locator('#device-card-dialog[open] #furniture-control-panel');
  await panel.waitFor();
  return panel;
}

async function roomPower(page, enabled) {
  await page.evaluate(() => {
    const close = document.getElementById('furniture-control-close');
    if (close?.closest('#device-card-dialog[open]')) close.click();
  });
  await page.locator('#device-card-dialog[open]').waitFor({ state: 'detached' });
  await page.click('#mode-tabs [data-mode=devices]');
  await page.click('#room-deck [data-room="洗衣区"] h2');
  const buttons = page.locator('#room-power[open] footer button');
  await buttons.nth(enabled ? 0 : 1).click();
  await page.waitForFunction(prefix => document.querySelector('#room-power p')?.textContent.startsWith(prefix),
    enabled ? '开启' : '关闭');
  const text = await page.innerText('#room-power p');
  await page.click('#room-power header button');
  await page.locator('#room-power[open]').waitFor({ state: 'detached' });
  return text;
}

test('双筒卡片读数、来源标签、电源按钮与默认关闭的房间批控', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const context = await newSQLiteContext(browser, { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  t.after(() => context.close());
  seedSQLite(context, floorData(commonBindings, false));
  const page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(10000);
  await boot(page);
  const panel = await openLaundryCard(page);
  assert.equal(await panel.locator('.laundry-drum').count(), 2);
  assert.equal(await panel.locator('[data-laundry-reading]').count(), 40);
  assert.match(await page.locator('#furniture-control-status').innerText(), /已连接/);
  assert.equal(await panel.locator('.laundry-source').innerText(), '混合来源');
  const reading = async (role, text) => {
    const value = panel.locator('[data-laundry-reading="' + role + '"] strong');
    await value.waitFor();
    assert.equal(await value.innerText(), text, role);
  };
  await reading('upper.status', '洗涤中');
  await reading('upper.progress', '45 %');
  await reading('lower.power', '已开启');
  await reading('lower.door', '已关闭');
  await reading('lower.errorCode', '正常');
  assert.equal(await panel.locator('#laundry-power-upper').innerText(), '开启电源');
  assert.equal(await panel.locator('#laundry-power-lower').innerText(), '关闭电源');
  await page.evaluate(() => qa.emit('sensor.cloud_db_error', 'E3'));
  await reading('lower.errorCode', '故障 · E3');
  assert.match(await panel.locator('[data-laundry-drum=lower] .laundry-drum-summary').innerText(), /故障/);
  await page.click('#laundry-power-upper');
  await page.waitForFunction(() => qa.calls.length === 1);
  assert.deepEqual(await page.evaluate(() => qa.calls.splice(0)), [['switch', 'turn_on', upperPower]]);
  await page.click('#furniture-control-close');
  assert.match(await roomPower(page, true), /开启 1 台 · 跳过 2/);
  assert.deepEqual(await page.evaluate(() => qa.calls.splice(0)), [['switch', 'turn_on', 'switch.plug']]);
  assert.deepEqual(errors, []);
});

test('记录级开启后仅绑定电源参与房间批控', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const context = await newSQLiteContext(browser, { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  t.after(() => context.close());
  const lowerOnly = { 'upper.status': 'sensor.wash_dc_status', 'lower.power': lowerPower };
  seedSQLite(context, floorData(lowerOnly, true, devices.slice(1)));
  const page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(10000);
  await boot(page);
  const panel = await openLaundryCard(page);
  assert.equal(await panel.locator('#laundry-power-lower').innerText(), '关闭电源');
  assert.equal(await panel.locator('#laundry-power-upper').count(), 0, '上筒仅有只读状态，无电源按钮');
  await page.click('#furniture-control-close');
  assert.match(await roomPower(page, true), /开启 2 台/);
  assert.deepEqual(await page.evaluate(() => qa.calls.splice(0)),
    [['switch', 'turn_on', lowerPower], ['switch', 'turn_on', 'switch.plug']].sort());
  assert.match(await roomPower(page, false), /关闭 2 台/);
  assert.deepEqual(await page.evaluate(() => qa.calls.splice(0)),
    [['switch', 'turn_off', lowerPower], ['switch', 'turn_off', 'switch.plug']].sort());
  assert.deepEqual(errors, []);
});

test('双筒参数控件按可写选项与童锁状态发送 select/lock 指令', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const context = await newSQLiteContext(browser, { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  t.after(() => context.close());
  seedSQLite(context, floorData(commonBindings, false));
  const page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(10000);
  await boot(page);
  const panel = await openLaundryCard(page);
  const program = panel.locator('#laundry-param-upper-program');
  assert.deepEqual(await program.locator('option').allTextContents(), ['cotton', 'quick', 'eco']);
  assert.equal(await program.inputValue(), 'cotton');
  assert.equal(await panel.locator('#laundry-param-lower-program').inputValue(), 'cotton');
  assert.equal(await panel.locator('#laundry-param-upper-temperature').inputValue(), '40');
  assert.equal(await panel.locator('#laundry-param-lower-childLock').count(), 0);
  await program.selectOption('quick');
  await page.waitForFunction(() => qa.services.length === 1);
  assert.deepEqual(await page.evaluate(() => qa.services.splice(0)),
    [['select', 'select_option', { option: 'quick' }, upperProgram]]);
  await page.waitForFunction(() => document.getElementById('laundry-param-upper-program')?.value === 'cotton');
  // 选项由 HA 实时更新后卡片重建，旧选项不再可选。
  await page.evaluate(() => qa.emit('select.wash_dc_program', 'eco', { options: ['eco', 'spin'] }));
  await page.waitForFunction(() =>
    [...document.querySelectorAll('#laundry-param-upper-program option')].map(o => o.value).join(',') === 'eco,spin');
  assert.equal(await program.inputValue(), 'eco');
  await program.selectOption('spin');
  await page.waitForFunction(() => qa.services.length === 1);
  assert.deepEqual(await page.evaluate(() => qa.services.splice(0)),
    [['select', 'select_option', { option: 'spin' }, upperProgram]]);
  const lock = panel.locator('#laundry-lock-lower');
  assert.equal(await lock.innerText(), '锁定童锁');
  await lock.click();
  await page.waitForFunction(() => qa.services.length === 1);
  assert.deepEqual(await page.evaluate(() => qa.services.splice(0)),
    [['lock', 'lock', {}, lowerChildLock]]);
  await page.evaluate(() => qa.emit('lock.wash_db_child_lock', 'locked'));
  await page.waitForFunction(() => document.getElementById('laundry-lock-lower')?.textContent === '解除童锁');
  await lock.click();
  await page.waitForFunction(() => qa.services.length === 1);
  assert.deepEqual(await page.evaluate(() => qa.services.splice(0)),
    [['lock', 'unlock', {}, lowerChildLock]]);
  assert.equal(await panel.locator('#laundry-param-upper-progress').count(), 0, '只读角色不生成写入控件');
  assert.equal(await panel.locator('#laundry-param-lower-door').count(), 0);
  assert.deepEqual(errors, []);
});
