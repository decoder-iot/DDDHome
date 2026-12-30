import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import test from 'node:test';
import { chromium } from 'playwright';
import { Box3, Group, Raycaster, Vector3 } from 'three';
import { FURNITURE_DEVICE_DOMAINS, furnitureModel, supportsPowerFeedback } from '../js/domain/furniture/defaults.js';
import { modelWorkspace } from '../js/editor/editor-categories.js';
import { frontOffset } from '../js/domain/furniture/furniture-facing.js';
import { buildFurnitureParts } from '../js/furniture/furniture-geometry.js';
import { createPowerIndicator } from '../js/renderer/effects/power-feedback.js';
import { newSQLiteContext, seedSQLite } from './sqlite-browser-fixture.mjs';

const models = [
  { key: 'steamOven', queries: ['蒸烤箱', '烤箱', '蒸箱'], height: 45, mount: .9 },
  { key: 'dishwasher', queries: ['洗碗机'], height: 82, mount: 0 },
];
const output = process.argv.includes('--screenshots') && new URL('../tmp/kitchen-appliances/', import.meta.url);
async function savePng(name, data) {
  await mkdir(output, { recursive: true });
  await writeFile(new URL(name + '.png', output), Buffer.from(data.split(',')[1], 'base64'));
}

// A separate camera frames the stock models at their original size without
// orbit limits or HTML labels obscuring the doors in the inspection image.
async function closeup(page) {
  const image = await page.evaluate(async () => {
    const { PerspectiveCamera } = await import('three');
    const { applyLayout } = await import('/js/features/floors/floors.js');
    const { scene, renderer, canvas } = await import('/js/renderer/scene/scene.js');
    applyLayout({ version: 5, activeFloorId: 'detail', floors: [{
      id: 'detail', name: '厨电', floorBounds: { minX: -4, maxX: 4, minZ: -3, maxZ: 3 },
      furniture: [
        { id: 'oven', type: 'steamOvenWhite', x: -.39, y: 0, z: 0 },
        { id: 'wash', type: 'dishwasherWhite', x: .39, y: 0, z: 0 },
      ],
    }] });
    (await import('/js/renderer/lighting/daylight.js')).applyDaylight(13);
    const camera = new PerspectiveCamera(27, canvas.width / canvas.height, .01, 100);
    camera.position.set(.74, 1.02, 2.54);
    camera.lookAt(0, .39, 0);
    renderer.render(scene, camera);
    return canvas.toDataURL();
  });
  await savePng('kitchen-appliances', image);
}

test('厨电模型尺寸、门面及只读指示灯贴合面板', () => {
  for (const { key, height } of models) {
    const type = key + 'White';
    assert.equal(furnitureModel(key), furnitureModel(type));
    assert.equal(modelWorkspace(type), 'appliances');
    assert.equal(frontOffset(type), 90);
    assert.deepEqual(FURNITURE_DEVICE_DOMAINS[type], key === 'dishwasher'
      ? ['switch', 'sensor', 'binary_sensor'] : ['sensor', 'binary_sensor']);
    assert.ok(supportsPowerFeedback(type));
    const model = buildFurnitureParts(type);
    const bounds = new Box3().setFromObject(model, true);
    assert.ok(Math.abs(bounds.min.y) < .0001);
    assert.deepEqual(bounds.getSize(new Vector3()).toArray().map(v => Math.round(v * 1000)), [600, height * 10, 600]);
    const effect = new Group();
    createPowerIndicator(effect, key);
    const led = effect.getObjectByName('power-indicator').position;
    const ray = new Raycaster(new Vector3(led.x, led.y, 1), new Vector3(0, 0, -1));
    const surface = ray.intersectObject(model)[0].point;
    assert.ok(led.z > surface.z && led.z - surface.z < .004, key + ' 指示灯应位于屏幕前方 4 mm 以内');
  }
});

