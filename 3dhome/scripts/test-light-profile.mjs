import assert from 'node:assert/strict';
import test from 'node:test';
import { lightProfile, lightOriginY, lightPreset } from '../js/domain/devices/light-profile.js';
import { lightSource } from '../js/domain/devices/light-source.js';
import { DEVICE_MODELS, deviceModel } from '../js/domain/devices/registry.js';
import { validateDevicePresentation } from '../js/domain/devices/device-presentation.js';

const near = (a, b, id) => assert.ok(Math.abs(a - b) < 1e-9, id + ': ' + a + ' ≈ ' + b);

test('legacy lightSource wrapper keeps its historical seven-field shape', () => {
  const plain = { type: 'light', modelId: null, entityId: 'switch.wall', x: 2, y: 2, z: 3, on: true, brightness: 100 };
  assert.deepEqual(lightSource(plain), { shape: 'point', x: 2, y: 2, z: 3, yaw: 0, length: 0, level: 1 });
  assert.equal(lightSource({ ...plain, type: 'switch' }), null);
  const line = { ...plain, modelId: 'light-strip-white', scale: { x: 4, y: 1, z: 1 }, rotY: .7 };
  assert.deepEqual(lightSource(line), { shape: 'line', x: 2, y: 2 - .078, z: 3, yaw: .7, length: 4, level: 1 });
});

test('every light model exposes a preset with form, shape, origin, power and beam', () => {
  const lights = DEVICE_MODELS.filter(model => model.type === 'light');
  assert.equal(lights.length, 5);
  for (const model of lights) {
    const preset = lightPreset(model.id);
    assert.ok(Object.isFrozen(preset), model.id);
    assert.equal(typeof preset.form, 'string', model.id);
    assert.ok(['point', 'line', 'rect', 'ring'].includes(preset.shape), model.id);
    assert.equal(preset.power, 1, model.id);
    assert.equal(model.light, preset, model.id);
    assert.equal(model.lightDrop, preset.origin.drop, model.id);
    assert.equal(model.mesh, true, model.id);
    assert.ok(Number.isFinite(preset.origin.drop), model.id);
  }
  assert.equal(lightPreset(null), null);
});

test('fixture origins keep v1.0.7 drops; free lights emit at placement height', () => {
  const ceiling = { type: 'light', modelId: 'ceiling-light-white', x: 0, y: 2.65, z: 0 };
  near(lightProfile(ceiling).origin.y, 2.65 - .115, 'ceiling');
  near(lightOriginY({ ...ceiling, scale: { x: 1, y: 2, z: 1 } }), 2.65 - .23, 'ceiling scaled');
  near(lightOriginY({ ...ceiling, y: .05 }), .02, 'ceiling floor clamp');

  const lamp = { type: 'light', modelId: 'table-lamp-white', x: 0, y: .75, z: 0 };
  near(lightProfile(lamp).origin.y, .75 + .28, 'table lamp');
  near(lightOriginY({ ...lamp, scale: { x: 1, y: 2, z: 1 } }), .75 + .56, 'table lamp scaled');

  // Stage 3 removed the 2.1 m clamp: a free light emits at its placement height.
  const free = { type: 'light', modelId: null, x: 0, y: 2, z: 0, floorOffset: 0 };
  near(lightOriginY(free), 2, 'free light emits at y');
  near(lightOriginY({ ...free, y: 1 }), 1, 'free light at 1 m is no longer clamped');
  near(lightOriginY({ ...free, y: .2 }), .2, 'free light honours low placement');
  near(lightOriginY({ ...free, floorOffset: 3, y: 2 }), 3.02, 'free light never drops below its storey floor');
  near(lightOriginY({ ...free, light: { offsetY: .25 } }), 2.25, 'free light honours an explicit lift');
});

test('profile carries shape, size, yaw, power and level without reading visibility', () => {
  const strip = { id: 'd1', type: 'light', modelId: 'light-strip-white', x: 1, y: 2.5, z: -1,
    scale: { x: 4, y: 1, z: 1 }, rotY: .7, on: true, brightness: 40 };
  const profile = lightProfile(strip);
  assert.ok(Object.isFrozen(profile) && Object.isFrozen(profile.origin) && Object.isFrozen(profile.size));
  assert.deepEqual({ ...profile }, {
    id: 'd1', form: 'none', shape: 'line',
    origin: { x: 1, y: 2.5 - .078, z: -1 }, size: { length: 4 }, rounding: null, yaw: .7, beam: null, power: 1, level: .4,
  });
  assert.equal(lightProfile({ ...strip, on: false }).level, 0);
  assert.equal(lightProfile({ ...strip, brightness: 0 }).level, 0);

  const loop = { ...strip, light: { shape: 'rect' }, scale: { x: 7.5, y: 5.4, z: 5.4 } };
  assert.equal(lightProfile(loop).shape, 'rect');
  assert.deepEqual({ ...lightProfile(loop).size }, { w: 7.5, d: 5.4 });
  assert.deepEqual({ ...lightProfile(loop).rounding }, { radius: 0, open: 'none' });

  const point = lightProfile({ ...strip, modelId: 'ceiling-light-white' });
  assert.equal(point.form, 'none');
  assert.equal(point.shape, 'point');
  assert.equal(point.size, null);
  assert.equal(point.rounding, null);
});

