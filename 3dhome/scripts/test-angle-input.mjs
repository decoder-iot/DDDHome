import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { newSQLiteContext, seedSQLite } from './sqlite-browser-fixture.mjs';

const quarter = Math.PI / 2;
const fixtures = [
  { key: 'furniture', id: 'box', selector: '#ep-rot', legacy: -quarter, shown: 270 },
  { key: 'devices', id: 'strip', selector: '#device-pose-yaw', legacy: 5 * quarter, shown: 90 },
];

test('angle inputs, quarter turns and dragging share one display and preserve legacy history', async t => {
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const context = await newSQLiteContext(browser, { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  seedSQLite(context, { version: 5, revision: 1, idSeq: 100, activeFloorId: 'test', floors: [{
    id: 'test', name: '角度测试', walls: [], doors: [], windows: [], zones: [], deviceCollections: [],
    floorBounds: { minX: -4, maxX: 4, minZ: -3, maxZ: 3 },
    furniture: [{ id: 'box', type: 'box', x: -1.3, y: 0, z: 1.1, rotY: fixtures[0].legacy, scale: { x: 1.5, y: 1, z: 1.3 } }],
    devices: [{ id: 'strip', name: '模拟灯带', type: 'light', layerId: 'lighting', modelId: 'light-strip',
      x: 0, y: 1.8, z: -.9, rotY: fixtures[1].legacy, scale: { x: 2.6, y: 1, z: 1 }, on: false, brightness: 0 }],
  }] });
  const page = await context.newPage(), errors = [];
  page.setDefaultTimeout(8000);
  page.on('pageerror', error => errors.push(error.message));
  const click = selector => page.locator(selector).click();
  const db = async () => (await (await context.request.get('/api/layout')).json()).floors[0];
  const edit = async () => {
    await page.locator('#boot-loader').waitFor({ state: 'hidden' });
    await click('#btn-edit-toggle');
    await page.evaluate(async () => {
      const { state } = await import('/js/core/state/state.js');
      const { entities } = await import('/js/renderer/scene/scene.js');
      const { selectEntity } = await import('/js/editor/editor.js');
      const { historyState } = await import('/js/core/history/undo.js');
      const { captureCurrentFloorData, isFloorSceneReady } = await import('/js/features/floors/floors.js');
      window.angleTest = {
        ready: () => state.editMode && isFloorSceneReady(),
        select: id => { selectEntity(entities.get(id)); return state.gizmoMode; },
        read: key => ({
          model: state.selected.rotation.y, data: captureCurrentFloorData()[key][0].rotY,
          undo: historyState().undo, dragging: state.transformDragging,
        }),
      };
    });
    await page.waitForFunction(() => angleTest.ready());
  };
  const select = async ({ id, selector }) => {
    const mode = await page.evaluate(id => angleTest.select(id), id);
    if (selector === '#device-rotation' && !await page.locator(selector).isVisible()) await click('#control-panel .property-advanced summary');
    await page.locator(selector).waitFor({ state: 'visible' });
    if (mode !== 'rotate') await click('#selection-actions [data-action=rotate-mode]');
    await page.locator('#selection-rotation-indicator').waitFor({ state: 'visible' });
  };
  const check = async ({ key, selector }, degrees, expected = degrees * Math.PI / 180) => {
    const field = page.locator(selector);
    assert.equal(await field.evaluate(el => el.valueAsNumber), degrees, selector);
    assert.ok(await field.evaluate(el => el.checkValidity()), 'the normalized input is valid');
    await page.waitForFunction(degrees => {
      const text = document.querySelector('#selection-rotation-indicator:not([hidden]) .selection-rotation-angle')?.textContent;
      return Number(/^旋转 (\d+(?:\.\d+)?)°$/.exec(text)?.[1]) === degrees;
    }, degrees);
    const value = await page.evaluate(key => angleTest.read(key), key);
    assert.equal(value.model, value.data, 'the renderer and the live layout agree');
    assert.ok(Math.abs(value.model - expected) < 1e-9, `${selector}: ${value.model} != ${expected}`);
    return value;
  };
  await page.goto('/');
  await edit();
  for (const item of fixtures) {
    const { key, selector, legacy, shown } = item;
    const input = async (value, key = 'Tab') => {
      await page.locator(selector).fill(String(value));
      await page.locator(selector).press(key);
    };
    await select(item);
    const initial = await check(item, shown, legacy);
    await input(shown + 360);
    assert.equal((await check(item, shown, legacy)).undo, initial.undo);
    assert.equal((await db())[key][0].rotY, legacy, 'no migration while viewing or entering an equivalent angle');
    await click('#selection-action-rotate');
    const turned = (shown + 90) % 360;
    assert.equal((await check(item, turned)).undo, initial.undo + 1);
    await click('#btn-undo');
    await check(item, shown, legacy);
    await click('#btn-redo');
    await check(item, turned);
    if (turned) await input(0);
    const zero = await check(item, 0);
    await input(360);
    assert.equal((await check(item, 0)).undo, zero.undo);
    for (const degrees of [90, 180, 270, 0]) {
      await click('#selection-action-rotate');
      await check(item, degrees);
    }
    await click('#btn-undo');
    await check(item, 270);
    await click('#btn-redo');
    await check(item, 0);

    await input(450, 'Enter');
    const committed = await check(item, 90);
    await page.locator(selector).press('Tab');
    await check(item, 90);
    await input(810);
    assert.equal((await check(item, 90)).undo, committed.undo, 'equivalent turn adds no undo');
    await input(-90);
    await check(item, 270);
    await click('#btn-undo');
    await check(item, 90);
    await click('#btn-redo');
    await check(item, 270);
    await input(-.01);
    await check(item, 359.99);
    await input(269.99);
    await click('#selection-action-rotate');
    await check(item, 359.99);
    await page.screenshot({ path: `tmp/angle-input/${key}-359.99.png` });

    // A rightward drag crosses zero. The field must follow before pointerup.
    await input(0);
    const beforeDrag = await check(item, 0);
    const box = await page.locator('.selection-frame-box').boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 84, y, { steps: 8 });
    const during = await page.evaluate(key => angleTest.read(key), key);
    assert.ok(during.dragging && during.model > Math.PI && during.model < 2 * Math.PI);
    const degrees = Number((during.model * 180 / Math.PI).toFixed(3));
    assert.equal((await check(item, degrees, during.model)).undo, beforeDrag.undo);
    await page.mouse.up();
    assert.equal((await check(item, degrees, during.model)).undo, beforeDrag.undo + 1);
    await click('#btn-undo');
    await check(item, 0);
    await click('#btn-redo');
    await check(item, degrees, during.model);
    await input(450, 'Enter');
    await check(item, 90);
    await page.screenshot({ path: `tmp/angle-input/${key}-enter-450.png` });
  }
  await click('#btn-save');
  await page.locator('#autosave-indicator[data-save-state=server]').waitFor({ state: 'attached' });
  const saved = await db();
  await page.reload();
  await edit();
  for (const item of fixtures) {
    assert.equal(saved[item.key][0].rotY, quarter);
    await select(item);
    assert.equal((await check(item, 90)).undo, 0);
  }
  assert.deepEqual(errors, []);
});
