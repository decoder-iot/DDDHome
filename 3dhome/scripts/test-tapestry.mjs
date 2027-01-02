import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from 'playwright';
import { Box3, Vector3 } from 'three';
import { buildFurnitureParts, applyFurnitureShape } from '../js/furniture/furniture-geometry.js';
import { FURNITURE_CATALOG, FURNITURE_GROUPS, furnitureModel } from '../js/domain/furniture/defaults.js';
import { furnitureMount, furnitureSizeSpec } from '../js/domain/furniture/furniture-mount.js';
import { prepareFloorHeightChange } from '../js/domain/layout/floor-height.js';
import { applySelectionResize, captureSelectionResize } from '../js/editor/transform/selection-resize.js';
import { newSQLiteContext, seedSQLite } from './sqlite-browser-fixture.mjs';

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} ≈ ${expected}`);

test('tapestry: catalog, upright geometry, bottom mount, numeric size and ceiling limits', () => {
  assert.equal(furnitureModel('tapestry')?.key, 'tapestry');
  assert.equal(FURNITURE_CATALOG.find(item => item.type === 'tapestry')?.name, '挂毯');
  assert.equal(FURNITURE_GROUPS.find(group => group.id === 'wallDecor')?.name, '墙面装饰');

  const model = buildFurnitureParts('tapestryWhite');
  model.userData = { type: 'tapestryWhite', kind: 'furniture' };
  const box = new Box3().setFromObject(model);
  const size = box.getSize(new Vector3());
  near(size.x, 1.78); near(size.y, 1.3); near(size.z, .023);
  near(box.min.y, 0);
  near(box.max.y, 1.3);

  const mount = furnitureMount('tapestryWhite', 2.8);
  near(mount.y, 1); near(mount.height, 1.3); near(mount.maxY, 1.5);
  near(furnitureMount('tapestryWhite', 2).y, .7, 'saved height is clamped when the floor is too low');
  const spec = furnitureSizeSpec('tapestryWhite');
  assert.deepEqual(spec, { bottom: 1, height: 1.3, width: 1.78, depth: .023, sizeInputs: true });
  assert.equal(furnitureSizeSpec('wallCabinetWhite'), null);
  assert.equal(furnitureSizeSpec('rugWhite'), null);

  model.scale.set(1.2, .5, 2);
  near(spec.width * model.scale.x, 2.136);
  near(spec.height * model.scale.y, .65);
  near(spec.depth * model.scale.z, .046);

  model.position.y = 1.2;
  const start = captureSelectionResize(model, { plan: false, objects: [model], floorHeight: 2.8 });
  applySelectionResize(start, { axis: 'y', sign: 1, distance: 20 }, false);
  near(model.position.y, 1.2);
  near(new Box3().setFromObject(model).max.y, 2.8);
  applySelectionResize(start, { axis: 'x', sign: 1, distance: 1 }, false);
  near(model.position.y, 1.2);
  applySelectionResize(start, { factor: 80 }, false);
  near(new Box3().setFromObject(model).max.y, 2.8);
  near(model.position.y, 1.2);

  const floor = { furniture: [{ id: 'a', type: 'tapestryWhite', y: 1.3, scale: { x: 1, y: 1, z: 1 } }] };
  assert.match(prepareFloorHeightChange(floor, 2.3).error, /安装高度/);
  assert.equal(prepareFloorHeightChange(floor, 3).floor.furniture[0].y, 1.3);
});

test('地毯与挂毯：直角矩形、R 角拉满与椭圆轮廓', () => {
  for (const [type, upright] of [['rugWhite', false], ['tapestryWhite', true]]) {
    const plane = model => upright ? [0, 1] : [0, 2];
    const [px, py] = plane(type);
    const vertices = opts => {
      const part = buildFurnitureParts(type, opts).children[0];
      const pos = part.geometry.attributes.position;
      const out = [];
      for (let i = 0; i < pos.count; i++) out.push([pos.getX(i), pos.getY(i), pos.getZ(i)]);
      return out;
    };
    const sharp = vertices({ rounding: 0 });
    assert.ok(sharp.some(v => Math.abs(v[px]) > .88 && Math.abs(v[py]) > .63), `${type} sharp corner`);
    for (const opts of [{ rounding: 0 }, { rounding: 1 }, { oval: true }]) {
      const size = new Box3().setFromObject(buildFurnitureParts(type, opts)).getSize(new Vector3());
      const dims = [size.x, upright ? size.y : size.z, upright ? size.z : size.y];
      for (const [actual, expected] of dims.map((v, i) => [v, [1.78, 1.3, .023][i]])) {
        assert.ok(Math.abs(actual - expected) < 2e-3, `${type} ${JSON.stringify(opts)}: ${actual} ≈ ${expected}`);
      }
    }
    const ellipseNorm = v => (v[px] / .89) ** 2 + (v[py] / .65) ** 2;
    const stadium = vertices({ rounding: 1 });
    assert.ok(!stadium.some(v => Math.abs(v[px]) > .5 && Math.abs(v[py]) > .6), `${type} full R has no square corner`);
    assert.ok(stadium.some(v => ellipseNorm(v) > 1.05), `${type} full R keeps a straight top`);
    const oval = vertices({ oval: true });
    assert.ok(!oval.some(v => Math.abs(v[px]) > .5 && Math.abs(v[py]) > .6), `${type} oval has no square corner`);
    for (const v of oval) assert.ok(ellipseNorm(v) < 1.02, `${type} oval fits its ellipse (${ellipseNorm(v)})`);
  }
});

test('地毯旧存档保持圆角，新放置与 R=0 为直角，形状字段随应用重建', () => {
  const corners = (type, opts) => {
    const part = buildFurnitureParts(type, opts).children[0];
    const pos = part.geometry.attributes.position;
    const out = [];
    for (let i = 0; i < pos.count; i++) out.push([pos.getX(i), pos.getY(i), pos.getZ(i)]);
    return out;
  };
  const squareCorner = list => list.some(v => Math.abs(v[0]) > .88 && Math.abs(v[2]) > .63);
  assert.ok(squareCorner(corners('rugWhite', { rounding: 0 })), 'new rug is a sharp rectangle');
  assert.ok(!squareCorner(corners('rugWhite')), 'legacy rug without rounding keeps its old rounded corners');
  const size = new Box3().setFromObject(buildFurnitureParts('rugWhite')).getSize(new Vector3());
  near(size.x, 1.78); near(size.z, 1.3);
  assert.ok(Math.abs(size.y - .023) < 2e-3, `rug thickness ${size.y} ≈ 0.023`);

  const root = buildFurnitureParts('rugWhite');
  root.userData = { type: 'rugWhite', kind: 'furniture' };
  const legacy = root.children[0].geometry.uuid;
  applyFurnitureShape(root, 'rugWhite', root.userData);
  assert.equal('rounding' in root.userData, false, 'missing rounding is not invented as 0');
  assert.equal(root.children.length, 3);
  applyFurnitureShape(root, 'rugWhite', { rounding: .5, oval: true });
  assert.equal(root.userData.rounding, .5);
  assert.equal(root.userData.oval, true);
  assert.notEqual(root.children[0].geometry.uuid, legacy, 'shape change swaps in the new geometry');
});

test('挂毯：墙面装饰货架、安装高度、宽深高数值输入与 SQLite 重载', async t => {
  const browser = await chromium.launch({ args: ['--enable-gpu'] });
  t.after(() => browser.close());
  for (const hasTouch of [false, true]) {
    const viewport = hasTouch ? { width: 1024, height: 768 } : { width: 1440, height: 900 };
    await t.test(hasTouch ? 'tablet tap' : 'desktop mouse', async t => {
      const context = await newSQLiteContext(browser, { viewport, hasTouch, reducedMotion: 'reduce' });
      t.after(() => context.close());
      seedSQLite(context, { version: 5, activeFloorId: 'ground', idSeq: 100, floors: [{
        id: 'ground', name: '一层', floorBounds: { minX: -5, maxX: 5, minZ: -4, maxZ: 4 },
      }] });
      const page = await context.newPage(), errors = [];
      page.on('pageerror', error => errors.push(error.message));
      page.setDefaultTimeout(12000);
      const ready = () => page.locator('#boot-loader').waitFor({ state: 'hidden', timeout: 30000 });
      const click = selector => hasTouch ? page.tap(selector) : page.click(selector);
      const furniture = () => page.evaluate(async () => {
        const { captureCurrentFloorData } = await import('/js/features/floors/floors.js');
        return captureCurrentFloorData().furniture.map(({ id, type, x, y, z, scale, rotY, rounding, oval }) =>
          ({ id, type, x: x + 0, y, z: z + 0, scale, rotY, rounding, oval }));
      });
      const setField = async (selector, value) => {
        const field = page.locator(selector);
        await field.fill(String(value));
        await field.blur();
      };
      await page.goto('/');
      await ready();
      await click('#btn-edit-toggle');
      await click('#editor-workspaces [data-workspace=furnish]');
      const tile = '#catalog-grid [data-catalog-group=wallDecor] [data-furniture-type=tapestryWhite]';
      await page.fill('#furniture-search', '挂毯');
      assert.equal(await page.locator(tile + '.catalog-match').count(), 1);
      await page.locator(tile + ' img[src]').evaluate(img => img.decode());
      await page.fill('#furniture-search', '');
      if (hasTouch) await click(tile);
      else {
        await page.hover(tile);
        await page.mouse.down();
        await page.mouse.move(540, 430, { steps: 8 });
        await page.mouse.up();
      }
      const install = page.locator('#ep-install-height');
      const width = page.locator('#ep-size-w'), height = page.locator('#ep-size-h'), depth = page.locator('#ep-size-d');
      await Promise.all([install, width, height, depth].map(field => field.waitFor({ state: 'visible' })));
      assert.equal(await install.inputValue(), '1');
      assert.equal(await width.inputValue(), '1.78');
      assert.equal(await height.inputValue(), '1.3');
      assert.equal(await depth.inputValue(), '0.023');
      assert.equal(await install.getAttribute('max'), '1.1');
      assert.equal(await height.getAttribute('max'), '1.4');
      const [placed] = await furniture();
      assert.equal(placed.type, 'tapestryWhite');
      assert.equal(placed.y, 1);
      assert.equal(placed.rounding, 0, 'new placements store rounding explicitly');
      assert.equal(placed.oval, undefined);

      await setField('#ep-install-height', .9);
      assert.equal((await furniture())[0].y, .9);
      assert.equal(await height.getAttribute('max'), '1.5');
      await click('#btn-undo');
      assert.deepEqual(await furniture(), [placed]);
      await click('#btn-redo');
      assert.equal((await furniture())[0].y, .9);

      await setField('#ep-size-w', 2.2);
      near((await furniture())[0].scale.x, 2.2 / 1.78);
      await setField('#ep-size-d', .05);
      near((await furniture())[0].scale.z, .05 / .023);
      await setField('#ep-size-h', 1.5);
      near((await furniture())[0].scale.y, 1.5 / 1.3);
      assert.equal(await install.getAttribute('max'), '0.9');
      await setField('#ep-size-h', 1.51);
      assert.equal(await height.getAttribute('aria-invalid'), 'true');
      near((await furniture())[0].scale.y, 1.5 / 1.3);
      await click('#ep-size-h-error button');
      assert.equal(await height.inputValue(), '1.5');

      await Promise.all([
        page.waitForResponse(r => r.url().endsWith('/api/layout') && r.request().method() === 'PUT' && r.ok()),
        click('#btn-save'),
      ]);
      await page.reload();
      await ready();
      await click('#btn-edit-toggle');
      const [saved] = await furniture();
      assert.equal(saved.type, 'tapestryWhite');
      assert.equal(saved.y, .9);
      near(saved.scale.x, 2.2 / 1.78);
      near(saved.scale.y, 1.5 / 1.3);
      near(saved.scale.z, .05 / .023);
      assert.deepEqual(errors, []);
    });
  }
});

test('地毯与挂毯：圆角 R / 椭圆控件与 SQLite 往返', async t => {
  const browser = await chromium.launch({ args: ['--enable-gpu'] });
  t.after(() => browser.close());
  const context = await newSQLiteContext(browser, { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  t.after(() => context.close());
  seedSQLite(context, { version: 5, activeFloorId: 'ground', idSeq: 100, floors: [{
    id: 'ground', name: '一层', floorBounds: { minX: -5, maxX: 5, minZ: -4, maxZ: 4 },
    furniture: [
      { id: 't1', type: 'tapestryWhite', name: '挂毯', x: -1, y: 1, z: 0, scale: { x: 1, y: 1, z: 1 } },
      { id: 'r1', type: 'rugWhite', name: '地毯', x: 1, y: 0, z: 0, scale: { x: 1, y: 1, z: 1 } },
    ],
  }] });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(12000);
  const select = id => page.evaluate(async id => {
    const { entities } = await import('/js/renderer/scene/scene.js');
    const { selectEntity } = await import('/js/editor/editor.js');
    selectEntity(entities.get(id));
  }, id);
  const furniture = () => page.evaluate(async () => {
    const { captureCurrentFloorData } = await import('/js/features/floors/floors.js');
    return captureCurrentFloorData().furniture.map(({ id, rounding, oval, scale }) => ({ id, rounding, oval, scale }));
  });
  const setField = async (selector, value) => {
    await page.locator(selector).fill(String(value));
    await page.locator(selector).press('Tab');
  };
  await page.goto('/');
  await page.locator('#boot-loader').waitFor({ state: 'hidden', timeout: 30000 });
  await page.click('#btn-edit-toggle');

  assert.equal((await furniture()).find(f => f.id === 'r1').rounding, undefined, 'old rug keeps its legacy shape');
  await select('t1');
  assert.equal(await page.locator('#ep-shape-rounding').inputValue(), '0', 'default is a sharp rectangle');
  assert.equal(await page.locator('#ep-shape-oval').isChecked(), false);
  await setField('#ep-shape-rounding', 100);
  assert.equal((await furniture()).find(f => f.id === 't1').rounding, 1);
  await setField('#ep-size-w', 1.3);
  await setField('#ep-size-h', 1.3);
  near((await furniture()).find(f => f.id === 't1').scale.x, 1.3 / 1.78);
  await page.locator('#ep-shape-oval').check();
  assert.equal((await furniture()).find(f => f.id === 't1').oval, true);
  await page.click('#btn-undo');
  assert.equal((await furniture()).find(f => f.id === 't1').oval, undefined, 'undo restores the previous shape');

  await select('r1');
  assert.equal(await page.locator('#ep-shape-rounding').inputValue(), '0');
  await setField('#ep-shape-rounding', 50);
  assert.equal((await furniture()).find(f => f.id === 'r1').rounding, .5);
  await Promise.all([
    page.waitForResponse(r => r.url().endsWith('/api/layout') && r.request().method() === 'PUT' && r.ok()),
    page.click('#btn-save'),
  ]);
  await page.reload();
  await page.locator('#boot-loader').waitFor({ state: 'hidden', timeout: 30000 });
  await page.click('#btn-edit-toggle');
  const saved = await furniture();
  assert.equal(saved.find(f => f.id === 't1').rounding, 1);
  assert.equal(saved.find(f => f.id === 'r1').rounding, .5);
  assert.deepEqual(errors, []);
});