test('beam resolves from preset and device overrides, and modelHidden is not part of the profile', () => {
  const base = { id: 'w', type: 'light', modelId: 'ceiling-light-white', x: 0, y: 2.6, z: 0, on: true, brightness: 100 };
  assert.equal(lightProfile(base).beam, null);
  // A downward 60-degree cone declared as a device override.
  const downlight = { ...base, light: { beam: { pitch: -90, angle: 60 } } };
  const presetBeam = lightProfile(downlight).beam;
  near(presetBeam.dir[1], -1, 'downlight points straight down');
  near(presetBeam.cos, Math.cos(30 * Math.PI / 180), 'beam angle is the full cone');
  near(presetBeam.outer, Math.cos((30 + 8) * Math.PI / 180), 'soft edge sits 8 degrees outside the cone');
  assert.equal(lightProfile({ ...downlight, light: { beam: null } }).beam, null, 'explicit null turns the cone off');
  const beam = lightProfile({ ...base, rotY: Math.PI / 2, beam: { pitch: -30, angle: 60 } });
  const rad = -30 * Math.PI / 180;
  near(beam.beam.dir[0], -Math.cos(rad), 'beam x rotated by yaw');
  near(beam.beam.dir[1], Math.sin(rad), 'beam y');
  near(beam.beam.dir[2], 0, 'beam z');
  near(beam.beam.cos, Math.cos(30 * Math.PI / 180), 'beam cos');
  near(beam.beam.outer, Math.cos((30 + 8) * Math.PI / 180), 'outer cos');
  assert.ok(Object.isFrozen(beam.beam) && Object.isFrozen(beam.beam.dir));
  // dev.light.beam wins over the legacy top-level dev.beam and the preset.
  const override = lightProfile({ ...downlight, light: { beam: { pitch: -20, angle: 40 } } });
  near(override.beam.dir[1], Math.sin(-20 * Math.PI / 180), 'override pitch');
  // Wide cones are honoured: 120 degrees is a 60-degree half angle, not clamped at 89.
  const wide = lightProfile({ ...base, light: { beam: { pitch: -90, angle: 120 } } });
  near(wide.beam.cos, Math.cos(60 * Math.PI / 180), 'wide cone half angle');
  near(wide.beam.outer, Math.cos(68 * Math.PI / 180), 'wide cone outer');
  // The ceiling (no preset beam) still accepts an override; 180 degrees is a hemisphere.
  const hemisphere = lightProfile({ ...base, light: { beam: { pitch: -90, angle: 180 } } });
  near(hemisphere.beam.cos, 0, 'hemisphere inner edge');
  near(hemisphere.beam.outer, Math.cos(98 * Math.PI / 180), 'hemisphere soft edge');

  const hidden = { ...base, modelHidden: true };
  assert.deepEqual(lightProfile(hidden), lightProfile(base));
  assert.equal(lightProfile({ ...base, type: 'switch' }), null);
  assert.equal(deviceModel('unknown-model'), null);
});

