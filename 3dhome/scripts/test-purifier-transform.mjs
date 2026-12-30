import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from 'playwright';
import { DEVICE_MODELS, DEVICE_MODEL_Y_BOUNDS, deviceInstallationRange } from '../js/domain/devices/device-presentation.js';
import { cachedModel } from '../js/renderer/geometry/model-parts.js';
import { whiteDevices } from '../js/devices/models/white-devices.js';
import { applySelectionResize, captureSelectionResize } from '../js/editor/transform/selection-resize.js';
import { newSQLiteContext, seedSQLite } from './sqlite-browser-fixture.mjs';

const fan = { type: 'fan', modelId: 'air-purifier-white', layerId: 'env', y: 0, rotY: .21 };
const devices = [
  { ...fan, id: 'purifier', name: '净化器', x: -.6, z: 0, entityId: 'fan.purifier', scale: { x: 1.1, y: 1.2, z: .9 } },
  { ...fan, id: 'flat', name: '旧净化器', x: 1.4, z: -.8, scale: { x: 1.3, y: .001, z: .8 } },
];

test('floor and ceiling models resize flush with the mounting plane, not through the opposite plane', () => {
  const floorHeight = 2.4;
  for (const { id, mount } of DEVICE_MODELS) {
    if (!['floor', 'ceiling'].includes(mount)) continue;
    const object = cachedModel(whiteDevices.get(id));
    object.userData = { kind: 'device', modelId: id };
    object.rotation.y = .4;
    object.position.y = mount === 'floor' ? 0 : floorHeight;
    const start = captureSelectionResize(object, { plan: false, floorHeight });
    applySelectionResize(start, { axis: 'x', distance: .2 });
    assert.equal(object.scale.y, 1, id + ' horizontal stretch');
    applySelectionResize(start, { factor: 1.2 });
    assert.deepEqual(object.scale.toArray(), [1.2, 1.2, 1.2], id);
    applySelectionResize(start, { factor: 1000 });
    const [bottom, top] = DEVICE_MODEL_Y_BOUNDS[id];
    const max = floorHeight / (top - bottom);
    assert.ok(object.scale.toArray().every(value => Math.abs(value - max) < 1e-8), id + ' proportional limit');
    const range = deviceInstallationRange({ modelId: id, scale: object.scale }, floorHeight);
    assert.ok(Math.abs(range.min - object.position.y) < 1e-8 && Math.abs(range.max - object.position.y) < 1e-8, id);
  }
});

test('a corner drag on an old flat model cannot inflate its footprint a hundredfold', () => {
  const { modelId, scale } = devices[1];
  const object = cachedModel(whiteDevices.get(modelId));
  object.userData = { kind: 'device', modelId };
  object.scale.copy(scale);
  applySelectionResize(captureSelectionResize(object, { plan: true }), { factor: 1.25 });
  assert.deepEqual(object.scale.toArray(), [scale.x * 1.25, scale.y * 1.25, scale.z * 1.25]);
});

async function drag(page, cdp, selector, dx, dy) {
  const target = page.locator(selector);
  await target.waitFor();
  const { x, y } = await target.evaluate(async el => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const r = el.getBoundingClientRect();
    const x = r.x + r.width / 2, y = r.y + r.height / 2;
    const hit = document.elementFromPoint(x, y);
    if (!el.contains(hit)) throw new Error('Drag target ' + (el.dataset.resizeHandle || 'frame') +
      ' is obscured at ' + [x, y] + ' by ' + (hit?.id || hit?.className));
    return { x, y };
  });
  if (cdp) {
    const send = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    await send('touchStart', { x, y });
    for (let i = 1; i <= 5; i++) await send('touchMove', { x: x + dx * i / 5, y: y + dy * i / 5 });
    await send('touchEnd');
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 5 });
    await page.mouse.up();
  }
}