test('厨电目录搜索、拖放、调整、SQLite 重载与 HA 只读电源反馈', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  for (const [width, height, hasTouch] of [[1440, 900, false], [1024, 768, true]]) {
    await t.test(width + '×' + height, async t => {
      const context = await newSQLiteContext(browser, { viewport: { width, height }, hasTouch, reducedMotion: 'reduce' });
      t.after(() => context.close());
      seedSQLite(context, { version: 5, activeFloorId: 'f', floors: [{
        id: 'f', name: '厨房', floorBounds: { minX: -3, maxX: 3, minZ: -2, maxZ: 2 },
        devices: [{ id: 'plug', type: 'switch', name: '电源', entityId: 'switch.plug', x: 2, y: .3, z: 1 }],
      }] });
      const page = await context.newPage(), errors = [], writes = [];
      page.setDefaultTimeout(10000);
      page.on('pageerror', e => errors.push(e.message));
      await page.exposeFunction('recordWrite', () => writes.push('HA'));
      const press = selector => hasTouch ? page.tap(selector) : page.click(selector);
      const snapshot = () => page.evaluate(async () => (await import('/js/features/floors/floors.js')).captureCurrentFloorData().furniture);
      const ready = async () => {
        await page.locator('#boot-loader').waitFor({ state: 'hidden', timeout: 30000 });
        await page.evaluate(async () => {
          const { ha } = await import('/js/devices/devices-panel.js');
          const { home } = await import('/js/renderer/scene/scene.js');
          ha.send = ha.callService = () => window.recordWrite();
          ha.ready = true;
          ha._setStatus('connected');
          window.power = state => {
            const id = 'switch.plug', previous = ha.states.get(id);
            const next = { entity_id: id, state, attributes: {} };
            ha.states.set(id, next);
            for (const listener of ha.listeners) listener(id, next, previous, {});
          };
          window.lit = () => home.getObjectByName('appliance-effects')?.children
            .filter(effect => effect.getObjectByName('power-indicator')).map(effect => effect.userData.applianceId);
          window.power('on');
        });
      };
      await page.goto('/');
      await ready();
      await press('#btn-edit-toggle');
      await press('#btn-view-plan');
      await page.waitForFunction(async () => !(await import('/js/renderer/camera/view.js')).isViewTweening());
      const thumbs = new Set();
      for (const { key, queries, height, mount } of models) {
        await press('#editor-workspaces [data-workspace=appliances]');
        const type = key + 'White';
        const selector = '#catalog-grid [data-catalog-group=' + key + '] [data-furniture-type=' + type + ']';
        const tile = page.locator(selector);
        for (const query of queries) {
          await page.fill('#furniture-search', query);
          await tile.waitFor();
          assert.deepEqual(await page.locator('#catalog-grid [data-furniture-type]').evaluateAll(items =>
            items.map(item => item.dataset.furnitureType)), [type], query);
        }
        const image = tile.locator('img[src]');
        await image.evaluate(img => img.decode());
        const src = await image.getAttribute('src');
        thumbs.add(src);
        if (output && !hasTouch) await savePng(type, src);
        if (hasTouch) await tile.tap();
        else {
          await tile.hover();
          assert.equal(await tile.locator('small').textContent(), '60 × 60 × ' + height + ' cm');
          await page.mouse.down();
          await page.mouse.move(key === 'steamOven' ? 405 : 745, 440, { steps: 10 });
          await page.mouse.up();
        }
        await page.locator('#ep-feedback-device').waitFor();
        assert.equal((await snapshot()).at(-1).type, type);
        const bottom = page.locator('#ep-install-height');
        assert.equal(await bottom.inputValue(), String(mount));
        await bottom.fill(String(mount + .05));
        await bottom.blur();
        assert.equal(await page.locator('#ep-entity, #ep-device-control').count(), 0);
        assert.equal(await page.locator('#ep-kitchen-bindings select').count(), key === 'dishwasher' ? 3 : 4);
        await page.selectOption('#ep-feedback-device', 'plug');
        await press('#selection-actions [data-action=rotate]');
        assert.ok(Math.abs((await snapshot()).at(-1).rotY - Math.PI / 2) < 1e-6);
        if (!hasTouch) {
          // After the quarter turn, pulling the upper edge changes local width only.
          const edge = page.locator('#selection-frame [data-resize-handle=n][title="拉伸宽度"]');
          await edge.hover();
          const box = await edge.boundingBox();
          await page.mouse.down();
          await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - 22, { steps: 6 });
          await page.mouse.up();
          const { x, y, z } = (await snapshot()).at(-1).scale;
          assert.ok(x > 1 && y === 1 && z === 1, type);
        }
        assert.equal((await snapshot()).at(-1).y, mount + .05);
      }
      assert.equal(thumbs.size, 2, '两款缩略图应不同');
      const placed = await snapshot();
      assert.deepEqual(placed.map(item => item.type), models.map(model => model.key + 'White'));
      assert.ok(placed.every(item => item.feedbackDeviceId === 'plug' && !item.entityId));
      assert.deepEqual(await page.evaluate(() => window.lit() ?? []), [], '编辑时无指示灯');
      await Promise.all([
        page.waitForResponse(r => r.url().endsWith('/api/layout') && r.request().method() === 'PUT' && r.ok()),
        press('#btn-save'),
      ]);
      await page.reload();
      await ready();
      await press('#btn-view-3d');
      assert.deepEqual(await snapshot(), placed);
      await page.waitForFunction(() => window.lit()?.length === 2);
      assert.deepEqual(await page.evaluate(() => window.lit()), placed.map(item => item.id));
      for (const state of ['off', 'on', 'unavailable']) {
        await page.evaluate(state => window.power(state), state);
        await page.waitForFunction(count => window.lit()?.length === count, state === 'on' ? 2 : 0);
      }
      if (output && !hasTouch) await closeup(page);
      assert.deepEqual(writes, []);
      assert.deepEqual(errors, []);
    });
  }
});