test('rect band rounding clamps the corner radius and carries the omitted side', () => {
  const loop = { id: 'l', type: 'light', modelId: 'light-strip-white', x: 0, y: 2.6, z: 0,
    scale: { x: 2.4, y: 1, z: 1.6 }, light: { shape: 'rect' } };
  const plain = lightProfile(loop);
  assert.equal(plain.form, 'none');
  assert.equal(plain.shape, 'rect');
  assert.ok(Object.isFrozen(plain.origin) && Object.isFrozen(plain.size) && Object.isFrozen(plain.rounding));
  assert.deepEqual({ ...plain.size }, { w: 2.4, d: 1.6 });
  assert.deepEqual({ ...plain.rounding }, { radius: 0, open: 'none' });
  near(plain.origin.y, 2.6 - .078, 'loop fixture drop');

  // Radius is capped at half the shorter side: a square frame then becomes a circle.
  const rounded = lightProfile({ ...loop, light: { shape: 'rect', radius: 9, openSide: 'back' } });
  assert.deepEqual({ ...rounded.rounding }, { radius: .8, open: 'back' });
  const square = lightProfile({ ...loop, scale: { x: 1, y: 1, z: 1 }, light: { shape: 'rect', radius: 5 } });
  assert.deepEqual({ ...square.rounding }, { radius: .5, open: 'none' });
  // Junk falls back instead of breaking the render.
  const junk = lightProfile({ ...loop, light: { shape: 'rect', radius: -.4, openSide: 'diagonal' } });
  assert.deepEqual({ ...junk.rounding }, { radius: 0, open: 'none' });
  // Non-rect shapes and a rect override on another model both behave.
  assert.equal(lightProfile({ ...loop, light: undefined }).rounding, null);
  assert.deepEqual({ ...lightProfile({ ...loop, light: { shape: 'rect', radius: .3 } }).rounding },
    { radius: .3, open: 'none' });
  near(lightSource({ ...loop, scale: { x: 2, y: 1, z: 1 } }).length, 6, 'rect perimeter');
  near(lightProfile({ ...loop, modelId: 'downlight-white', light: undefined }).origin.y, 2.6 - .08, 'downlight drop still applies');
});

test('device-level dev.light overrides shape, size, yaw, lift and beam', () => {
  const strip = { id: 's', type: 'light', modelId: 'light-strip-white', x: 1, y: 2.5, z: -1,
    scale: { x: 4, y: 1, z: 1 }, rotY: .5 };
  const overridden = lightProfile({ ...strip, light: {
    shape: 'rect', size: { w: 2, d: 1.5 }, offsetY: -.1, yaw: .25, beam: { pitch: -20, angle: 50 },
  } });
  assert.equal(overridden.shape, 'rect');
  assert.deepEqual({ ...overridden.size }, { w: 2, d: 1.5 });
  assert.deepEqual({ ...overridden.rounding }, { radius: 0, open: 'none' });
  near(overridden.origin.y, 2.5 - .078 - .1, 'fixture drop plus extra lift');
  near(overridden.yaw, .75, 'device yaw plus source yaw');
  assert.ok(overridden.beam && overridden.beam.dir.length === 3);

  const line = lightProfile({ ...strip, light: { shape: 'line', size: { length: 2.5 } } });
  assert.deepEqual({ ...line.size }, { length: 2.5 });
  const ring = lightProfile({ ...strip, light: { shape: 'ring', size: { r: .8 } } });
  assert.deepEqual({ ...ring.size }, { r: .8 });
  assert.equal(ring.rounding, null);
  // Unknown shapes fall back to the model preset instead of breaking render.
  assert.equal(lightProfile({ ...strip, light: { shape: 'blob' } }).shape, 'line');
});

test('validateLightOverrides rejects junk and accepts sparse overrides', () => {
  assert.doesNotThrow(() => validateDevicePresentation({ type: 'light', modelId: 'light-strip-white',
    light: { radius: .4, openSide: 'back', beam: { pitch: -45, angle: 90 } } }));
  assert.doesNotThrow(() => validateDevicePresentation({ type: 'light', modelId: 'light-strip-white',
    light: { shape: 'ring', size: { r: 1.2 }, offsetY: -.3, yaw: .2, beam: { pitch: -45, angle: 180 } } }));
  assert.doesNotThrow(() => validateDevicePresentation({ type: 'light', modelId: 'downlight-white' }));
  for (const [light, pattern] of [
    [null, /光源覆盖设置无效/], [[], /光源覆盖设置无效/], [{ nope: 1 }, /光源覆盖字段无效/],
    [{ shape: 'blob' }, /光源形态无效/], [{ size: 3 }, /光源尺寸覆盖无效/],
    [{ size: { w: 0 } }, /光源尺寸必须为正数/], [{ size: { x: 1 } }, /光源尺寸必须为正数/],
    [{ beam: { pitch: 120, angle: 40 } }, /光束俯仰/], [{ beam: { pitch: -10, angle: 0 } }, /光束角/],
    [{ beam: { pitch: -10, angle: 181 } }, /光束角/],
    [{ radius: -1 }, /圆角半径/], [{ radius: 'x' }, /圆角半径/], [{ openSide: 'up' }, /取消一边/],
    [{ offsetY: 9 }, /光源高度偏移/], [{ yaw: 'x' }, /光源转角/],
  ]) assert.throws(() => validateDevicePresentation({ type: 'light', modelId: 'downlight-white', light }), pattern);
});
