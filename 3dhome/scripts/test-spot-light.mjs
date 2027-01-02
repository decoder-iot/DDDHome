import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { deviceModel } from '../js/domain/devices/registry.js';
import { lightProfile } from '../js/domain/devices/light-profile.js';
import { validateDevicePresentation } from '../js/domain/devices/device-presentation.js';
import { lineShapeOf, lineBeamDirAt } from '../js/renderer/lighting/light-lines.js';
import { newSQLiteContext, seedSQLite } from './sqlite-browser-fixture.mjs';

const near = (a, b, msg, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${msg}: ${a} vs ${b}`);

test('筒/射灯共享环形片元光源契约与光束收放', () => {
  assert.equal(deviceModel('downlight-white').name, '基础白模筒/射灯');
  const dev = { id: 'spot', type: 'light', modelId: 'downlight-white', x: 0, y: 2.6, z: 0,
    on: true, brightness: 100, kelvin: 4000 };
  const p = lightProfile(dev);
  assert.equal(p.shape, 'ring');
  near(p.size.r, .045, 'emitting disc radius');
  near(p.origin.y, 2.6 - .08, 'preset drop');
  assert.deepEqual(p.beam.dir, [0, -1, 0]);
  near(p.beam.cos, Math.cos(30 * Math.PI / 180), '60-degree full cone');
  assert.equal(p.beam.sweep, 0);
  assert.deepEqual(lineShapeOf(p), { shapeCode: 2, a: .045, b: .045, round: 0, open: 0 });

  const inward = lightProfile({ ...dev, light: { beam: { angle: 60, sweep: 25 } } });
  near(inward.beam.sweep, 25 * Math.PI / 180, 'sweep parsed for ring disc');
  // At t=0 (+X rim), inward sweep tilts the cone axis toward -X (disc centre).
  assert.ok(lineBeamDirAt(inward, 0)[0] < 0, 'inward sweep aims toward the disc axis');
  const outward = lightProfile({ ...dev, light: { beam: { angle: 60, sweep: -25 } } });
  assert.ok(lineBeamDirAt(outward, 0)[0] > 0, 'outward sweep aims away from the axis');
  assert.doesNotThrow(() => validateDevicePresentation({ ...dev, rotX: .2, rotZ: .3,
    light: { beam: { angle: 60, sweep: 23 } } }));
});

test('筒/射灯：面板姿态与收放、圆盘积分与光色渲染', async t => {
  const browser = await chromium.launch({ args: ['--enable-gpu'] });
  t.after(() => browser.close());
  const context = await newSQLiteContext(browser, { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  t.after(() => context.close());
  seedSQLite(context, {
    version: 5, activeFloorId: 'main', idSeq: 100,
    floors: [{
      id: 'main', name: '一层', floorBounds: { minX: -4, maxX: 4, minZ: -3, maxZ: 3 },
      devices: [
        { id: 'spot', type: 'light', name: '筒射灯', modelId: 'downlight-white', layerId: 'lighting',
          x: 0, y: 2.6, z: 0, on: true, brightness: 100, kelvin: 4000, entityId: 'light.spot' },
        { id: 'strip', type: 'light', name: '灯带', modelId: 'light-strip-white', layerId: 'lighting',
          x: -1.5, y: 2.5, z: -1, on: true, brightness: 100, kelvin: 3300 },
      ],
    }],
  });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(15000);
  await page.goto('/');
  await page.locator('#boot-loader').waitFor({ state: 'hidden', timeout: 30000 });
  await page.evaluate(async () => {
    const { state } = await import('/js/core/state/state.js');
    const scene = await import('/js/renderer/scene/scene.js');
    const { ha } = await import('/js/devices/devices-panel.js');
    window.qa = {
      state, scene, ha,
      profile: await import('/js/domain/devices/light-profile.js'),
      models: await import('/js/devices/device-models.js'),
      ll: await import('/js/renderer/lighting/light-lines.js'),
      editor: await import('/js/editor/editor.js'),
      dev: id => state.devices.find(d => d.id === id),
      slot: () => qa.ll.activeLineSources().findIndex(s => s.key === 'spot'),
      emit: (entity_id, attributes, status = 'on') => {
        const event = { entity_id, attributes, state: status };
        ha.states.set(entity_id, event);
        for (const listener of ha.listeners) listener(entity_id, event);
      },
    };
    qa.emit('light.spot', { supported_color_modes: ['rgb', 'color_temp'], color_mode: 'rgb', rgb_color: [255, 0, 0], brightness: 255 });
  });
  await page.waitForFunction(() => {
    const i = qa.slot();
    return i >= 0 && qa.ll.lineUniforms.uLineColor.value[i].x > .9 && qa.ll.lineUniforms.uLineColor.value[i].y < .1;
  });
  const initial = await page.evaluate(() => {
    const i = qa.slot(), root = qa.models.getDeviceModel('spot');
    const emitters = [];
    root.traverse(c => { if (c.userData.deviceEmitter) emitters.push({
      rgb: c.material.emissive.toArray(), intensity: c.material.emissiveIntensity, own: !!c.userData.ownMaterial }); });
    return {
      shape: qa.ll.lineUniforms.uLineShape.value[i].toArray(),
      color: qa.ll.lineUniforms.uLineColor.value[i].toArray(),
      inPointLights: qa.scene.deviceLights.has('spot'),
      emitters,
    };
  });
  assert.deepEqual(initial.shape, [2, .045, .045, 0], 'disc reaches the same 48-point shader');
  assert.ok(initial.color[0] > .9 && initial.color[1] < .1, 'shader colour follows live RGB');
  assert.equal(initial.inPointLights, false, 'no separate PointLight for the disc');
  assert.equal(initial.emitters.length, 1);
  assert.ok(initial.emitters[0].own && initial.emitters[0].rgb[0] > .9, 'emissive follows the same colour path as strips');

  await page.click('#btn-edit-toggle');
  await page.evaluate(async () => {
    qa.editor.selectEntity(qa.scene.entities.get('spot'));
    (await import('/js/editor/inspector/device-inspector.js')).syncDeviceInspector();
  });
  await page.locator('#device-pose-field').waitFor({ state: 'visible' });
  assert.equal(await page.locator('#device-beam-sweep').isVisible(), true);
  assert.equal(await page.locator('#device-beam-angle').inputValue(), '60');
  assert.match(await page.locator('#device-model-source').innerText(), /圆盘光/);

  await page.locator('#device-beam-sweep').fill('25');
  await page.locator('#device-beam-sweep').press('Tab');
  await page.waitForFunction(() => Math.abs(qa.ll.lineUniforms.uLineBeamSweep.value[qa.slot()] - 25 * Math.PI / 180) < 1e-6);
  assert.equal(await page.evaluate(() => qa.dev('spot').light.beam.sweep), 25);

  await page.click('#device-pose-field [data-pose=vertical]');
  await page.waitForFunction(() => qa.ll.lineUniforms.uLineAxisX.value[qa.slot()].y > .9);
  assert.equal(await page.evaluate(() => qa.dev('spot').rotZ), Math.PI / 2);
  await page.click('#btn-undo');
  assert.equal(await page.evaluate(() => qa.dev('spot').rotZ), undefined, 'undo restores the pose');
  assert.deepEqual(errors, []);
});