test('floor-mounted purifier: move, resize, restore a flattened model, undo and reload', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  for (const [width, height, hasTouch] of [[1440, 900, false], [1024, 768, true]]) {
    await t.test(hasTouch ? 'tablet touch' : 'desktop mouse', async t => {
      const context = await newSQLiteContext(browser, { viewport: { width, height }, hasTouch, reducedMotion: 'reduce' });
      t.after(() => context.close());
      seedSQLite(context, { version: 5, activeFloorId: 'home', floors: [{
        id: 'home', name: '一层', floorHeight: 2.4, devices,
        floorBounds: { minX: -3, maxX: 3, minZ: -2.5, maxZ: 2.5 },
      }] });
      const page = await context.newPage(), errors = [];
      page.on('pageerror', error => errors.push(error.message));
      let serviceCalls = 0;
      await page.exposeFunction('recordServiceCall', () => { serviceCalls++; });
      page.setDefaultTimeout(9000);
      const cdp = hasTouch && await context.newCDPSession(page);
      const press = selector => hasTouch ? page.tap(selector) : page.click(selector);
      const ready = () => page.locator('#boot-loader').waitFor({ state: 'hidden', timeout: 30000 });
      const read = (id = 'purifier') => page.evaluate(async id => {
        const { state } = await import('/js/core/state/state.js');
        const { entities } = await import('/js/renderer/scene/scene.js');
        const { x, y, z, scale } = state.devices.find(d => d.id === id);
        const object = entities.get(id);
        if (object.scale.y !== scale.y || object.position.y !== y) throw new Error('model and device disagree');
        return { x, y, z, scale };
      }, id);
      const select = async id => {
        // The floor list works even when an old flattened mesh is hard to pick.
        if (await page.isVisible('#editor-inspector-toggle[aria-expanded=false]')) await press('#editor-inspector-toggle');
        await press('#editor-floor-devices-toggle');
        await press('#editor-floor-device-items [data-id=' + id + '] [data-properties]');
        await page.locator('#selection-frame[data-entity-id=' + id + ']').waitFor();
      };
      await page.goto('/');
      await ready();
      await page.evaluate(async () => {
        const { ha } = await import('/js/devices/devices-panel.js');
        ha.ready = true; ha.status = 'connected';
        ha.states.set('fan.purifier', { entity_id: 'fan.purifier', state: 'off', attributes: {} });
        ha.callService = window.recordServiceCall;
        for (const listener of ha.listeners) listener(null, null, null, { full: true });
      });
      await press('#btn-edit-toggle');
      let resized;
      for (const mode of ['3d', 'plan']) {
        if (mode === 'plan') await press('#btn-view-plan');
        await page.waitForFunction(async mode => {
          const { state } = await import('/js/core/state/state.js');
          return state.viewMode === mode && !state.viewTweening;
        }, mode);
        if (!await page.isVisible('#selection-frame[data-entity-id=purifier]')) await select('purifier');
        const before = await read();
        assert.equal(before.y, 0);
        assert.ok(await page.isHidden('#device-restore-height'));
        await drag(page, cdp, '.selection-frame-box', 36, 18);
        const moved = await read();
        assert.ok(Math.hypot(moved.x - before.x, moved.z - before.z) > .05, mode + ' move');
        assert.equal(moved.y, 0);
        assert.deepEqual(moved.scale, before.scale, mode + ' move preserves shape');
        await press('#btn-undo');
        assert.deepEqual(await read(), before);
        await press('#btn-redo');
        assert.deepEqual(await read(), moved);
        await drag(page, cdp, '[data-resize-handle=n]', 0, -28);
        const stretched = await read();
        assert.equal(stretched.y, 0);
        if (mode === '3d') assert.ok(stretched.scale.y > moved.scale.y, '3D height can grow at y=0');
        else {
          assert.equal(stretched.scale.y, moved.scale.y, 'plan edges preserve height');
          assert.notDeepEqual(stretched.scale, moved.scale);
        }
        await drag(page, cdp, '[data-resize-handle=nw]', -14, -14);
        resized = await read();
        assert.equal(resized.y, 0);
        assert.ok(resized.scale.y > stretched.scale.y, mode + ' proportional resize');
        for (const axis of ['x', 'z']) {
          assert.ok(Math.abs(resized.scale[axis] / stretched.scale[axis] - resized.scale.y / stretched.scale.y) < 1e-6);
        }
        await press('#btn-undo');
        assert.deepEqual(await read(), stretched);
        await press('#btn-redo');
        assert.deepEqual(await read(), resized);
      }
      await select('flat');
      const flat = await read('flat');
      assert.deepEqual(flat.scale, devices[1].scale, 'loading a flat custom scale does not silently rewrite it');
      await press('#device-restore-height');
      const restored = { ...flat, scale: { ...flat.scale, y: 1 } };
      assert.deepEqual(await read('flat'), restored);
      assert.ok(await page.isHidden('#device-restore-height'));
      await press('#btn-undo');
      assert.deepEqual(await read('flat'), flat);
      await press('#btn-redo');
      assert.deepEqual(await read('flat'), restored);
      await Promise.all([
        page.waitForResponse(r => r.url().endsWith('/api/layout') && r.request().method() === 'PUT' && r.ok()),
        press('#btn-save'),
      ]);
      await page.reload();
      await ready();
      assert.deepEqual(await read(), resized);
      assert.deepEqual(await read('flat'), restored);
      assert.equal(serviceCalls, 0, 'editing and recovery never control the fan');
      assert.deepEqual(errors, []);
    });
  }
});
