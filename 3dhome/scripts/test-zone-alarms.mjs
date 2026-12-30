import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from 'playwright';
import { newSQLiteContext, seedSQLite } from './sqlite-browser-fixture.mjs';

test('安防地面跟随区域内任一报警，指定来源优先，全部解除后恢复原色', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const context = await newSQLiteContext(browser, { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const area = (id, name, x) => ({ id, name, fillColor: '#4884AC',
    points: [{ x, z: -3 }, { x: x + 4, z: -3 }, { x: x + 4, z: 3 }, { x, z: 3 }] });
  const binary = (id, modelId, x, z) => ({ id, name: id, type: 'binary_sensor', modelId,
    x, y: 1.5, z, entityId: 'binary_sensor.' + id });
  seedSQLite(context, { version: 5, activeFloorId: 'f', floors: [{
    id: 'f', name: '一楼', floorBounds: { minX: -6, maxX: 6, minZ: -3, maxZ: 3 },
    zones: [area('kitchen', '厨房', -6), area('hall', '客厅', -2),
      { ...area('study', '书房', 2), entityId: 'binary_sensor.override' }],
    devices: [
      { id: 'gas', name: '燃气安全', type: 'sensor', modelId: 'gas-safety-sensor-white',
        x: -5, y: 1.5, z: -2, entityId: 'sensor.level',
        metricBindings: { concentration: 'sensor.level', status: 'binary_sensor.gas' } },
      binary('water', 'water-leak-sensor-white', 0, 1),
      binary('smoke', 'smoke-sensor-white', -3, -2),
      binary('motion', 'motion-sensor-white', -5, 1),
      binary('radar', 'motion-sensor-white', 0, -2),
    ],
  }] });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(8000);
  await page.goto('/');
  await page.locator('#boot-loader').waitFor({ state: 'hidden', timeout: 30000 });
  await page.evaluate(async () => {
    const { ha, openPanel } = await import('/js/devices/devices-panel.js');
    const scene = await import('/js/renderer/scene/scene.js');
    const view = await import('/js/renderer/camera/view.js');
    const calls = [];
    ha.send = ha.callService = async (...args) => calls.push(args);
    ha.states.set('sensor.level', { entity_id: 'sensor.level', state: '0', attributes: { unit_of_measurement: '%LEL' } });
    const sensors = { gas: 'gas', water: 'moisture', smoke: 'smoke', motion: 'motion', radar: 'presence', override: 'motion' };
    for (const [id, device_class] of Object.entries(sensors)) {
      const entity_id = 'binary_sensor.' + id;
      ha.states.set(entity_id, { entity_id, state: 'off', attributes: { device_class } });
    }
    ha.ready = true;
    ha._setStatus('connected');
    for (const listener of ha.listeners) listener(null, null, null, { full: true });
    window.qa = { calls, openPanel, scene, view, publish(id, state) {
      const entity_id = 'binary_sensor.' + id;
      const previous = ha.states.get(entity_id);
      const next = { ...previous, state };
      ha.states.set(entity_id, next);
      for (const listener of ha.listeners) listener(entity_id, next, previous, {});
    } };
  });
  const update = (id, state) => page.evaluate(([id, state]) => window.qa.publish(id, state), [id, state]);
  const idle = '4884ac', alarm = 'ff3344', unknown = 'ffad42';
  async function check(reason, kitchen = idle, hall = idle, study = idle) {
    const fills = await page.evaluate(() => Object.fromEntries(window.qa.scene.zonesGroup.children
      .filter(mesh => mesh.visible && mesh.userData.kind === 'zone')
      .map(mesh => [mesh.userData.zoneId, mesh.material.color.getHexString()])));
    assert.deepEqual(fills, { kitchen, hall, study }, reason);
  }

  await page.click('#mode-tabs [data-mode=security]');
  await check('未报警时保留自定义填色');
  await update('motion', 'on');
  await check('人体感应仍可触发安防', alarm);
  await update('motion', 'off');
  await update('radar', 'on');
  await check('按 HA 的 presence 类型识别存在感应', idle, alarm);
  await update('radar', 'off');
  await check('人体和存在感应解除');
  await update('water', 'on');
  await check('水浸报警只影响所在区域', idle, alarm);
  await page.click('#btn-edit-toggle');
  await page.click('#btn-view-plan');
  await page.waitForFunction(() => !window.qa.view.isViewTweening() && window.qa.scene.camera.isOrthographicCamera);
  await page.evaluate(() => window.qa.openPanel('water'));
  const frame = page.locator('#selection-frame .selection-frame-box');
  await frame.waitFor();
  const box = await frame.boundingBox();
  const target = await page.evaluate(() => {
    const { camera, canvas, orbit } = window.qa.scene;
    const p = orbit.target.clone().set(-3, 0, 1).project(camera);
    return [(1 + p.x) * canvas.clientWidth / 2, (1 - p.y) * canvas.clientHeight / 2];
  });
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(...target, { steps: 12 });
  await page.mouse.up();
  await check('跨区域移动后，无需等待新的 HA 事件', alarm);
  await page.selectOption('#device-room', 'hall');
  await check('指定设备所属区域覆盖位置', idle, alarm);
  await page.selectOption('#device-room', 'study');
  await check('书房单独绑定的安防来源为 off，忽略区域内的水浸报警');
  await update('override', 'on');
  await check('书房响应手动来源', idle, idle, alarm);
  await update('override', 'off');
  await page.click('#device-area-auto');
  await check('恢复设备自动归属后按位置重新判断', alarm);
  await page.click('#btn-edit-toggle');
  await page.click('#mode-tabs [data-mode=security]');
  await update('water', 'off');
  await check('水浸报警解除');

  await update('gas', 'on');
  await check('浓度为零仍响应燃气工作状态报警', alarm);
  await update('water', 'on');
  await update('gas', 'off');
  await check('燃气解除后水浸仍报警', alarm);
  await update('smoke', 'on');
  await update('water', 'off');
  await check('水浸解除后烟雾仍报警', alarm);
  await update('smoke', 'off');
  await check('最后一项解除后恢复原色');
  await update('water', 'unavailable');
  await check('传感器不可用不应误报为正常', unknown);
  await update('gas', 'on');
  await check('另一传感器不可用不遮蔽真实报警', alarm);
  await update('gas', 'off');
  await check('报警解除后仍提示不可用', unknown);
  await update('water', 'off');
  await check('恢复在线后清除未知状态');

  await page.click('#mode-tabs [data-mode=env]');
  await page.click('#btn-edit-toggle');
  await page.evaluate(() => window.qa.openPanel('gas'));
  await page.click('#metric-role-concentration-picker-button');
  await page.click('.entity-picker-dialog[open] [data-action=unbind]');
  assert.equal(await page.inputValue('#metric-role-concentration'), '');
  assert.equal(await page.inputValue('#metric-role-status'), 'binary_sensor.gas');
  await page.click('#btn-edit-toggle');
  await page.click('#mode-tabs [data-mode=security]');
  await update('gas', 'on');
  await check('燃气只绑定报警状态也可触发', alarm);
  await update('gas', 'off');
  await check('不绑定浓度时，明确的 off 也表示解除');
  await update('gas', 'unavailable');
  await check('仅绑定的燃气报警来源不可用', unknown);
  assert.deepEqual(await page.evaluate(() => window.qa.calls), []);
  assert.deepEqual(errors, []);
});
