import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from 'playwright';
import { Box3, Vector3 } from 'three';
import { buildFurnitureParts } from '../js/furniture/furniture-geometry.js';
import { furnitureMount } from '../js/domain/furniture/furniture-mount.js';
import { prepareFloorHeightChange } from '../js/domain/layout/floor-height.js';
import { applySelectionResize, captureSelectionResize } from '../js/editor/transform/selection-resize.js';
import { newSQLiteContext, seedSQLite } from './sqlite-browser-fixture.mjs';

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} ≈ ${expected}`);
const models = [
  ['wallCabinetWhite', 1.5, .72],
  ['steamOvenWhite', .9, .45],
  ['dishwasherWhite', 0, .82],
];

test('bottom-mounted furniture: geometry, saved heights, both vertical handles and ceiling limits', () => {
  for (const [type, bottom, height] of models) {
    const model = buildFurnitureParts(type);
    model.userData = { type, kind: 'furniture' };
    const box = new Box3().setFromObject(model);
    near(box.min.y, 0);
    near(box.max.y, height);
    if (type === 'wallCabinetWhite') {
      const size = box.getSize(new Vector3());
      near(size.x, 1.2); near(size.z, .35);
    }
    assert.equal(furnitureMount(type).y, bottom);
    assert.equal(furnitureMount(type, 2.4, 1, 0).y, 0);
    assert.equal(furnitureMount(type, 2.4, (2.4 - .9) / height, .9).y, .9, 'a flush copy retains its exact height');
    near(furnitureMount(type, 1).y, Math.min(bottom, 1 - height));
    const oversized = furnitureMount(type, 1.2, 10, 2.6);
    near(oversized.height + oversized.y, 1.2);
    model.position.y = .74;
    const start = captureSelectionResize(model, { plan: false, objects: [model], floorHeight: 2.4 });
    for (const sign of [-1, 1]) {
      applySelectionResize(start, { axis: 'y', sign, distance: sign * 20 }, false);
      near(model.position.y, .74);
      near(new Box3().setFromObject(model).max.y, 2.4);
      near(model.scale.x, 1);
    }
    applySelectionResize(start, { factor: 80 }, false);
    near(model.scale.x, model.scale.y);
    near(model.scale.z, model.scale.y);
    near(model.position.y, .74);
    near(new Box3().setFromObject(model).max.y, 2.4);
    const floor = { furniture: [{ id: 'a', type, y: .74, scale: model.scale }] };
    assert.match(prepareFloorHeightChange(floor, 2.3).error, /安装高度/);
    assert.equal(prepareFloorHeightChange(floor, 3).floor.furniture[0].y, .74);
    model.scale.set(1, .001, 1);
    const thin = captureSelectionResize(model, { plan: true, objects: [model] });
    applySelectionResize(thin, { factor: 1.05 }, false);
    near(model.scale.x, 1.05);
    near(model.position.y, .74);
  }
  for (const legacy of ['sideboardWhite', 'counter', 'wallAcOak', 'box']) assert.equal(furnitureMount(legacy), null);
});

test('吊柜：目录别名、安装高度、拖动缩放、复制、撤销重做和 SQLite 重载', async t => {
  const browser = await chromium.launch({ args: ['--enable-gpu'] });
  t.after(() => browser.close());
  for (const hasTouch of [false, true]) {
    const viewport = hasTouch ? { width: 1024, height: 768 } : { width: 1440, height: 900 };
    await t.test(hasTouch ? 'tablet tap' : 'desktop mouse', async t => {
      const context = await newSQLiteContext(browser, { viewport, hasTouch, reducedMotion: 'reduce' });
      t.after(() => context.close());
      const floorBounds = { minX: -5, maxX: 5, minZ: -4, maxZ: 4 };
      seedSQLite(context, { version: 5, activeFloorId: 'ground', idSeq: 100, floors: [
        { id: 'ground', name: '一层', floorBounds },
        { id: 'upper', name: '二层', floorBounds, floorHeight: 3.6,
          furniture: [{ id: 'high', type: 'wallCabinetWhite', y: 2.65, x: 1, z: 1 }] },
      ] });
      const page = await context.newPage(), errors = [];
      page.on('pageerror', error => errors.push(error.message));
      page.setDefaultTimeout(12000);
      const ready = () => page.locator('#boot-loader').waitFor({ state: 'hidden', timeout: 30000 });
      const click = selector => hasTouch ? page.tap(selector) : page.click(selector);
      const furniture = () => page.evaluate(async () => {
        const { captureCurrentFloorData } = await import('/js/features/floors/floors.js');
        return captureCurrentFloorData().furniture.map(({ id, type, x, y, z, scale, rotY }) =>
          ({ id, type, x: x + 0, y, z: z + 0, scale, rotY }));
      });
      const field = page.locator('#ep-install-height');
      const setHeight = async value => { await field.fill(String(value)); await field.blur(); };
      const shot = async name => {
        if (process.argv.includes('--screenshots')) await page.screenshot({ path: `tmp/wall-cabinet/${viewport.width}-${name}.png` });
      };
      await page.goto('/');
      await ready();
      await click('#btn-edit-toggle');
      await click('#editor-workspaces [data-workspace=furnish]');
      const tile = '#catalog-grid [data-catalog-group=cabinet] [data-furniture-type=wallCabinetWhite]';
      for (const word of ['吊柜', '挂柜', '壁柜']) {
        await page.fill('#furniture-search', word);
        assert.equal(await page.locator(tile + '.catalog-match').count(), 1, word);
      }
      await page.locator(tile + ' img[src]').evaluate(img => img.decode());
      await shot('search');
      if (hasTouch) await click(tile);
      else {
        await page.hover(tile);
        await page.mouse.down();
        await page.mouse.move(540, 430, { steps: 8 });
        await page.mouse.up();
      }
      await field.waitFor({ state: 'visible' });
      assert.match(await page.locator('label[for=ep-install-height]').innerText(), /柜底离地/);
      assert.equal(await field.inputValue(), '1.5');
      assert.equal(await field.getAttribute('max'), '1.68');
      const [placed] = await furniture();
      assert.equal(placed.type, 'wallCabinetWhite');
      assert.equal(placed.y, 1.5);
      for (const value of [-.01, 1.69]) {
        await setHeight(value);
        assert.equal(await field.getAttribute('aria-invalid'), 'true');
        assert.deepEqual(await furniture(), [placed]);
        await click('#ep-install-height-error button');
        assert.equal(await field.inputValue(), '1.5');
      }
      await setHeight(1.32);
      assert.equal((await furniture())[0].y, 1.32);
      await click('#btn-undo');
      assert.deepEqual(await furniture(), [placed]);
      await click('#btn-redo');
      assert.equal(await field.inputValue(), '1.32');
      await shot('height');

      if (!hasTouch) {
        const drag = async (selector, dx, dy) => {
          const box = await page.locator(selector).boundingBox();
          const x = box.x + box.width / 2, y = box.y + box.height / 2;
          await page.mouse.move(x, y);
          await page.mouse.down();
          await page.mouse.move(x + dx, y + dy, { steps: 8 });
          await page.mouse.up();
        };
        await drag('#selection-frame .selection-frame-box', 80, 46);
        const [moved] = await furniture();
        assert.ok(Math.hypot(moved.x - placed.x, moved.z - placed.z) > .1);
        assert.equal(moved.y, 1.32);
        await drag('[data-resize-handle=se]', 130, 110);
        const [resized] = await furniture();
        near(resized.scale.y, 1.5);
        assert.equal(resized.y, 1.32);
        assert.equal(await field.getAttribute('max'), '1.32');
        await click('#btn-undo');
        assert.deepEqual(await furniture(), [moved]);
        await click('#btn-redo');
        assert.deepEqual(await furniture(), [resized]);
      }
      await click('#selection-action-duplicate');
      const copied = await furniture();
      assert.equal(copied.length, 2);
      assert.notEqual(copied[0].id, copied[1].id);
      assert.deepEqual(copied[0].scale, copied[1].scale);
      assert.deepEqual(copied.map(item => item.y), [1.32, 1.32]);
      await click('#btn-undo');
      assert.deepEqual(await furniture(), copied.slice(0, 1));
      await click('#btn-redo');
      assert.deepEqual(await furniture(), copied);
      await page.fill('#editor-floor-height', '2');
      await click('#editor-floor-height-apply');
      assert.match(await page.locator('#editor-floor-height-error').innerText(), /吊柜/);
      assert.deepEqual(await furniture(), copied);
      await page.fill('#editor-floor-height', '2.8');
      await click('#editor-floor-height-apply');
      assert.deepEqual(await furniture(), copied);
      assert.equal(await page.evaluate(async () => (await import('/js/core/state/state.js')).state.floorHeight), 2.8);
      await Promise.all([
        page.waitForResponse(r => r.url().endsWith('/api/layout') && r.request().method() === 'PUT' && r.ok()),
        click('#btn-save'),
      ]);
      await page.reload();
      await ready();
      assert.deepEqual(await furniture(), copied);
      const upperY = await page.evaluate(async () => {
        const { showAllFloorsView } = await import('/js/features/floors/floors.js');
        const { home } = await import('/js/renderer/scene/scene.js');
        showAllFloorsView();
        const upper = home.children.find(item => item.userData.floorId === 'upper');
        return upper.children.find(item => item.userData.sourceId === 'high').position.y;
      });
      assert.equal(upperY, 2.65, 'All respects the other floor’s own height');
      assert.deepEqual(errors, []);
    });
  }
});
